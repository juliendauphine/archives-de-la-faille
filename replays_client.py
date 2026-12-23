"""Positions, wards et kills à la seconde près, tirés des replays du client LoL (patch en cours).

Pour chaque partie du compte connecté au client (option --amis : aussi celles des joueurs de players.txt) jouée
dans les files SoloQ (420), Flex (440), Clash (700) et 5c5 classé (710) du patch voulu :
  1. téléchargement du replay par le client (au plus 10 nouveaux téléchargements par heure ; un replay déjà présent
     dans le dossier Replays ne compte pas) ;
  2. lecture du replay en accéléré, caméra très haut au-dessus de la carte :
       - positions des 10 champions (le jeu donne leur position à l'écran, convertie en coordonnées de carte, ±30) ;
       - wards (décor masqué, leurs barres de vie sont repérées sur une capture d'écran, ±15) ;
       - kills (liste d'événements du jeu) ;
  3. mise en forme : une entrée par ward (pose, fin, position, poseur estimé), kills positionnés, statistiques de fin
     de partie lues dans le fichier .rofl (wards posées, pings…).

Résultat : replays_client/<gameId>.json. Suivi : replays_client/progress.json.
On peut arrêter le script à tout moment (Ctrl+C) et le relancer : il reprend où il en était, y compris au milieu
de l'enregistrement d'une partie.

Pendant l'enregistrement, le jeu tourne en fenêtré sans bordure (1920x1080), son coupé, et seule sa fenêtre est capturée : on peut
utiliser le PC et l'autre écran à côté, et même passer une fenêtre par-dessus. Il ne faut juste pas réduire la fenêtre
du jeu. Le son du replay est coupé dans le mélangeur de Windows (les réglages de son du jeu ne sont pas touchés) ;
le réglage d'affichage d'origine est remis quand le script s'arrête. Le client LoL doit être ouvert.

Usage :
  python replays_client.py                  # mes parties du patch 16.24 (= 26.24)
  python replays_client.py --amis           # + les parties des joueurs de players.txt
  python replays_client.py --liste          # affiche seulement l'état de chaque partie
  python replays_client.py --patch 16.24 --vitesse 2
  python replays_client.py --carte          # photo de la carte actuelle pour le site (site/assets/carte.webp)

Seules les parties jouées dans un rôle prévu par players.txt sont gardées (ex. CMS Thunder : ADC ou Jungle). Le rôle
vient du cache de ranked.py quand la partie y est (SoloQ / Flex : tri avant téléchargement), sinon du fichier .rofl
(tri juste après le téléchargement, avant l'enregistrement). Les autres passent en « hors rôle ».
"""
from __future__ import annotations

import argparse
import base64
import datetime
import json
import math
import os
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
import ctypes
from ctypes import wintypes

from PIL import Image
from scipy import ndimage

import stats

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, "replays_client")
PROGRESS = os.path.join(OUT, "progress.json")
LOL_DIR = r"D:\Riot Games\League of Legends"
QUEUES = {420: "SoloQ", 440: "Flex", 700: "Clash", 710: "5c5 classé"}
DL_PER_HOUR = 10

# Calibration mesurée (écran 1920x1080, caméra à 14000 au-dessus de (7400, 7400), champ de vision 60°)
CAM_H, CAM_X, CAM_Z, FOV = 14000, 7400, 7400, 60
CHAMP_CAL = (0.06747408, 0.30170964, 0.25500349)   # (pixels par unité, décalage x, décalage y)
WARD_CAL = (0.06792400, -0.82450729, -4.88601122)
BAR_COLORS = {"ORDER": (0, 139, 203), "CHAOS": (210, 55, 55)}  # remplissage des barres de vie des wards
WARD_TYPES = {4: "control", 3: "stealth", 1: "farsight"}        # nombre de segments de la barre

CTX = ssl._create_unverified_context()  # les deux API locales du jeu utilisent un certificat auto-signé


# --------------------------------------------------------------------------- #
# Suivi
# --------------------------------------------------------------------------- #
def load_progress():
    if os.path.exists(PROGRESS):
        with open(PROGRESS, encoding="utf-8") as f:
            return json.load(f)
    return {"games": {}, "downloads": []}


def save_json(path, data, indent=None):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=indent)
    os.replace(tmp, path)  # écriture atomique : un Ctrl+C ne laisse jamais un fichier à moitié écrit


def log(*a):
    print(datetime.datetime.now().strftime("%H:%M:%S"), *a, flush=True)


# --------------------------------------------------------------------------- #
# Client LoL (LCU)
# --------------------------------------------------------------------------- #
class Client:
    def __init__(self):
        lock = os.path.join(LOL_DIR, "lockfile")
        if not os.path.exists(lock):
            sys.exit("Client LoL fermé : lance-le et connecte-toi, puis relance le script.")
        _, _, self.port, pw, _ = open(lock).read().split(":")
        self.auth = "Basic " + base64.b64encode(f"riot:{pw}".encode()).decode()

    def call(self, method, path, body=None):
        req = urllib.request.Request(f"https://127.0.0.1:{self.port}{path}", method=method,
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": self.auth, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, context=CTX, timeout=30) as r:
                t = r.read().decode("utf-8", "replace")
                return r.status, (json.loads(t) if t else None)
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode("utf-8", "replace")

    def get(self, path):
        s, r = self.call("GET", path)
        return r if s == 200 else None


def puuids(client, amis):
    me = client.get("/lol-summoner/v1/current-summoner")
    out = {me["puuid"]: me["gameName"]}
    if amis:
        with open(os.path.join(BASE, "players.txt"), encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("//") or "#" not in line:
                    continue
                name, tag = line.split("$")[0].split("#", 1)
                q = urllib.parse.urlencode({"gameName": name, "tagLine": tag})
                r = client.get(f"/lol-summoner/v1/alias/lookup?{q}")
                if r and r.get("puuid"):
                    out.setdefault(r["puuid"], name)
                else:
                    log(f"Joueur introuvable par le client : {name}#{tag}")
    return out


def find_games(client, prog, patch, amis):
    """Ajoute au suivi les parties des files voulues jouées sur le patch."""
    new = 0
    for puuid, name in puuids(client, amis).items():
        beg, older = 0, False
        while not older and beg < 500:
            r = client.get(f"/lol-match-history/v1/products/lol/{puuid}/matches?begIndex={beg}&endIndex={beg + 20}")
            games = (r or {}).get("games", {}).get("games", [])
            if not games:
                break
            for g in games:
                v = g["gameVersion"]
                if not v.startswith(patch + "."):
                    # l'historique est trié du plus récent au plus ancien : un patch plus ancien = on arrête
                    if tuple(map(int, v.split(".")[:2])) < tuple(map(int, patch.split("."))):
                        older = True
                    continue
                if g["queueId"] not in QUEUES:
                    continue
                gid = str(g["gameId"])
                if gid not in prog["games"]:
                    prog["games"][gid] = {"state": "a_telecharger", "queue": g["queueId"], "date": g["gameCreationDate"],
                                          "joueurs": [name]}
                    new += 1
                elif name not in prog["games"][gid].setdefault("joueurs", []):
                    prog["games"][gid]["joueurs"].append(name)
            beg += 20
    return new


# --------------------------------------------------------------------------- #
# Téléchargement (10 par heure)
# --------------------------------------------------------------------------- #
def replays_dir(client):
    p = client.get("/lol-replays/v1/rofls/path")
    return p or os.path.join(os.path.expanduser("~"), "Documents", "League of Legends", "Replays")


def rofl_path(client, gid):
    return os.path.join(replays_dir(client), f"EUW1-{gid}.rofl")


def downloads_left(prog):
    now = time.time()
    prog["downloads"] = [t for t in prog["downloads"] if now - t < 3600]
    return DL_PER_HOUR - len(prog["downloads"]), (min(prog["downloads"]) + 3600 - now if prog["downloads"] else 0)


def download(client, prog, gid):
    """True si le replay est présent, False si échec définitif, None si la limite horaire bloque."""
    if os.path.exists(rofl_path(client, gid)):
        return True
    meta = client.get(f"/lol-replays/v1/metadata/{gid}") or {}
    if meta.get("state") in ("lost", "unsupported", "incompatible"):
        log(f"{gid} : replay indisponible ({meta.get('state')})")
        return False
    left, _ = downloads_left(prog)
    if left <= 0:
        return None
    client.call("POST", f"/lol-replays/v1/rofls/{gid}/download", {"componentType": "replay-button_match-history"})
    prog["downloads"].append(time.time())
    save_json(PROGRESS, prog)
    for _ in range(120):
        time.sleep(2)
        meta = client.get(f"/lol-replays/v1/metadata/{gid}") or {}
        if meta.get("state") == "watch" and os.path.exists(rofl_path(client, gid)):
            return True
        if meta.get("state") in ("error", "lost", "unsupported", "incompatible"):
            log(f"{gid} : téléchargement refusé ({meta.get('state')})")
            return False
    log(f"{gid} : téléchargement trop long, nouvel essai plus tard")
    return None


# --------------------------------------------------------------------------- #
# Rôles : on ne garde que les parties jouées dans un rôle prévu par players.txt
# --------------------------------------------------------------------------- #
_CACHE_FILES = {}


def planned_roles():
    """{nom en minuscules: {rôles Riot}} d'après players.txt (ex. CMS Thunder -> {BOTTOM, JUNGLE})."""
    return {label.split("#")[0].lower(): set(roles) for label, roles, _ in stats.tracked()}


def cached_roles(gid, queue):
    """Rôle officiel (API Riot) déjà en cache grâce à ranked.py : SoloQ et Flex seulement, sans téléchargement."""
    out = {}
    for label, _, _ in stats.tracked():
        path = stats.cache_path(label, queue)
        if path not in _CACHE_FILES:
            try:
                with open(path, encoding="utf-8") as f:
                    _CACHE_FILES[path] = json.load(f).get("games", {})
            except (OSError, ValueError):
                _CACHE_FILES[path] = {}
        g = _CACHE_FILES[path].get(f"EUW1_{gid}")
        if g and g.get("pos"):
            out[label.split("#")[0].lower()] = g["pos"]
    return out


def rofl_stats(client, gid):
    """Statistiques de fin de partie, en clair à la fin du fichier .rofl (None si absent ou illisible)."""
    try:
        data = open(rofl_path(client, gid), "rb").read()
        meta, _ = json.JSONDecoder().raw_decode(data[data.rfind(b'{"gameLength'):].decode("utf-8", "replace"))
        return json.loads(meta["statsJson"])
    except Exception:
        return None


def role_ok(client, gid, g, players):
    """True : au moins un des joueurs suivis a joué un de ses rôles prévus ; False : aucun ; None : pas encore su."""
    plan = planned_roles()
    known = cached_roles(gid, g["queue"])
    st = rofl_stats(client, gid) if os.path.exists(rofl_path(client, gid)) else None
    for p in st or []:
        if p.get("TEAM_POSITION"):
            known[p["RIOT_ID_GAME_NAME"].lower()] = p["TEAM_POSITION"]
    g["roles"] = {n: known[n.lower()] for n in players if n.lower() in known}
    unknown = False
    for n in players:
        if not plan.get(n.lower()):  # aucun rôle indiqué dans players.txt : tout est gardé
            return True
        if n.lower() not in known:
            unknown = True
        elif known[n.lower()] in plan[n.lower()]:
            return True
    return None if unknown else False


# --------------------------------------------------------------------------- #
# Replay API (jeu lancé en mode replay)
# --------------------------------------------------------------------------- #
GAME = "https://127.0.0.1:2999"


def rget(path, timeout=15):
    with urllib.request.urlopen(GAME + path, context=CTX, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def rpost(path, body):
    req = urllib.request.Request(GAME + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, context=CTX, timeout=15) as r:
        r.read()


def ensure_replay_api():
    cfg = os.path.join(LOL_DIR, "Config", "game.cfg")
    txt = open(cfg, encoding="utf-8-sig").read()
    if "EnableReplayApi=1" in txt:
        return
    if "EnableReplayApi=0" in txt:
        txt = txt.replace("EnableReplayApi=0", "EnableReplayApi=1")
    else:
        txt = txt.replace("[General]", "[General]\nEnableReplayApi=1", 1)
    open(cfg, "w", encoding="utf-8").write(txt)
    log("Replay API activée dans game.cfg")


# --------------------------------------------------------------------------- #
# Fenêtre du jeu : fenêtré sans bordure pendant l'enregistrement, capture de sa seule fenêtre
# --------------------------------------------------------------------------- #
GAME_CFG = os.path.join(LOL_DIR, "Config", "game.cfg")
SETTINGS_BACKUP = os.path.join(OUT, "reglages_avant.json")  # réglages d'origine du jeu, remis à l'arrêt du script
OLD_WINDOW_BACKUP = os.path.join(OUT, "window_mode_avant.txt")  # ancienne sauvegarde (WindowMode seul)
# réglage du jeu pendant l'enregistrement : fenêtré sans bordure (le son, lui, est coupé dans Windows : voir mute_game)
REPLAY_SETTINGS = {"WindowMode": "2"}


def _cfg_read():
    return open(GAME_CFG, encoding="utf-8-sig").read().splitlines()


def _cfg_get(lines, key):
    return next((l.split("=", 1)[1].strip() for l in lines if l.startswith(key + "=")), None)


def _cfg_write(values):
    """Écrit des clés de game.cfg (WindowMode dans [General], MasterMute dans [Volume]) ; valeur None = clé retirée."""
    lines, done = _cfg_read(), set()
    out = []
    for l in lines:
        key = l.split("=", 1)[0]
        if "=" in l and key in values:
            done.add(key)
            if values[key] is not None:
                out.append(f"{key}={values[key]}")
            continue
        out.append(l)
    for key, v in values.items():  # clé absente du fichier : on l'ajoute dans sa section
        if key not in done and v is not None:
            sec = "[Volume]" if key == "MasterMute" else "[General]"
            idx = out.index(sec) + 1 if sec in out else len(out)
            out.insert(idx, f"{key}={v}")
    open(GAME_CFG, "w", encoding="utf-8").write("\n".join(out) + "\n")


def replay_settings_on():
    """Passe le jeu en fenêtré sans bordure ; garde le réglage d'origine pour le remettre ensuite."""
    lines = _cfg_read()
    backup = json.load(open(SETTINGS_BACKUP)) if os.path.exists(SETTINGS_BACKUP) else {}
    if os.path.exists(OLD_WINDOW_BACKUP):  # sauvegarde laissée par une ancienne version du script
        backup.setdefault("WindowMode", open(OLD_WINDOW_BACKUP).read().strip() or None)
        os.remove(OLD_WINDOW_BACKUP)
    change = {}
    for key, v in REPLAY_SETTINGS.items():
        cur = _cfg_get(lines, key)
        if cur != v:
            backup.setdefault(key, cur)  # après un arrêt brutal, la valeur d'origine est déjà sauvegardée
            change[key] = v
    save_json(SETTINGS_BACKUP, backup)
    if change:
        _cfg_write(change)
        log("Jeu passé en fenêtré sans bordure le temps de l'enregistrement (son coupé dans Windows)")


def replay_settings_off():
    """Remet les réglages d'origine du jeu (affichage, son)."""
    backup = json.load(open(SETTINGS_BACKUP)) if os.path.exists(SETTINGS_BACKUP) else {}
    if os.path.exists(OLD_WINDOW_BACKUP):
        backup.setdefault("WindowMode", open(OLD_WINDOW_BACKUP).read().strip() or None)
    if backup:
        _cfg_write(backup)
        log("Réglages du jeu remis : " + ", ".join(f"{k}={v}" for k, v in backup.items()))
    for f in (SETTINGS_BACKUP, OLD_WINDOW_BACKUP):
        if os.path.exists(f):
            os.remove(f)



user32, gdi32 = ctypes.windll.user32, ctypes.windll.gdi32
try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)  # tailles en vrais pixels
except Exception:
    pass


def hwnd_of_pid(pid):
    found = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cb(h, _):
        p = wintypes.DWORD()
        user32.GetWindowThreadProcessId(h, ctypes.byref(p))
        if p.value == pid and user32.IsWindowVisible(h):
            r = wintypes.RECT(); user32.GetClientRect(h, ctypes.byref(r))
            found.append((r.right * r.bottom, h))
        return True

    user32.EnumWindows(cb, 0)
    return max(found)[1] if found else None


class BIH(ctypes.Structure):
    _fields_ = [("biSize", wintypes.DWORD), ("biWidth", ctypes.c_long), ("biHeight", ctypes.c_long),
                ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", ctypes.c_long), ("biYPelsPerMeter", ctypes.c_long),
                ("biClrUsed", wintypes.DWORD), ("biClrImportant", wintypes.DWORD)]


def grab(hwnd):
    r = wintypes.RECT(); user32.GetClientRect(hwnd, ctypes.byref(r))
    w, h = r.right, r.bottom
    hdc = user32.GetDC(hwnd)
    mdc = gdi32.CreateCompatibleDC(hdc)
    bmp = gdi32.CreateCompatibleBitmap(hdc, w, h)
    old = gdi32.SelectObject(mdc, bmp)
    ok = user32.PrintWindow(hwnd, mdc, 3)  # PW_CLIENTONLY | PW_RENDERFULLCONTENT
    bih = BIH(ctypes.sizeof(BIH), w, -h, 1, 32, 0, 0, 0, 0, 0, 0)
    buf = ctypes.create_string_buffer(w * h * 4)
    gdi32.GetDIBits(mdc, bmp, 0, h, buf, ctypes.byref(bih), 0)
    gdi32.SelectObject(mdc, old); gdi32.DeleteObject(bmp); gdi32.DeleteDC(mdc); user32.ReleaseDC(hwnd, hdc)
    if not ok:
        return None
    return Image.frombuffer("RGB", (w, h), buf.raw, "raw", "BGRX", 0, 1)


GAME_WIN = {"hwnd": None}


def game_image():
    """Image de la fenêtre du jeu (même cachée par d'autres fenêtres). Erreur si la fenêtre est introuvable ou réduite."""
    h = GAME_WIN["hwnd"]
    if not h or not user32.IsWindow(h):
        h = GAME_WIN["hwnd"] = hwnd_of_pid(rget("/replay/game")["processID"])
    if not h:
        raise RuntimeError("fenêtre du jeu introuvable")
    if user32.IsIconic(h):
        raise RuntimeError("fenêtre du jeu réduite : ne la réduis pas pendant l'enregistrement")
    img = grab(h)
    if img is None or img.size != (1920, 1080):
        raise RuntimeError(f"capture de la fenêtre impossible ({img.size if img else 'vide'}) : le jeu doit être en 1920x1080")
    return img


GAME_EXE = "League of Legends.exe"


# --------------------------------------------------------------------------- #
# Son : coupé dans le mélangeur de volume de Windows, pour le seul processus du replay (aucun réglage du jeu touché,
# rien à remettre à la fin : la coupure disparaît avec le processus)
# --------------------------------------------------------------------------- #
ole32 = ctypes.windll.ole32
HRESULT = ctypes.c_long


class GUID(ctypes.Structure):
    _fields_ = [("a", ctypes.c_uint32), ("b", ctypes.c_uint16), ("c", ctypes.c_uint16), ("d", ctypes.c_ubyte * 8)]

    def __init__(self, s):
        h = s.strip("{}").replace("-", "")
        super().__init__(int(h[:8], 16), int(h[8:12], 16), int(h[12:16], 16),
                         (ctypes.c_ubyte * 8)(*bytes.fromhex(h[16:])))


CLSID_MMDeviceEnumerator = GUID("BCDE0395-E52F-467C-8E3D-C4579291692E")
IID_IMMDeviceEnumerator = GUID("A95664D2-9614-4F35-A746-DE8DB63617E6")
IID_IAudioSessionManager2 = GUID("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F")
IID_IAudioSessionControl2 = GUID("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D")
IID_ISimpleAudioVolume = GUID("87CE5498-68D6-44E5-9215-6DA47EF883D8")


def _call(obj, index, *args, argtypes=()):
    """Appelle la méthode n° index de la table virtuelle d'un objet COM."""
    vtbl = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
    fn = ctypes.WINFUNCTYPE(HRESULT, ctypes.c_void_p, *argtypes)(vtbl[index])
    hr = fn(obj, *args)
    if hr < 0:
        raise OSError(f"COM 0x{hr & 0xFFFFFFFF:08X}")
    return hr


def _release(obj):
    if obj:
        vtbl = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
        ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(vtbl[2])(obj)


def _qi(obj, iid):
    out = ctypes.c_void_p()
    _call(obj, 0, ctypes.byref(iid), ctypes.byref(out), argtypes=(ctypes.POINTER(GUID), ctypes.POINTER(ctypes.c_void_p)))
    return out


def mute_pids(pids, mute=True):
    """Coupe (ou remet) le son des sessions audio des processus pids, sur toutes les sorties actives. Renvoie le nombre."""
    pids, n = set(pids), 0
    ole32.CoInitialize(None)
    enum = ctypes.c_void_p()
    ole32.CoCreateInstance(ctypes.byref(CLSID_MMDeviceEnumerator), None, 23, ctypes.byref(IID_IMMDeviceEnumerator),
                           ctypes.byref(enum))
    coll = ctypes.c_void_p()
    _call(enum, 3, 0, 1, ctypes.byref(coll), argtypes=(ctypes.c_int, wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p)))
    count = wintypes.UINT()
    _call(coll, 3, ctypes.byref(count), argtypes=(ctypes.POINTER(wintypes.UINT),))
    for i in range(count.value):
        dev, mgr, senum = ctypes.c_void_p(), ctypes.c_void_p(), ctypes.c_void_p()
        try:
            _call(coll, 4, i, ctypes.byref(dev), argtypes=(wintypes.UINT, ctypes.POINTER(ctypes.c_void_p)))
            _call(dev, 3, ctypes.byref(IID_IAudioSessionManager2), 23, None, ctypes.byref(mgr),
                  argtypes=(ctypes.POINTER(GUID), wintypes.DWORD, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)))
            _call(mgr, 5, ctypes.byref(senum), argtypes=(ctypes.POINTER(ctypes.c_void_p),))
            ns = ctypes.c_int()
            _call(senum, 3, ctypes.byref(ns), argtypes=(ctypes.POINTER(ctypes.c_int),))
            for j in range(ns.value):
                ctl = ctypes.c_void_p()
                _call(senum, 4, j, ctypes.byref(ctl), argtypes=(ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)))
                ctl2 = vol = None
                try:
                    ctl2 = _qi(ctl, IID_IAudioSessionControl2)
                    pid = wintypes.DWORD()
                    _call(ctl2, 14, ctypes.byref(pid), argtypes=(ctypes.POINTER(wintypes.DWORD),))
                    if pid.value in pids:
                        vol = _qi(ctl, IID_ISimpleAudioVolume)
                        _call(vol, 5, int(mute), None, argtypes=(wintypes.BOOL, ctypes.c_void_p))
                        n += 1
                finally:
                    _release(vol); _release(ctl2); _release(ctl)
        except OSError:
            pass
        finally:
            _release(senum); _release(mgr); _release(dev)
    _release(coll); _release(enum)
    return n


def mute_game():
    try:
        return mute_pids(game_pids())
    except Exception:
        return 0


BUSY_PHASES = {"GameStart", "InProgress", "Reconnect"}


class GameBusy(Exception):
    """Une vraie partie est en cours : on ne touche à rien."""


def game_pids():
    r = subprocess.run(["tasklist", "/FI", f"IMAGENAME eq {GAME_EXE}", "/FO", "CSV", "/NH"],
                       capture_output=True, text=True, encoding="cp850", errors="replace")
    return [int(l.split('","')[1]) for l in r.stdout.splitlines() if l.startswith(f'"{GAME_EXE}"')]


def close_replay(client):
    """Ferme le replay, même figé, et vérifie qu'il est bien fermé. Ne touche jamais à une vraie partie.
    Après la fermeture forcée, le client relance parfois tout seul l'ancien replay quelques secondes plus tard :
    on attend donc que tout reste fermé pendant 10 s d'affilée."""
    for _ in range(6):
        cfg = client.get("/lol-replays/v1/configuration") or {}
        phase = client.get("/lol-gameflow/v1/gameflow-phase")
        if cfg.get("isPlayingGame") or phase in BUSY_PHASES:
            raise GameBusy("une partie est en cours")
        pids = game_pids()
        if pids:
            log(f"Fermeture du replay ouvert (processus {', '.join(map(str, pids))})")
            for pid in pids:
                subprocess.run(["taskkill", "/PID", str(pid), "/F"], capture_output=True)
        quiet = 0
        for _ in range(60):
            time.sleep(1)
            cfg = client.get("/lol-replays/v1/configuration") or {}
            quiet = quiet + 1 if not game_pids() and not cfg.get("isPlayingReplay") else 0
            if quiet >= 10:
                if pids:
                    log("Replay fermé")
                return
            if game_pids():  # relancé par le client : on recommence
                break
    raise RuntimeError("impossible de fermer le replay précédent")


HANG_LIMIT = 120   # secondes sans que le replay avance : le jeu est figé ou planté, on le ferme et on relance
WATCH = {"on": False, "t": 0.0, "killed": False}


def _watchdog():
    """Surveille la lecture : si le temps du replay n'avance plus pendant HANG_LIMIT secondes, ferme le jeu.
    Cela débloque aussi le script, qui peut rester coincé sur la capture d'image d'une fenêtre figée."""
    while True:
        time.sleep(5)
        if not WATCH["on"] or time.time() - WATCH["t"] < HANG_LIMIT:
            continue
        try:
            cfg = Client().get("/lol-replays/v1/configuration") or {}
            if cfg.get("isPlayingGame"):  # jamais une vraie partie
                WATCH["t"] = time.time()
                continue
        except Exception:
            pass
        pids = game_pids()
        log(f"Le jeu ne répond plus depuis {HANG_LIMIT // 60} min : fermeture (processus {', '.join(map(str, pids)) or '-'})")
        WATCH["killed"] = True
        for pid in pids:
            subprocess.run(["taskkill", "/PID", str(pid), "/F"], capture_output=True)
        WATCH["t"] = time.time()


def watch(on):
    """Allume / éteint la surveillance (le fil de surveillance est lancé au premier appel)."""
    if not WATCH.get("thread"):
        WATCH["thread"] = threading.Thread(target=_watchdog, daemon=True)
        WATCH["thread"].start()
    WATCH.update(on=on, t=time.time(), killed=False)


def expected_players(client, gid):
    """Noms des joueurs d'après le fichier .rofl (None si illisible)."""
    st = rofl_stats(client, gid)
    return {p["RIOT_ID_GAME_NAME"] for p in st} if st else None


def launch_replay(client, gid):
    """Lance le replay et vérifie que le jeu lit bien CETTE partie (mêmes joueurs que dans le fichier .rofl)."""
    want = expected_players(client, gid)
    for attempt in range(3):
        close_replay(client)
        client.call("POST", f"/lol-replays/v1/rofls/{gid}/watch", {"componentType": "replay-button_match-history"})
        length = None
        for _ in range(90):
            time.sleep(2)
            try:
                pb = rget("/replay/playback", timeout=2)
                pl = rget("/liveclientdata/playerlist", timeout=5)
                if pb["length"] > 0 and pl:
                    length = pb["length"]
                    break
            except Exception:
                pass
        if length is None:
            raise RuntimeError("le replay ne s'est pas lancé")
        time.sleep(3)
        got = {p["riotIdGameName"] for p in rget("/liveclientdata/playerlist")}
        if len(game_pids()) == 1 and (not want or got == want):
            mute_game()
            return length
        log(f"{gid} : le jeu a ouvert une autre partie ou un 2e replay (essai {attempt + 1}/3), on ferme tout et on relance")
    raise RuntimeError("le jeu n'ouvre pas la bonne partie")


def setup_camera():
    rpost("/replay/render", {
        "cameraMode": "fps", "cameraAttached": False, "selectionName": "",
        "cameraPosition": {"x": CAM_X, "y": CAM_H, "z": CAM_Z}, "cameraRotation": {"x": 0, "y": 90, "z": 0},
        "fieldOfView": FOV, "farClip": 30000, "fogOfWar": False, "environment": False, "minions": False,
        "particles": False, "champions": True, "characters": True, "healthBarChampions": False,
        "healthBarMinions": False, "healthBarStructures": False, "healthBarPets": False, "healthBarWards": True,
        "interfaceAll": False, "floatingText": False})


# --------------------------------------------------------------------------- #
# Carte du site : photo de la carte actuelle (bushs compris), alignée sur les positions relevées
# --------------------------------------------------------------------------- #
MAP_IMG = os.path.join(BASE, "site", "assets", "carte.webp")
MAP_FRAME = (-120, -120, 14870, 14980)   # même cadre que map11.png de Data Dragon (site, replays_site.py, visualiseur)


def to_screen(x, z, cal):
    """Inverse de to_world : point de la carte au sol -> pixel de l'écran."""
    k, ox, oy = cal
    return 960 + ox + (x - CAM_X) * k, 540 + oy - (z - CAM_Z) * k


def capture_map(client, prog):
    """Lance un replay déjà téléchargé, montre le décor sans aucune unité ni interface, même caméra que les relevés,
    et garde le cadre MAP_FRAME de l'image : site/assets/carte.webp (1024 x 1024). Capture brute : replays_client/carte_brute.png"""
    games = sorted(((gid, g) for gid, g in prog["games"].items() if os.path.exists(rofl_path(client, gid))),
                   key=lambda kv: kv[1]["date"], reverse=True)
    if not games:
        sys.exit("Aucun replay téléchargé : lance d'abord python replays_client.py pour en télécharger un.")
    gid = games[0][0]
    log(f"Carte : lecture du replay {gid}")
    launch_replay(client, gid)
    rpost("/replay/playback", {"time": 60, "paused": True})
    time.sleep(2)
    for _ in range(120):
        if not rget("/replay/playback")["seeking"]:
            break
        time.sleep(1)
    rpost("/replay/render", {
        "cameraMode": "fps", "cameraAttached": False, "selectionName": "",
        "cameraPosition": {"x": CAM_X, "y": CAM_H, "z": CAM_Z}, "cameraRotation": {"x": 0, "y": 90, "z": 0},
        "fieldOfView": FOV, "farClip": 30000, "fogOfWar": False, "environment": True, "minions": False,
        "particles": False, "champions": False, "characters": False,
        "healthBarChampions": False, "healthBarMinions": False, "healthBarStructures": False, "healthBarPets": False,
        "healthBarWards": False, "interfaceAll": False, "floatingText": False})
    time.sleep(4)   # laisser le décor se charger entièrement
    img = game_image()
    img.save(os.path.join(OUT, "carte_brute.png"))
    x0, y0 = to_screen(MAP_FRAME[0], MAP_FRAME[3], CHAMP_CAL)   # coin haut gauche
    x1, y1 = to_screen(MAP_FRAME[2], MAP_FRAME[1], CHAMP_CAL)   # coin bas droit
    img.crop((round(x0), round(y0), round(x1), round(y1))).resize((1024, 1024), Image.LANCZOS).save(MAP_IMG, "WEBP", quality=88)
    close_replay(client)
    log(f"Carte enregistrée : {MAP_IMG} (cadre {round(x0)},{round(y0)} -> {round(x1)},{round(y1)} sur la capture)")


def to_world(sx, sy, cal):
    k, ox, oy = cal
    return CAM_X + (sx - 960 - ox) / k, CAM_Z - (sy - 540 - oy) / k


def ward_bars(img):
    """Barres de vie des wards : couleur exacte de remplissage, segments regroupés en une barre de 60 px."""
    a = np.asarray(img.convert("RGB")).astype(np.int16)
    bars = []
    for team, c in BAR_COLORS.items():
        lab, _ = ndimage.label(np.abs(a - np.array(c, dtype=np.int16)).sum(2) < 18)
        segs = sorted((sl[0].start, sl[1].start, sl[1].stop) for sl in ndimage.find_objects(lab)
                      if sl[1].stop - sl[1].start >= 4 and sl[0].stop - sl[0].start <= 4)
        for y, x0, x1 in segs:
            last = bars[-1] if bars and bars[-1]["team"] == team else None
            if last and abs(last["y"] - y) <= 1 and 0 <= x0 - last["x1"] <= 4:
                last["x1"] = x1; last["n"] += 1
            else:
                bars.append({"team": team, "x0": x0, "x1": x1, "y": y, "n": 1})
    out = []
    for b in bars:
        if 15 <= b["x1"] - b["x0"] <= 64:  # barre complète = 60 px ; plus courte si la ward est abîmée (vidée par la droite)
            x, z = to_world(b["x0"] + 30, b["y"], WARD_CAL)
            out.append({"team": b["team"], "hp": b["n"], "pos": [round(x), round(z)]})
    return out


def event_key(e):
    return (e.get("EventName"), round(e.get("EventTime", 0)), e.get("KillerName"), e.get("VictimName"),
            e.get("DragonType"), e.get("TurretKilled"), e.get("InhibKilled"))


def merge_events(old, new):
    """La liste d'événements du jeu est renvoyée en entier (et rejouée après un saut dans le temps) : fusion sans doublon."""
    seen = {event_key(e) for e in old}
    for e in new:
        if event_key(e) not in seen:
            old.append(e); seen.add(event_key(e))
    return old


def sample():
    t0 = rget("/replay/playback")["time"]
    pl = rget("/liveclientdata/playerlist")
    img = game_image()
    t1 = rget("/replay/playback")["time"]
    champs = {}
    for p in pl:
        sx, sy = (float(v) for v in p["screenPositionBottom"].split(","))
        pos = None if abs(sx) > 1e5 else [round(v) for v in to_world(sx, sy, CHAMP_CAL)]
        sc = p["scores"]
        champs[p["riotIdGameName"]] = {"pos": pos, "dead": p["isDead"], "lvl": p["level"], "k": sc["kills"],
                                       "d": sc["deaths"], "a": sc["assists"], "cs": sc["creepScore"],
                                       "items": [i["itemID"] for i in p["items"]]}
    return {"t": round((t0 + t1) / 2, 2), "champs": champs, "wards": ward_bars(img)}


def record(gid, length, speed, tag=""):
    """Enregistre le replay ; sauvegarde partielle toutes les ~30 s de jeu pour pouvoir reprendre."""
    part_path = os.path.join(OUT, f"{gid}.partiel.json")
    part = None
    if os.path.exists(part_path):
        with open(part_path, encoding="utf-8") as f:
            part = json.load(f)
    if not part:
        part = {"samples": [], "events": []}
    pl = rget("/liveclientdata/playerlist")
    part["players"] = [{k: p[k] for k in ("riotIdGameName", "championName", "team", "position")} for p in pl]
    start = part["samples"][-1]["t"] if part["samples"] else 0
    if start:
        log(f"{tag}{gid} : reprise de l'enregistrement à {int(start) // 60}:{int(start) % 60:02d}")
    rpost("/replay/playback", {"time": max(start - 1, 0), "paused": True, "speed": speed})
    time.sleep(2)
    for _ in range(120):  # attendre la fin du saut dans le temps
        if not rget("/replay/playback")["seeking"]:
            break
        time.sleep(1)
    setup_camera()
    time.sleep(1)
    rpost("/replay/playback", {"paused": False, "speed": speed})
    watch(True)  # plus de HANG_LIMIT s sans avancer : le jeu est fermé, et la partie relancée là où elle en était
    try:
        return _record_loop(gid, length, speed, tag, part, part_path)
    finally:
        watch(False)


def _record_loop(gid, length, speed, tag, part, part_path):
    last_t, last_save, stall, fails = -1, time.time(), time.time(), 0
    while True:
        try:
            s = sample()
            fails = 0
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError, RuntimeError) as e:
            if WATCH["killed"]:
                save_json(part_path, part)
                raise RuntimeError(f"jeu figé ou planté pendant {HANG_LIMIT // 60} min, fermé : on relance la partie")
            if isinstance(e, RuntimeError):
                raise
            fails += 1  # le jeu peut ramer quelques secondes en fin de partie : on patiente
            if fails >= 4:
                save_json(part_path, part)
                raise RuntimeError(f"le jeu ne répond plus ({e})")
            time.sleep(5)
            continue
        if s["t"] - last_t >= 0.5:
            part["samples"].append(s); last_t = s["t"]; stall = time.time(); WATCH["t"] = time.time()
            recent = part["samples"][-60:]
            if len(recent) == 60 and not any(v["pos"] for x in recent for v in x["champs"].values()):
                # aucune position de champion depuis ~1 min : enregistrement inutilisable, on le refera
                os.remove(part_path) if os.path.exists(part_path) else None
                raise RuntimeError("positions des champions absentes, enregistrement recommencé")
        if time.time() - last_save > 15:
            merge_events(part["events"], rget("/liveclientdata/eventdata").get("Events", []))
            save_json(part_path, part); last_save = time.time()
            setup_camera()  # au cas où un réglage aurait été changé à la main
            mute_game()
            log(f"{tag}{gid} : {int(last_t) // 60}:{int(last_t) % 60:02d} / {int(length) // 60}:{int(length) % 60:02d}")
        if last_t >= length - 1.5:
            break
        if time.time() - stall > 30:
            pb = rget("/replay/playback")
            if pb["paused"]:
                rpost("/replay/playback", {"paused": False, "speed": speed}); stall = time.time()
            elif last_t >= length - 60:
                break  # le temps n'avance plus tout près de la fin : fin du replay
            # sinon le replay est figé en pleine partie : la surveillance fermera le jeu au bout de HANG_LIMIT s
    merge_events(part["events"], rget("/liveclientdata/eventdata").get("Events", []))
    part["length"] = length
    save_json(part_path, part)
    return part


# --------------------------------------------------------------------------- #
# Mise en forme
# --------------------------------------------------------------------------- #
def ward_tracks(samples):
    live, done = [], []
    for s in samples:
        t, used = s["t"], set()
        for w in s["wards"]:
            best = None
            for i, tr in enumerate(live):
                if i not in used and tr["team"] == w["team"]:
                    d = math.dist(tr["pos"], w["pos"])
                    if d < 60 and (best is None or d < best[0]):
                        best = (d, i)
            if best:
                tr = live[best[1]]; used.add(best[1])
                tr["last"] = t; tr["pts"].append(w["pos"]); tr["hp"] = max(tr["hp"], w["hp"])
            else:
                live.append({"team": w["team"], "pos": w["pos"], "first": t, "last": t, "pts": [w["pos"]], "hp": w["hp"]})
                used.add(len(live) - 1)
        keep = []
        for tr in live:
            (keep if t - tr["last"] <= 2.5 else done).append(tr)
        live = keep
    out = []
    for tr in done + live:
        if len(tr["pts"]) >= 3:  # vue au moins 3 fois : sinon bruit
            x, z = np.median(np.array(tr["pts"]), axis=0)
            out.append({"team": tr["team"], "type": WARD_TYPES.get(tr["hp"], f"{tr['hp']}pv"), "x": int(x), "z": int(z),
                        "placed": tr["first"], "gone": tr["last"]})
    return sorted(out, key=lambda w: w["placed"])


def nearest_sample(samples, t):
    ts = [s["t"] for s in samples]
    i = int(np.searchsorted(ts, t))
    cand = [j for j in (i - 1, i) if 0 <= j < len(samples)]
    return samples[min(cand, key=lambda j: abs(ts[j] - t))]


def finalize(client, gid, info, part):
    S, P = part["samples"], part["players"]
    team = {p["riotIdGameName"]: p["team"] for p in P}
    wards = ward_tracks(S)
    for w in wards:  # poseur estimé : allié vivant le plus proche juste avant l'apparition
        s = nearest_sample(S, w["placed"] - 0.5)
        c = [(math.dist(v["pos"], (w["x"], w["z"])), n) for n, v in s["champs"].items()
             if v["pos"] and team.get(n) == w["team"] and not v["dead"]]
        w["owner"] = min(c)[1] if c and min(c)[0] < 1000 else None
    kills = []
    for e in sorted(part["events"], key=lambda e: e.get("EventTime", 0)):
        if e.get("EventName") != "ChampionKill":
            continue
        victim = e["VictimName"].split("#")[0]
        v = nearest_sample(S, e["EventTime"] - 0.6)["champs"].get(victim)
        kills.append({"t": round(e["EventTime"], 1), "killer": e["KillerName"].split("#")[0], "victim": victim,
                      "assists": [a.split("#")[0] for a in e.get("Assisters", [])], "pos": v["pos"] if v else None})
    other = [{"t": round(e["EventTime"], 1), **{k: v for k, v in e.items() if k not in ("EventTime", "EventID")}}
             for e in part["events"] if e.get("EventName") != "ChampionKill"]
    stats = rofl_stats(client, gid)  # statistiques de fin de partie, en clair à la fin du fichier .rofl
    if stats is None:
        log(f"{gid} : statistiques du .rofl illisibles")
    res = {"gameId": int(gid), "queue": info["queue"], "file": QUEUES[info["queue"]], "date": info["date"],
           "length": part["length"], "players": P,
           "positions": [{"t": s["t"], **{n: v["pos"] for n, v in s["champs"].items()}} for s in S],
           "states": [{"t": s["t"], **{n: {k: v[k] for k in ("dead", "lvl", "k", "d", "a", "cs", "items")}
                                       for n, v in s["champs"].items()}} for s in S[::5]],
           "wards": wards, "kills": kills, "events": sorted(other, key=lambda o: o["t"]), "rofl_stats": stats}
    save_json(os.path.join(OUT, f"{gid}.json"), res)
    os.remove(os.path.join(OUT, f"{gid}.partiel.json"))
    # contrôle : wards retrouvées / wards posées d'après la timeline Riot (téléchargée ici avec la clé de key.txt)
    import replays_site
    if replays_site.fetch_riot(gid):
        kept, placed = replays_site.match_wards(res, replays_site.riot_files(gid))
        log(f"{gid} : {len(kept)} wards retrouvées sur {placed} posées (timeline Riot), "
            f"{len(wards) - len(kept)} barres écartées (objets : âmes de Senna, champignons…), {len(kills)} kills")
    else:
        log(f"{gid} : timeline Riot non téléchargée (clé API expirée ?) : les wards seront triées plus tard, "
            f"au prochain « python replays_site.py » avec une clé valide")


# --------------------------------------------------------------------------- #
def status(prog, client=None, scope=None, current=None):
    order = sorted(((gid, g) for gid, g in prog["games"].items() if scope is None or gid in scope),
                   key=lambda kv: kv[1]["date"])
    labels = {"a_telecharger": "à télécharger", "telecharge": "téléchargé", "fini": "fini", "echec": "échec",
              "hors_role": "hors rôle"}
    short = {"TOP": "top", "JUNGLE": "jgl", "MIDDLE": "mid", "BOTTOM": "adc", "UTILITY": "sup"}
    for gid, g in order:
        partial = " (enregistrement commencé)" if os.path.exists(os.path.join(OUT, f"{gid}.partiel.json")) else ""
        if client and g["state"] == "a_telecharger" and os.path.exists(rofl_path(client, gid)):
            partial = " (replay déjà présent)"
        mark = "▶ " if gid == current else "  "
        print(f"{mark}{gid}  {g['date'][:16].replace('T', ' ')}  {QUEUES[g['queue']]:<10}  {labels.get(g['state'], g['state'])}"
              f"{partial}  {', '.join(n + (' (' + short.get(g['roles'][n], g['roles'][n]) + ')' if n in g.get('roles', {}) else '') for n in g.get('joueurs', []))}")
    n = {s: sum(1 for _, g in order if g["state"] == s) for s in labels}
    print(f"{len(order)} parties : {n['fini']} finies, {n['telecharge']} téléchargées, "
          f"{n['a_telecharger']} à télécharger, {n['echec']} en échec, {n['hors_role']} hors rôle")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--patch", default="16.24", help="version du jeu (16.24 = patch 26.24)")
    ap.add_argument("--amis", action="store_true", help="inclure les parties des joueurs de players.txt")
    ap.add_argument("--vitesse", type=float, default=2.0, help="vitesse de lecture du replay (2 = ~0,7 s entre relevés)")
    ap.add_argument("--liste", action="store_true", help="afficher l'état du suivi et quitter")
    ap.add_argument("--carte", action="store_true",
                    help="photographier la carte actuelle (bushs compris) pour le site : site/assets/carte.webp, puis quitter")
    a = ap.parse_args()

    os.makedirs(OUT, exist_ok=True)
    prog = load_progress()
    client = Client()
    log(f"{find_games(client, prog, a.patch, a.amis)} nouvelle(s) partie(s) trouvée(s)")
    save_json(PROGRESS, prog, indent=1)
    me = client.get("/lol-summoner/v1/current-summoner")["gameName"]
    scope = {gid for gid, g in prog["games"].items() if a.amis or me in g.get("joueurs", [])}  # sans --amis : mes parties

    def players_of(g):  # joueurs dont on regarde le rôle : moi seul, ou tous les suivis avec --amis
        return g.get("joueurs", []) if a.amis else [me]

    def filter_roles():  # écarter les parties jouées hors des rôles prévus (dès que le rôle est connu)
        for gid in scope:
            g = prog["games"][gid]
            if g["state"] in ("a_telecharger", "telecharge") and role_ok(client, gid, g, players_of(g)) is False:
                g["state"] = "hors_role"
                part = os.path.join(OUT, f"{gid}.partiel.json")
                if os.path.exists(part):
                    os.remove(part)
                roles = ", ".join(f"{n} {r}" for n, r in g["roles"].items())
                log(f"{gid} : écartée, hors des rôles prévus ({roles})")
        save_json(PROGRESS, prog, indent=1)

    if a.liste:
        filter_roles()
        status(prog, client, scope)
        return
    ensure_replay_api()
    replay_settings_on()
    if a.carte:
        capture_map(client, prog)
        return

    while True:
        filter_roles()
        todo = sorted(((gid, g) for gid, g in prog["games"].items()
                       if gid in scope and g["state"] in ("a_telecharger", "telecharge")),
                      key=lambda kv: kv[1]["date"], reverse=True)
        if not todo:
            break
        # d'abord les parties déjà téléchargées (aucune attente), puis les autres
        ready = [kv for kv in todo if os.path.exists(rofl_path(client, kv[0]))]
        if not ready:
            gid, g = todo[0]
            ok = download(client, prog, gid)
            if ok is None:
                left, wait = downloads_left(prog)
                log(f"Limite de {DL_PER_HOUR} téléchargements/heure atteinte : reprise dans {int(wait // 60) + 1} min "
                    f"(Ctrl+C pour arrêter, relancer plus tard reprendra ici)")
                time.sleep(max(wait, 30) + 5)
                continue
            g["state"] = "telecharge" if ok else "echec"
            if ok:
                log(f"{gid} : replay téléchargé ({downloads_left(prog)[0]} téléchargement(s) restant(s) cette heure)")
            save_json(PROGRESS, prog, indent=1)
            continue
        gid, g = ready[0]
        g["state"] = "telecharge"
        save_json(PROGRESS, prog, indent=1)
        kept = [x for x in scope if prog["games"][x]["state"] != "hors_role"]
        done = sum(1 for x in kept if prog["games"][x]["state"] in ("fini", "echec"))
        tag = f"[{done + 1}/{len(kept)}] "
        print("\n" + "-" * 100)
        status(prog, client, scope, current=gid)
        print("-" * 100)
        log(f"{tag}{gid} ({QUEUES[g['queue']]}, {g['date'][:10]}) : lecture du replay (tu peux utiliser ton PC, sans réduire la fenêtre du jeu)")
        try:
            length = launch_replay(client, gid)  # ferme d'abord tout replay resté ouvert, et vérifie
            part = record(gid, length, a.vitesse, tag)
            close_replay(client)
            finalize(client, gid, g, part)
            g["state"] = "fini"
            try:  # met à jour l'onglet Replays du site (site/rc/)
                import replays_site
                replays_site.main()
            except Exception as e:
                log(f"Résumé pour le site non mis à jour ({e})")
        except GameBusy:
            log("Une partie est en cours : j'attends 5 minutes avant de continuer")
            time.sleep(300)
            continue
        except (urllib.error.URLError, RuntimeError, ConnectionError, TimeoutError, OSError) as e:
            g["essais"] = g.get("essais", 0) + 1
            log(f"{tag}{gid} : problème pendant la lecture ({e}), essai {g['essais']}/4")
            try:
                close_replay(client)
            except GameBusy:
                pass
            except RuntimeError as e2:
                log(f"{e2} : arrêt. Ferme la fenêtre du jeu à la main puis relance le script.")
                save_json(PROGRESS, prog, indent=1)
                return
            if g["essais"] >= 4:
                g["state"] = "echec"
        save_json(PROGRESS, prog, indent=1)
    print()
    status(prog, client, scope)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nArrêté. Relance le script pour reprendre où il en était.")
    finally:
        try:  # fermer le replay en cours (jamais une vraie partie), puis remettre le réglage d'affichage d'origine
            if os.path.exists(SETTINGS_BACKUP) or os.path.exists(OLD_WINDOW_BACKUP):
                close_replay(Client())
                replay_settings_off()
        except Exception as e:
            print(f"Réglages du jeu non remis ({e}) : ils le seront au prochain arrêt du script.")
