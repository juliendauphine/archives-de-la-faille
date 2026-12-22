#!/usr/bin/env python3
"""Profils SoloQ des joueurs pros (LEC, LCS, LCK, LPL 2026) : le « pro qui te ressemble » de l'onglet Bilan.

  python pros_site.py --comptes          # liste des pros et de leurs comptes SoloQ (Leaguepedia), à refaire par saison
  python pros_site.py                    # télécharge les parties qui manquent, puis écrit site/notes/pros.json
  python pros_site.py --sans-telecharger # réécrit site/notes/pros.json avec ce qui est déjà sur le PC
  python pros_site.py --dpm comptes.json # idem avec les comptes relevés sur dpm.lol par lire_dpm.js (LCK, LPL, LCS)
  python pros_site.py --complement --cible 80 --seulement "Viper,Knight"   # seulement ces pros, 80 parties à leur poste
  python pros_site.py --complement       # parties plus anciennes du compte principal : jusqu'à 100 à son poste
  python pros_site.py --lolpros          # pros encore sans profil : compte le plus joué de la saison selon lolpros.gg,
                                         # ses 100 dernières SoloQ (surtout des joueurs LEC : lolpros suit surtout l'EUW)

Premier lancement : plusieurs heures (2 requêtes par partie, 100 requêtes / 2 min par région). On peut l'interrompre
(Ctrl+C) : ce qui est fait est gardé, relancer la commande reprend la suite.

Comptes : champ SoloqueueIds des pages joueurs de Leaguepedia (lol.fandom.com), serveurs KR, EUW et NA. La LPL joue sur les
serveurs chinois, absents de l'API Riot : seuls ses joueurs qui ont un compte coréen, européen ou américain y sont.
Poste et équipe : ceux où il a joué le plus de parties en 2026 dans ces ligues.

Parties : les dernières SoloQ (file 420) de chaque compte, serveur de sa ligue d'abord, jusqu'à PARTIES parties à son poste
(au plus TELECHARGEMENTS téléchargées). Gardées dans note/pros/ (non suivi par git), extraites comme les nôtres.
Profil : exactement celui de la page joueur (profil_site.py) : chaque stat comparée au même champion, puis percentile parmi
les joueurs Émeraude+ du poste. Le site compare ainsi un joueur et un pro sur les mêmes mesures.

site/notes/pros.json : {"min": PRO_MIN, "pros": {poste: [{"nom", "equipe", "ligue", "n", "s": {cle: [percentile, valeur]},
                                                          "champs": [nom Data Dragon des 5 plus joués],
                                                          "photo": adresse de sa photo Leaguepedia ou null}]}}
"""
import argparse
import json
import re
import sys
import threading
import time
import urllib.parse
from pathlib import Path

import pandas as pd
import requests

import download as dl

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE / "note"))
import generer_notes as g          # noqa: E402  (refus d'une partie, extraction)
import profil_site as ps           # noqa: E402

DIR = BASE / "note" / "pros"
COMPTES, SUIVI, OUT = DIR / "comptes.json", DIR / "suivi.json", BASE / "site" / "notes" / "pros.json"
LEAGUES = {"LEC": "LoL EMEA Championship", "LCS": "League of Legends Championship Series",
           "LCK": "LoL Champions Korea", "LPL": "Tencent LoL Pro League"}
HOME = {"LEC": "EUW", "LCS": "NA", "LCK": "KR", "LPL": "KR"}
SERVERS = {"KR": ("asia", "KR1"), "EUW": ("europe", "EUW"), "NA": ("americas", "NA1")}   # routage, tag par défaut
ROLE = {"Top": "TOP", "Jungle": "JUNGLE", "Mid": "MIDDLE", "Bot": "BOTTOM", "Support": "UTILITY"}
PARTIES, TELECHARGEMENTS = 40, 70    # parties voulues au poste du pro, téléchargements au plus par pro
PRO_MIN = 15                         # parties au poste pour avoir un profil
WIKI = "https://lol.fandom.com/api.php"
LOLPROS, LOLPROS_SEASON = "https://api.lolpros.gg/es/search", "season_16"
LOLPROS_PARTIES = 100                 # dernières SoloQ du compte lolpros, tous postes confondus
COMPLEMENT, COMPLEMENT_MAX = 0, 300   # --complement : parties à son poste visées, SoloQ du compte au plus


# ----- liste des pros (Leaguepedia) -----
def cargo(**p):
    out, offset = [], 0
    while True:
        params = dict(p, action="cargoquery", format="json", limit=500, offset=offset)
        for attempt in range(12):
            r = requests.get(WIKI, params=params, headers={"User-Agent": "lol-stats-fan-site/1.0"}, timeout=60)
            r.raise_for_status()
            j = r.json()
            if j.get("error", {}).get("code") != "ratelimited":
                break
            time.sleep(20 + 10 * attempt)
        if "cargoquery" not in j:
            sys.exit(f"Leaguepedia : {j.get('error')}")
        rows = [x["title"] for x in j["cargoquery"]]
        out += rows
        time.sleep(4)                # Leaguepedia limite fort les requêtes
        if len(rows) < 500:
            return out
        offset += 500


def quote(values):
    return ",".join("'" + v.replace("'", "\\'") + "'" for v in values)


def accounts(text):
    """« '''KR:''' A#KR1, B<br>'''EUW:''' C#123 » -> [["KR", "A#KR1"], ["KR", "B#KR1"], ["EUW", "C#123"]]"""
    out, server = [], None
    text = re.sub(r"<br\s*/?>", ",", text or "")
    for piece in re.split(r"('''\s*[A-Z]+\s*:?\s*''':?)", text):
        m = re.fullmatch(r"'''\s*([A-Z]+)\s*:?\s*''':?", piece.strip())
        if m:
            server = m.group(1)
            continue
        if server not in SERVERS:
            continue
        for name in piece.split(","):
            name = re.sub(r"<[^>]+>|'''", "", name).strip()
            if name:
                out.append([server, name if "#" in name else f"{name}#{SERVERS[server][1]}"])
    return out


def build_list():
    seen = {}
    for short, league in LEAGUES.items():
        names = [t["Name"] for t in cargo(tables="Tournaments", fields="Name", where=f"Year=2026 AND League='{league}'")
                 if "Showmatch" not in t["Name"]]
        rows = cargo(tables="ScoreboardPlayers=SP,Tournaments=T", join_on="SP.OverviewPage=T.OverviewPage",
                     fields="SP.Link=Link,SP.Team=Team,SP.Role=Role,COUNT(*)=N", where=f"T.Name IN ({quote(names)})",
                     group_by="SP.Link,SP.Team,SP.Role")
        for r in rows:
            if r["Role"] in ROLE:
                seen.setdefault(r["Link"], []).append((int(r["N"]), short, r["Team"], ROLE[r["Role"]]))
        print(f"{short} : {len(rows)} joueurs × équipe × poste", flush=True)
    links, pages = sorted(seen), {}
    for i in range(0, len(links), 40):
        for x in cargo(tables="Players", fields="OverviewPage,ID,SoloqueueIds", where=f"OverviewPage IN ({quote(links[i:i + 40])})"):
            pages[x["OverviewPage"]] = x
    pros = {}
    for link, played in seen.items():
        role = max({r for *_, r in played}, key=lambda r: sum(n for n, *_, x in played if x == r))
        n, league, team, _ = max(p for p in played if p[3] == role)
        page = pages.get(link, {})
        found = accounts(page.get("SoloqueueIds"))
        found.sort(key=lambda a: a[0] != HOME[league])          # serveur de sa ligue d'abord
        pros[link] = {"nom": page.get("ID") or link, "equipe": team, "ligue": league, "poste": role, "comptes": found}
    old = g.read(COMPTES) if COMPTES.exists() else {}
    for k, p in pros.items():               # compte principal trouvé avant (lolpros, dpm.lol) : gardé
        if "principal" in old.get(k, {}):
            p["principal"] = old[k]["principal"]
    g.write(COMPTES, pros, indent=1)
    have = sum(1 for p in pros.values() if p["comptes"])
    print(f"{COMPTES.relative_to(BASE)} : {len(pros)} pros, dont {have} avec au moins un compte KR / EUW / NA")


# ----- téléchargement -----
class Store:
    """Parties extraites (note/pros/) et suivi : {pro: {"puuid": {...}, "ids": [...], "faits": [...], "poste": n}}."""

    def __init__(self):
        self.lock = threading.Lock()
        self.suivi = g.read(SUIVI) if SUIVI.exists() else {}
        self.known = set()
        for f in (DIR / "games").glob("*.parquet"):
            self.known |= set(pd.read_parquet(f, columns=["match_id"])["match_id"])
        self.refused = set(g.read(DIR / "refus.json")) if (DIR / "refus.json").exists() else set()
        self.positions = {}          # match_id -> {puuid: poste}, pour compter les parties au poste du pro
        for f in (DIR / "players").glob("*.parquet"):
            d = pd.read_parquet(f, columns=["match_id", "puuid", "position"])
            for m, u, p in zip(d["match_id"], d["puuid"], d["position"]):
                self.positions.setdefault(m, {})[u] = p
        self.store = g.ParquetStore(DIR, batch_size=20)

    def add(self, mid, match, timeline):
        with self.lock:
            if mid in self.known or mid in self.refused:
                return
            why = g.refusal(match, timeline)
            if why:
                self.refused.add(mid)
                return why
            self.store.add(*g.extract_game(match, timeline, None))
            self.known.add(mid)
            self.positions[mid] = {p["puuid"]: p.get("teamPosition") for p in match["info"]["participants"]}

    def save(self):
        with self.lock:
            self.store.flush()
            g.write(SUIVI, self.suivi)
            g.write(DIR / "refus.json", sorted(self.refused))


def api(region, path, params=None):
    for wait in (5, 15, 60, 180, None):
        try:
            return dl.api(region, path, params)
        except requests.RequestException:
            if wait is None:
                raise
            time.sleep(wait)


def at_role(lib, key, pro):
    puuids = set(lib.suivi[key]["puuid"].values())
    return sum(1 for m in lib.suivi[key]["faits"] if any(lib.positions.get(m, {}).get(u) == pro["poste"] for u in puuids))


def fetch_pro(lib, key, pro, log):
    state = lib.suivi.setdefault(key, {"puuid": {}, "ids": [], "faits": []})
    if not state["ids"]:                                    # comptes et listes de parties, une seule fois
        for server, riot_id in pro["comptes"]:
            name, _, tag = riot_id.partition("#")
            a = api("europe", f"/riot/account/v1/accounts/by-riot-id/{urllib.parse.quote(name)}/{urllib.parse.quote(tag)}")
            if not a:
                continue
            region = SERVERS[server][0]
            state["puuid"][riot_id] = a["puuid"]
            ids = api(region, f"/lol/match/v5/matches/by-puuid/{a['puuid']}/ids", {"queue": 420, "count": 100}) or []
            state["ids"] += [m for m in ids if m not in state["ids"]]
    done = set(state["faits"])
    for mid in state["ids"]:
        if at_role(lib, key, pro) >= PARTIES or len(done) >= TELECHARGEMENTS:
            break
        if mid in done:
            continue
        get_game(lib, mid)
        state["faits"].append(mid)
        done.add(mid)
    state["poste"] = at_role(lib, key, pro)
    log(f"{pro['nom']:16} {pro['ligue']} {pro['poste']:8} {state['poste']} partie(s) à son poste")


def from_lolpros(pros, missing):
    """Pros sans profil : leur compte le plus joué cette saison selon lolpros.gg (surtout EUW, donc surtout la LEC)."""
    found = 0
    for key in missing:
        pro = pros[key]
        r = requests.get(LOLPROS, params={"query": pro["nom"]}, headers={"User-Agent": "lol-stats-fan-site/1.0"}, timeout=30)
        time.sleep(1)
        hits = [h for h in (r.json() if r.ok else []) if h.get("name", "").lower() == pro["nom"].lower() and h.get("league_player")]
        if not hits:
            continue
        best = []
        for a in hits[0]["league_player"]["accounts"]:
            season = next((s["end"] for s in a.get("seasons", []) if s["id"] == LOLPROS_SEASON), None)
            n = season["wins"] + season["losses"] if season else 0
            if n and a["server"] in SERVERS:
                best.append((n, a["server"], a["summoner_name"]))
        if best:
            n, server, name = max(best)
            pro["principal"] = [server, name, n, "lolpros"]
            found += 1
            print(f"  {pro['nom']:16} {pro['ligue']} {name} ({server}, {n} parties cette saison)", flush=True)
    g.write(COMPTES, pros, indent=1)
    print(f"lolpros : compte trouvé pour {found} pros sur {len(missing)} sans profil")


def from_dpm(pros, missing, path):
    """Pros sans profil : comptes relevés sur leurs pages dpm.lol/pro/<nom> (dpm.lol refuse les scripts : la page est lue
    dans un navigateur, voir lire_dpm.js). Fichier : {nom: [titre de la page, [[Nom#TAG, parties, serveur], ...]]}."""
    seen, found = json.loads(Path(path).read_text(encoding="utf-8")), 0
    for key in missing:
        pro = pros[key]
        page = seen.get(re.sub(r"\s*\(.*\)", "", pro["nom"]))
        if not page or not page[0] or page[0].lower() != re.sub(r"\s*\(.*\)", "", pro["nom"]).lower():
            continue
        best = [(n, server, riot_id) for riot_id, n, server in page[1] if n and server in SERVERS]
        if best:
            n, server, name = max(best)
            pro["principal"] = [server, name, n, "dpm.lol"]
            found += 1
            print(f"  {pro['nom']:16} {pro['ligue']} {name} ({server}, {n} parties)", flush=True)
    g.write(COMPTES, pros, indent=1)
    print(f"dpm.lol : compte trouvé pour {found} pros sur {len(missing)} sans profil")


def fetch_principal(lib, key, pro, log):
    """Ses LOLPROS_PARTIES dernières SoloQ, tous postes confondus (on ne garde ensuite que celles à son poste)."""
    state = lib.suivi.setdefault(key, {"puuid": {}, "ids": [], "faits": []})
    server, riot_id, *_ = pro["principal"]
    if state.get("lolpros") != riot_id:
        name, _, tag = riot_id.partition("#")
        a = api("europe", f"/riot/account/v1/accounts/by-riot-id/{urllib.parse.quote(name)}/{urllib.parse.quote(tag)}")
        if not a:
            return log(f"{pro['nom']:16} {riot_id} introuvable chez Riot")
        state["puuid"][riot_id] = a["puuid"]
        state["lolpros_ids"] = api(SERVERS[server][0], f"/lol/match/v5/matches/by-puuid/{a['puuid']}/ids",
                                   {"queue": 420, "count": LOLPROS_PARTIES}) or []
        state["lolpros"] = riot_id
    done = set(state["faits"])

    def get_all(ids):
        for mid in ids:
            if COMPLEMENT and at_role(lib, key, pro) >= COMPLEMENT:
                return
            if mid not in done:
                get_game(lib, mid)
                state["faits"].append(mid)
                done.add(mid)

    get_all(state["lolpros_ids"])
    # --complement : parties plus anciennes du même compte, tant qu'il en a moins de COMPLEMENT à son poste
    while COMPLEMENT and not state.get("fin") and len(state["lolpros_ids"]) < COMPLEMENT_MAX \
            and at_role(lib, key, pro) < COMPLEMENT:
        page = api(SERVERS[server][0], f"/lol/match/v5/matches/by-puuid/{state['puuid'][riot_id]}/ids",
                   {"queue": 420, "start": len(state["lolpros_ids"]), "count": 100}) or []
        state["lolpros_ids"] += page
        state["fin"] = len(page) < 100          # plus rien de plus ancien sur ce compte
        get_all(page)
    state["poste"] = at_role(lib, key, pro)
    log(f"{pro['nom']:16} {pro['ligue']} {pro['poste']:8} {state['poste']} partie(s) à son poste ({pro['principal'][3]})")


def get_game(lib, mid):
    if mid in lib.known or mid in lib.refused:
        return
    region = SERVERS["KR" if mid.startswith("KR") else "NA" if mid.startswith("NA") else "EUW"][0]
    match = api(region, f"/lol/match/v5/matches/{mid}")
    timeline = api(region, f"/lol/match/v5/matches/{mid}/timeline") if match else None
    try:
        if not timeline or lib.add(mid, match, timeline):
            lib.refused.add(mid)
    except (KeyError, IndexError, TypeError, ValueError):
        lib.refused.add(mid)


def download(lib, pros, stop, only=None):
    """Un fil par serveur de ligue (KR, EUW, NA) : les limites de l'API Riot sont comptées par région."""
    server = lambda p: p["principal"][0] if "principal" in p else p["comptes"][0][0] if p["comptes"] else None
    # par serveur, d'abord les pros dont le compte principal n'a pas encore été traité, puis les autres (rattrapage)
    new = lambda k, p: "principal" in p and lib.suivi.get(k, {}).get("lolpros") != p["principal"][1]
    todo = {s: sorted([k for k, p in pros.items() if server(p) == s], key=lambda k: not new(k, pros[k])) for s in SERVERS}
    if only is not None:                    # --seulement : ces pros-là, dans l'ordre donné
        todo = {s: [k for k in only if server(pros[k]) == s] for s in SERVERS}
    total, count, lock = sum(map(len, todo.values())), [0], threading.Lock()

    def log(text):
        with lock:
            count[0] += 1
            print(f"  {count[0]}/{total} {text}", flush=True)
            if count[0] % 5 == 0:
                lib.save()

    def run(keys):
        for k in keys:
            if stop.is_set():
                return
            (fetch_principal if "principal" in pros[k] else fetch_pro)(lib, k, pros[k], log)

    print(f"{total} pros avec un compte KR / EUW / NA", flush=True)
    threads = [threading.Thread(target=run, args=(keys,), daemon=True) for keys in todo.values() if keys]
    for t in threads:
        t.start()
    while any(t.is_alive() for t in threads):
        time.sleep(1)


# ----- photos (Leaguepedia) -----
def photos(keys):
    """{page Leaguepedia: adresse de sa photo la plus récente, 96 px de large}, gardé dans note/pros/photos.json.
    Table PlayerImages : sa date est vide, l'année est dans le nom du fichier (« T1 Faker 2026 LCK Cup.png »)."""
    path = DIR / "photos.json"
    known = g.read(path) if path.exists() else {}
    todo = [k for k in keys if k not in known]
    if not todo:
        return known
    try:
        files = {}
        for i in range(0, len(todo), 40):
            for x in cargo(tables="PlayerImages", fields="FileName,Link", where=f"Link IN ({quote(todo[i:i + 40])})"):
                files.setdefault(x["Link"].lower(), []).append(x["FileName"])
        year = lambda f: max([int(y) for y in re.findall(r"(?<!\d)(20\d\d)(?!\d)", f)] or [0])
        best = {k: max(files[k.lower()], key=year) for k in todo if files.get(k.lower())}
        names = list(best.values())
        urls = {}
        for i in range(0, len(names), 40):
            r = requests.get(WIKI, params={"action": "query", "titles": "|".join("File:" + f for f in names[i:i + 40]),
                                           "prop": "imageinfo", "iiprop": "url", "iiurlwidth": 96, "format": "json"},
                             headers={"User-Agent": "lol-stats-fan-site/1.0"}, timeout=60)
            j = r.json()
            norm = {n["to"]: n["from"] for n in j["query"].get("normalized", [])}
            for page in j["query"]["pages"].values():
                info = page.get("imageinfo")
                if info:
                    urls[norm.get(page["title"], page["title"])[5:]] = info[0].get("thumburl") or info[0]["url"]
            time.sleep(4)
        for k in todo:
            known[k] = urls.get(best.get(k))         # None : pas de photo, on ne redemande pas
        g.write(path, known, indent=1)
    except (requests.RequestException, KeyError, ValueError, SystemExit) as e:
        print(f"Photos Leaguepedia non récupérées ({type(e).__name__}) : pros.json sans les nouvelles photos")
    return known


# ----- profils -----
def publish(pros, suivi):
    ref = json.loads(ps.REF.read_text(encoding="utf-8"))
    tables = {p: (ps.unpack(t["moyenne"]), ps.unpack(t["ecart"])) for p, t in ref["patchs"].items()}
    d = ps.load(DIR)
    known = sorted(tables, key=ps.patch_key)
    order = lambda p: ps.patch_key(p)[0] * 100 + ps.patch_key(p)[1]
    used = d["patch"].map({p: min(known, key=lambda k: abs(order(k) - order(p))) for p in d["patch"].unique()})
    z = pd.concat([ps.gaps(part, tables[p]) for p, part in d.groupby(used)]).reindex(d.index)
    exp = [ps.expected(part, tables[p]) for p, part in d.groupby(used)]
    M, S = (pd.concat([e[i] for e in exp]).reindex(d.index) for i in (0, 1))
    out, names = {}, {}
    pics = photos(list(pros))
    files = sorted((BASE / "cache" / "ddragon").glob("champion_*.json"), key=lambda f: ps.patch_key(f.stem.split("_")[1]))
    if files:                       # id Riot -> nom Data Dragon (« MissFortune »), celui des images du site
        names = {int(c["key"]): c["id"] for c in json.loads(files[-1].read_text(encoding="utf-8"))["data"].values()}
    for key, pro in pros.items():
        puuids = set(suivi.get(key, {}).get("puuid", {}).values())
        at = d.index[d["puuid"].isin(puuids) & (d["pos"] == pro["poste"])]
        if len(at) < PRO_MIN:
            continue
        none = pd.DataFrame(index=at, columns=["note", "avant", "apres"], dtype="float64")
        prof = ps.profile(d.loc[at], z.loc[at], M.loc[at], S.loc[at], none, pro["poste"], ref["quantiles"][pro["poste"]])
        champs = d.loc[at, "champ"].value_counts().index[:5].tolist()
        out.setdefault(pro["poste"], []).append({"nom": pro["nom"], "equipe": re.sub(r"\s*\(.*\)$", "", pro["equipe"]), "ligue": pro["ligue"],
                                                 "n": len(at), "s": prof["s"], "champs": [names.get(int(c), str(c)) for c in champs],
                                                 "photo": pics.get(key)})
    ps.write(OUT, {"min": PRO_MIN, "pros": out})
    print(f"site/notes/pros.json : {sum(map(len, out.values()))} pros avec au moins {PRO_MIN} parties à leur poste")
    for role, rows in out.items():
        print(f"  {role:8} {len(rows)}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--comptes", action="store_true", help="refaire la liste des pros depuis Leaguepedia")
    ap.add_argument("--sans-telecharger", action="store_true")
    ap.add_argument("--lolpros", action="store_true", help="pros sans profil : compte le plus joué selon lolpros.gg")
    ap.add_argument("--complement", action="store_true",
                    help=f"parties plus anciennes du compte principal, jusqu'à 100 à son poste (au plus {COMPLEMENT_MAX} parties)")
    ap.add_argument("--cible", type=int, default=100, help="avec --complement : parties à son poste visées (défaut 100)")
    ap.add_argument("--seulement", metavar="NOMS", help="ne télécharger que ces pros, ex. \"Viper,Knight\" (dans cet ordre)")
    ap.add_argument("--manquants", action="store_true", help="noms des pros sans profil ni compte principal (pour lire_dpm.js)")
    ap.add_argument("--dpm", metavar="FICHIER", help="pros sans profil : comptes relevés sur dpm.lol (voir lire_dpm.js)")
    a = ap.parse_args()
    if a.comptes or not COMPTES.exists():
        build_list()
        if a.comptes:
            return
    pros = g.read(COMPTES)
    for p in pros.values():                 # ancien nom de la clé
        if "lolpros" in p:
            p["principal"] = [*p.pop("lolpros"), "lolpros"]
    lib, stopped = Store(), None
    missing = [k for k, p in pros.items() if "principal" not in p and lib.suivi.get(k, {}).get("poste", 0) < PRO_MIN]
    if a.manquants:
        return print(json.dumps([re.sub(r"\s*\(.*\)", "", pros[k]["nom"]) for k in missing], ensure_ascii=False))
    if a.lolpros:
        from_lolpros(pros, missing)
    if a.dpm:                               # tous ceux qui n'ont pas encore de compte principal
        from_dpm(pros, [k for k, p in pros.items() if "principal" not in p], a.dpm)
    if a.complement:
        global COMPLEMENT
        COMPLEMENT = a.cible
    if not a.sans_telecharger:
        dl.KEY = dl.get_key()
        stop = threading.Event()
        try:
            only = None
            if a.seulement:
                names = [n.strip().lower() for n in a.seulement.split(",") if n.strip()]
                by = {re.sub(r"\s*\(.*\)", "", p["nom"]).lower(): k for k, p in pros.items()}
                missing_names = [n for n in names if n not in by]
                if missing_names:
                    sys.exit("Pros inconnus : " + ", ".join(missing_names))
                only = [by[n] for n in names]
            download(lib, pros, stop, only)
        except KeyboardInterrupt:
            stop.set()
            stopped = "interrompu"
        finally:
            lib.save()
    publish(pros, lib.suivi)
    if stopped:
        sys.exit(f"\nArrêt avant la fin : {stopped}. Ce qui est fait est gardé. Pour continuer : python pros_site.py")


if __name__ == "__main__":
    main()
