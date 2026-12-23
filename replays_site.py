"""Résumé léger des replays du client (replays_client/*.json) pour l'onglet « Replays » de la page joueur.

Écrit :
  site/rc/index.json      liste des parties ; par joueur suivi et par rôle : heatmaps de wards et de positions
                          (0-15, 15-30, 30+ min, par champion et par côté), début de partie du jungler
                          (camps dans l'ordre, premier gank, retour à la base, mort)
  site/rc/<gameId>.json   récap d'une partie : trajets 0-10 min des 10 joueurs, kills, wards

Lancé à la fin de replays_client.py et par mise_a_jour.bat ; peut aussi être lancé seul : python replays_site.py
"""
from __future__ import annotations

import glob
import json
import math
import os
from collections import Counter, defaultdict

import stats

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, "replays_client")
OUT = os.path.join(BASE, "site", "rc")

GRID = 48                      # heatmaps : carte découpée en 48 x 48 cases
MAP_MIN, MAX_X, MAX_Y = -120, 14870, 14980   # cadre de l'image map11.png de Data Dragon
PERIODS = ((0, 900), (900, 1800), (1800, 10 ** 6))   # 0-15, 15-30, 30+ min
RECAP_UNTIL = 600              # trajets du récap : 0-10 min
JUNGLE_UNTIL = 300             # pathing jungle : jusqu'à 5:00 au plus

# Camps de jungle, côté bleu (équipe 100) : endroits où les junglers enregistrés s'arrêtent pour taper le camp.
# Côté rouge : reflet par rapport au centre de la carte (la carte est symétrique).
CAMPS_BLUE = {"Bleu": (3540, 8097), "Gromp": (2552, 8320), "Loups": (3740, 6395),
              "Raptors": (7024, 5034), "Rouge": (7530, 3737), "Krugs": (8173, 2453)}
CAMPS_RED = {k: (14870 - x, 14870 - y) for k, (x, y) in CAMPS_BLUE.items()}
SCUTTLES = {"Crabe haut": (4400, 9600), "Crabe bas": (10470, 5270)}
CAMP_R, CAMP_STAY = 600, 4.0   # rayon d'un camp, temps passé dedans pour le compter (s)


def cell(x, y):
    f = lambda v, hi: min(GRID - 1, max(0, int((v - MAP_MIN) / (hi - MAP_MIN) * GRID)))
    return f(x, MAX_X), f(y, MAX_Y)


def period(t):
    return next(i for i, (a, b) in enumerate(PERIODS) if a <= t < b)


def lane_of(x, y):
    """Voie où se trouve un point (None = jungle / rivière / base)."""
    if x < 2300 or y > 12500:
        return "top" if not (x < 2300 and y < 2300) else None
    if y < 2300 or x > 12500:
        return "bot" if not (x > 12500 and y > 12500) else None
    if abs(x - y) < 1300 and 2500 < x < 12300:
        return "mid"
    return None


LANE_ROLES = {"top": {"TOP"}, "mid": {"MIDDLE"}, "bot": {"BOTTOM", "UTILITY"}}


FOUNTAIN = {100: (400, 400), 200: (14340, 14390)}
PATH_UNTIL = 480   # début de partie du jungler : au plus jusqu'à 8:00


def first_gank(res, name):
    """Premier gank : après 2:30, le jungler reste au moins 3 s dans une voie, près (< 1000) d'un adversaire de cette voie."""
    roles = {p["riotIdGameName"]: p["position"] for p in res["players"]}
    teams = {p["riotIdGameName"]: p["team"] for p in res["players"]}
    start = None
    for p in res["positions"]:
        t, pos = p["t"], p.get(name)
        if t < 150 or not pos:
            continue
        lane = lane_of(*pos)
        foes = [n for n, r in roles.items() if lane and teams[n] != teams[name] and r in LANE_ROLES[lane] and p.get(n)]
        if lane and any(math.dist(pos, p[n]) < 1000 for n in foes):
            if start is None or start[1] != lane:
                start = (t, lane)
            elif t - start[0] >= 3:
                return {"t": round(start[0]), "lane": lane}
        else:
            start = None
    return None


def jungle_stats(res, name, team):
    """Début de partie du jungler : camps dans l'ordre (premier passage, avec l'heure), jusqu'à son premier gank,
    son premier retour à la base ou sa première mort. Camps nommés par rapport à lui (son Bleu, « Bleu adverse »…)."""
    own, enemy = (CAMPS_BLUE, CAMPS_RED) if team == 100 else (CAMPS_RED, CAMPS_BLUE)
    camps = {**own, **{k + " adverse": v for k, v in enemy.items()}, **SCUTTLES}
    gank = first_gank(res, name)
    death = next((k["t"] for k in res["kills"] if k["victim"] == name), None)
    back = None
    for p in res["positions"]:
        if p["t"] > 100 and p.get(name) and math.dist(p[name], FOUNTAIN[team]) < 1500:
            back = round(p["t"]); break
    ends = [(x, k) for x, k in ((gank and gank["t"], "gank"), (death, "mort"), (back, "base")) if x is not None]
    stop, kind = min(ends) if ends else (PATH_UNTIL, None)
    stop = min(stop, PATH_UNTIL)
    path, seq, cur, since = [], [], None, None
    for p in res["positions"]:
        t, pos = p["t"], p.get(name)
        if t >= stop:
            break
        if not pos or t < 55:  # les camps apparaissent à 1:00
            continue
        near = min(camps, key=lambda c: math.dist(pos, camps[c]))
        near = near if math.dist(pos, camps[near]) < CAMP_R else None
        if near != cur:
            cur, since = near, t
        elif near and t - since >= CAMP_STAY:
            if not seq or seq[-1] != near:
                seq.append(near)
            if near not in [x["n"] for x in path]:
                path.append({"n": near, "t": round(since)})
    if kind and stop < PATH_UNTIL:
        path.append({"n": {"gank": "Gank " + (gank["lane"] if gank else ""), "mort": "Mort", "base": "Base"}[kind],
                     "t": round(stop), "end": kind})
    return {"seq": seq[:6], "path": path, "gank": gank, "death": death and round(death), "back": back}


# --------------------------------------------------------------------------- #
# Wards : tri avec la timeline Riot (heure exacte, poseur et type de chaque ward posée)
# --------------------------------------------------------------------------- #
RIOT_DIR = os.path.join(SRC, "riot")
WARD_TYPES = {"YELLOW_TRINKET": "stealth", "SIGHT_WARD": "stealth", "CONTROL_WARD": "control", "BLUE_TRINKET": "farsight"}


def riot_files(gid):
    """(partie, timeline) de l'API Riot : dossier games/ (parties d'équipe) ou replays_client/riot/ ; None si absents."""
    for d, prefix in ((stats.GAMES, "EUW1_"), (RIOT_DIR, "")):
        m, t = os.path.join(d, f"{prefix}{gid}.json"), os.path.join(d, f"{prefix}{gid}_timeline.json")
        if os.path.exists(m) and os.path.exists(t):
            with open(m, encoding="utf-8") as f1, open(t, encoding="utf-8") as f2:
                return json.load(f1), json.load(f2)
    return None


def fetch_riot(gid):
    """Télécharge partie + timeline avec la clé de key.txt. True si c'est fait, False sinon (clé expirée, etc.)."""
    if riot_files(gid):
        return True
    try:
        import download
        download.KEY = download.KEY or download.get_key()
        os.makedirs(RIOT_DIR, exist_ok=True)
        for suffix, name in (("", f"{gid}.json"), ("/timeline", f"{gid}_timeline.json")):
            path = os.path.join(RIOT_DIR, name)
            if not os.path.exists(path):
                data = download.api("europe", f"/lol/match/v5/matches/EUW1_{gid}{suffix}")
                if data is None:
                    return False
                with open(path, "w", encoding="utf-8") as f:
                    json.dump(data, f)
        return True
    except (SystemExit, Exception) as e:  # download.api quitte le programme si la clé est expirée
        print(f"Timeline de {gid} non téléchargée ({str(e).splitlines()[0] if str(e) else 'clé API ?'})")
        return False


def match_wards(res, riot):
    """Associe chaque ward posée d'après la timeline à une barre détectée de la même équipe, apparue au même moment.
    Les barres sans pose correspondante (âmes de Senna, champignons de Teemo, tentacules…) sont écartées."""
    match, tl = riot
    who = {p["participantId"]: (p.get("riotIdGameName") or p.get("summonerName"), p["teamId"]) for p in match["info"]["participants"]}
    events = sorted((e for f in tl["info"]["frames"] for e in f["events"]
                     if e["type"] == "WARD_PLACED" and e.get("wardType") in WARD_TYPES and e.get("creatorId") in who),
                    key=lambda e: e["timestamp"])
    pos_at = {}  # position du poseur au moment de la pose (pour départager deux barres possibles)
    times = [p["t"] for p in res["positions"]]
    import bisect
    free = sorted(res["wards"], key=lambda w: w["placed"])
    used, out = set(), []
    for e in events:
        ts = e["timestamp"] / 1000
        name, team = who[e["creatorId"]]
        side = "ORDER" if team == 100 else "CHAOS"
        i = bisect.bisect_left(times, ts)
        me = res["positions"][min(i, len(times) - 1)].get(name)
        # barre de la même équipe, apparue entre 1,5 s avant et 4 s après la pose, à portée du poseur (< 1500)
        cands = [i for i, w in enumerate(free) if i not in used and w["team"] == side and -1.5 <= w["placed"] - ts <= 4
                 and (not me or math.dist(me, (w["x"], w["z"])) < 1500)]
        if not cands:
            continue
        best = min(cands, key=lambda i: (math.dist(me, (free[i]["x"], free[i]["z"])) if me else 0) / 600 + abs(free[i]["placed"] - ts))
        used.add(best)
        w = dict(free[best], owner=name, type=WARD_TYPES[e["wardType"]], kind=e["wardType"], placed_exact=round(ts, 2))
        out.append(w)
    return out, len(events)


def clean_wards(res):
    """Écarte les objets pris pour des wards (champignons de Teemo, pièges…) : ils ont aussi une barre de vie.
    Si un joueur a nettement plus de « wards » détectées que de wards posées d'après le fichier .rofl, on ne garde que
    ce nombre-là, en prenant celles dont la durée de vie ressemble le plus à une ward (~90-150 s) ; les autres sont
    marquées « objet ». Ne fait rien si le .rofl ne correspond pas à la partie enregistrée."""
    st = {x["RIOT_ID_GAME_NAME"]: x for x in res.get("rofl_stats") or []}
    names = {p["riotIdGameName"] for p in res["players"]}
    if set(st) != names:
        return res["wards"]
    for nm in names:
        mine = [w for w in res["wards"] if w.get("owner") == nm]
        placed = int(st[nm].get("WARD_PLACED", 0) or 0)
        if len(mine) > placed + 2:
            mine.sort(key=lambda w: abs((w["gone"] - w["placed"]) - 110))
            for w in mine[placed:]:
                w["objet"] = True
    return [w for w in res["wards"] if not w.get("objet")]


def main():
    os.makedirs(OUT, exist_ok=True)
    tracked = {label.split("#")[0].lower(): label for label, _, _ in stats.tracked()}
    index = defaultdict(lambda: defaultdict(lambda: {
        "games": [], "wards": [Counter() for _ in PERIODS], "pos": [Counter() for _ in PERIODS], "jungle": []}))
    n, games_list = 0, []
    for path in sorted(glob.glob(os.path.join(SRC, "*.json"))):
        if os.path.basename(path) == "progress.json" or path.endswith(".partiel.json"):
            continue
        with open(path, encoding="utf-8") as f:
            res = json.load(f)
        names = {p["riotIdGameName"] for p in res["players"]}
        if res.get("rofl_stats") and {x["RIOT_ID_GAME_NAME"] for x in res["rofl_stats"]} != names:
            print(f"{os.path.basename(path)} : ignoré, l'enregistrement ne correspond pas au fichier .rofl (mauvaise partie lue)")
            continue
        riot = riot_files(res["gameId"]) or (fetch_riot(res["gameId"]) and riot_files(res["gameId"]))
        if riot:
            res["wards"], _ = match_wards(res, riot)
            ward_src = "timeline"
        else:  # pas de timeline (clé API expirée) : estimation, à refaire quand la timeline sera là
            res["wards"] = clean_wards(res)
            ward_src = "estimation"
        gid, st = str(res["gameId"]), {s["RIOT_ID_GAME_NAME"]: s for s in res.get("rofl_stats") or []}
        team_of = {p["riotIdGameName"]: (100 if p["team"] == "ORDER" else 200) for p in res["players"]}
        champ_of = {p["riotIdGameName"]: (st.get(p["riotIdGameName"], {}).get("SKIN") or p["championName"]) for p in res["players"]}
        dead = {}  # relevés où le joueur est mort (states = un relevé sur 5)
        for s in res["states"]:
            for nm, v in s.items():
                if nm != "t" and v["dead"]:
                    dead.setdefault(nm, []).append(s["t"])
        # récap de la partie
        recap = {"id": gid, "date": res["date"], "queue": res["queue"], "length": round(res["length"]), "wards_src": ward_src,
                 "players": [{"name": p["riotIdGameName"], "champ": champ_of[p["riotIdGameName"]], "team": team_of[p["riotIdGameName"]],
                              "pos": p["position"], "win": st.get(p["riotIdGameName"], {}).get("WIN") == "Win"} for p in res["players"]],
                 "track": {}, "kills": [{"t": k["t"], "k": k["killer"], "v": k["victim"], "pos": k["pos"]} for k in res["kills"] if k["pos"]],
                 "wards": [{"t": w.get("placed_exact", w["placed"]), "e": w["gone"], "x": w["x"], "y": w["z"], "team": 100 if w["team"] == "ORDER" else 200,
                            "type": w["type"], "o": w.get("owner")} for w in res["wards"]]}
        last = -9
        for p in res["positions"]:
            if p["t"] > RECAP_UNTIL:
                break
            if p["t"] - last < 1:
                continue
            last = p["t"]
            for nm in team_of:
                if p.get(nm):
                    recap["track"].setdefault(nm, []).append([round(p["t"]), round(p[nm][0], -1), round(p[nm][1], -1)])
        with open(os.path.join(OUT, gid + ".json"), "w", encoding="utf-8") as f:
            json.dump(recap, f, ensure_ascii=False, separators=(",", ":"))
        games_list.append({k: recap[k] for k in ("id", "date", "queue", "length", "players")})
        # agrégats par joueur suivi
        for nm in team_of:
            label = tracked.get(nm.lower())
            role = st.get(nm, {}).get("TEAM_POSITION") or next(p["position"] for p in res["players"] if p["riotIdGameName"] == nm)
            if not label or not role:
                continue
            champ, side = champ_of[nm], team_of[nm]
            E = index[label][role]
            E["games"].append({"id": gid, "date": res["date"], "queue": res["queue"], "champ": champ,
                               "win": st.get(nm, {}).get("WIN") == "Win", "len": round(res["length"]), "side": side})
            for w in res["wards"]:
                if w.get("owner") == nm:
                    E["wards"][period(w.get("placed_exact", w["placed"]))][(champ, side) + cell(w["x"], w["z"])] += 1
            dts = sorted(dead.get(nm, []))
            for p in res["positions"]:
                pos = p.get(nm)
                if not pos:
                    continue
                if dts:  # mort si un relevé « mort » est à moins de 2 s
                    import bisect
                    i = bisect.bisect_left(dts, p["t"])
                    if any(0 <= j < len(dts) and abs(dts[j] - p["t"]) < 2 for j in (i - 1, i)):
                        continue
                E["pos"][period(p["t"])][(champ, side) + cell(*pos)] += 1
            if role == "JUNGLE":
                E["jungle"].append({"id": gid, "champ": champ, "side": side, "date": res["date"],
                                    "win": st.get(nm, {}).get("WIN") == "Win", **jungle_stats(res, nm, side)})
        n += 1
    # format compact : heatmaps = [[champion, x, y, nombre], …] par période
    out = {"grid": GRID, "games": sorted(games_list, key=lambda g: g["date"], reverse=True), "players": {}}
    for label, roles in index.items():
        out["players"][label] = {}
        for role, E in roles.items():
            out["players"][label][role] = {
                "games": sorted(E["games"], key=lambda g: g["date"], reverse=True),
                "wards": [[[c, sd, x, y, k] for (c, sd, x, y), k in C.items()] for C in E["wards"]],
                "pos": [[[c, sd, x, y, k] for (c, sd, x, y), k in C.items()] for C in E["pos"]],
                "jungle": E["jungle"]}
    keep = {g["id"] + ".json" for g in games_list} | {"index.json"}
    for f in os.listdir(OUT):  # récaps de parties supprimées ou écartées
        if f.endswith(".json") and f not in keep:
            os.remove(os.path.join(OUT, f))
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"site/rc : {n} partie(s) résumée(s)")


if __name__ == "__main__":
    main()
