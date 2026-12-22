#!/usr/bin/env python3
"""Profil des joueurs : radar de performance et jauges de style de la page joueur, écrits dans site/notes/profil.json.

  python profil_site.py                 # recalcule les profils avec les parties déjà sur le PC (quelques secondes)
  python profil_site.py --references    # recalcule d'abord les références (nouveau patch dans lol_game_downloader)

Appelé par notes_site.py : mise_a_jour.bat suffit pour les nouvelles parties.

Méthode : chaque stat d'une partie est comparée à la moyenne du même champion au même poste (en écarts-types), puis
moyennée sur les parties du joueur. Le percentile situe cette moyenne parmi les joueurs Émeraude+ qui ont au moins
REF_MIN parties à ce poste : 50 = joueur moyen sur les mêmes champions.
Références : note/data/profil_ref.json (non versionné), tirées des patchs de ../lol_game_downloader. Une partie est comparée
à son propre patch s'il est connu, sinon au plus proche.

site/notes/profil.json :
  {"patchs": [...], "ref_min": 20, "stats": {cle: [nom, unité, décimales, pôle bas, pôle haut]},
   "axes": {poste: {"perf": [cle], "style": [cle], "v3": [cle]}}, "inverse": [cle],
   "autres": {poste: {cle: percentile moyen des autres joueurs de nos parties}},
   "joueurs": {"Nom#TAG": {poste: {"tout" | "soloq" | "flex": {"n", "notes": [globale, avant 15, après 15],
                                                               "s": {cle: [percentile, vraie valeur]},
                                                               "b": {cle: [valeur à 1 %, valeur à 99 %]}}}}}}
"notes" : note v3 (globale), puis avant et après 15 min de la Note Vanilla.
"v3" : les stats de la note v3 (METHODE_note_partie.md de lol_game_downloader), pour le radar « Stats » de la page joueur.
"poids" : {poste: {question: part de la note v3 en %}}, moyenne des poids des champions (soutien : soigneurs seulement).
"v3_question" : {cle: question de la note v3} pour les stats du radar « Stats ».
"b" : jauges de style, vraie valeur des 1 % les plus bas et les plus hauts des joueurs de référence, sur ses champions.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow.dataset as ds

import stats

BASE = Path(__file__).resolve().parent
NOTE, OUT = BASE / "note", BASE / "site" / "notes"
SOURCE, REF = BASE.parent / "lol_game_downloader" / "data", NOTE / "data" / "profil_ref.json"
ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]
REF_MIN = 20          # parties d'un joueur de référence ; en dessous, la page joueur affiche un avertissement
SHOW_MIN = 5          # en dessous, pas de profil
PRIOR = 200           # parties fictives qui ramènent un champion rare vers la moyenne de son poste
HEAL_MIN = 150        # soins + boucliers / min aux alliés : au-dessus, le champion compte pour l'axe « soins »
MAIN_PATCH_GAMES = 500_000   # un patch moins fourni ne sert qu'aux moyennes par champion
PROX = 2000           # unités de jeu : « près d'un allié », comme proxAnyLane dans lol_game_downloader

# clé : nom affiché, unité, décimales, pôle bas et pôle haut (jauges de style seulement)
STATS = {
    "or15": ("Écart d’or à\u00a015", "", 0), "cs": ("CS/min", "", 1), "degats": ("Part des dégâts", "%", 0),
    "kp": ("Participation aux kills", "%", 0, "À l’écart des combats", "Dans tous les combats"),
    "batiments": ("Dégâts aux bâtiments", "/min", 0), "solo_morts": ("Morts en solo", "/partie", 1),
    "morts": ("Morts", "/partie", 1), "epiques": ("Dégâts aux monstres épiques", "/min", 0),
    "camps": ("Camps volés", "CS/partie", 1), "cc": ("CC", "s/min", 1),
    "vision": ("Vision/min", "", 2, "Peu de vision", "Beaucoup de vision"), "soins": ("Soins et boucliers", "/min", 0),
    "solo_kills": ("Solo kills", "/partie", 1, "Évite les duels", "Duelliste"),
    "encaisse": ("Dégâts encaissés", "/min", 0, "En retrait", "Frontline"),
    "groupe": ("Temps près d’un allié d’une autre lane", "%", 0, "Isolé", "Groupé"),
    "pres_lanes": ("Temps près d’une lane alliée", "%", 0, "Farm solo", "Près des lanes"),
    "roaming": ("Temps hors de sa lane près d’un allié avant 15", "%", 0, "Reste en lane", "Roaming"),
    "objectifs": ("Présence aux objectifs", "%", 0, "Loin des objectifs", "À tous les objectifs"),
    "drag_larves": ("Dragons et larves avant 15", "/partie", 1, "Peu d’objectifs tôt", "Objectifs tôt"),
    "risque": ("Part des morts de l’équipe", "%", 0, "Prudent", "Risqué"),
    "degats_style": ("Part des dégâts", "%", 0, "Peu de dégâts", "Beaucoup de dégâts"),
    "pinks": ("Wards de contrôle posées", "/partie", 1, "Peu de pinks", "Beaucoup de pinks"),
    # stats de la note v3
    "combats3": ("K + A / kills de la partie", "%", 0), "morts3": ("Morts / kills de la partie", "%", 0),
    "dpm": ("Dégâts aux champions", "/min", 0), "degats_or": ("Dégâts par or", "", 2),
    "xp15": ("Écart d’XP à\u00a015", "", 0), "duels": ("Solo kills − solo morts", "/10 min", 1),
    "part_bat": ("Part des dégâts bâtiments", "%", 0), "part_epi": ("Part des dégâts épiques", "%", 0),
}
SAME = {"pres_lanes": "groupe", "degats_style": "degats"}     # même stat, présentée autrement
MEASURED = [k for k in STATS if k not in SAME]
INVERSE = ["solo_morts", "morts", "morts3"]                             # moins il meurt, plus le percentile est haut
AXES = {
    "TOP": (["or15", "cs", "degats", "kp", "batiments", "solo_morts"],
            ["solo_kills", "encaisse", "groupe", "objectifs", "vision"]),
    "JUNGLE": (["or15", "cs", "degats", "kp", "epiques", "camps", "morts"],
               ["solo_kills", "encaisse", "pres_lanes", "drag_larves", "vision"]),
    "MIDDLE": (["or15", "cs", "degats", "kp", "batiments", "solo_morts"],
               ["solo_kills", "roaming", "risque", "objectifs", "vision"]),
    "BOTTOM": (["or15", "cs", "degats", "batiments", "solo_morts"],
               ["solo_kills", "risque", "kp", "groupe", "vision"]),
    "UTILITY": (["or15", "kp", "cc", "vision", "soins", "morts"],
                ["roaming", "degats_style", "encaisse", "objectifs", "pinks"]),
}
V3 = ["combats3", "morts3", "dpm", "degats", "degats_or", "cs", "or15", "xp15", "duels", "vision", "objectifs", "part_bat",
      "cc", "soins"]
AXES = {r: (*a, [{"part_bat": "part_epi"}.get(k, k) if r == "JUNGLE" else k for k in V3
                 if not (r == "UTILITY" and k in ("cs", "part_bat"))]) for r, a in AXES.items()}
V3_QUESTION = {"combats3": "combats", "morts3": "morts", "dpm": "degats", "degats": "degats", "degats_or": "degats",
               "cs": "farm", "or15": "lane", "xp15": "lane", "duels": "duels", "vision": "vision", "objectifs": "objectifs",
               "part_bat": "structures", "part_epi": "structures", "cc": "controle", "soins": "soutien"}
QUESTIONS = ["combats", "morts", "degats", "farm", "lane", "duels", "vision", "objectifs", "structures", "controle", "soutien"]
ALL = lambda role: list(dict.fromkeys(k for keys in AXES[role] for k in keys))
DAMAGE = [f"{k}DamageDealtToChampions_end" for k in ("physical", "magic", "true")]
TAKEN = [f"{k}DamageTaken_end" for k in ("physical", "magic", "true")]
HEALS = ["totalHealsOnTeammates_end", "totalDamageShieldedOnTeammates_end"]
OBJECTIVES = [f"{k}Takedowns_end" for k in ("dragon", "grub", "riftHerald", "baron")]
NUMBERS = DAMAGE + TAKEN + HEALS + OBJECTIVES + [
    "goldDiff_15", "xpDiff_15", "goldEarned_end", "totalMinionsKilled_end", "neutralMinionsKilled_end", "kills_end", "deaths_end", "assists_end",
    "soloKills_end", "soloDeaths_end", "damageDealtToBuildings_end", "damageDealtToEpicMonsters_end",
    "totalEnemyJungleMinionsKilled_end", "timeCCingOthers_end", "visionScore_end", "proxAnyLane_end", "proxAnyLane_15",
    "dragonTakedowns_15", "grubTakedowns_15", "detectorWardsPlaced_end"]


def zone(x, y):
    """Zone de la carte d'une position : poste de sa lane (TOP, MIDDLE, BOTTOM), JUNGLE (jungles et rivière) ou BASE.
    Calibrage (patch 16.24, minutes 3 à 14) : un top passe 82 % du temps dans sa zone, un mid 72 %, un bot 79 %."""
    z = np.full(x.shape, "JUNGLE", dtype=object)
    z = np.where((x < 2300) | (y > 12500) | (y - x > 9000), "TOP", z)
    z = np.where((y < 2300) | (x > 12500) | (x - y > 9000), "BOTTOM", z)
    z = np.where(np.abs(x - y) < 1700, "MIDDLE", z)        # 1 200 unités de part et d'autre de la diagonale
    return np.where(((x < 4800) & (y < 4800)) | ((x > 10100) & (y > 10100)), "BASE", z)


def roaming(folder, p):
    """% des minutes de 2:00 à 15:00 où le joueur est hors de sa lane (et de sa base) et à moins de 2 000 unités d'un
    allié d'une autre lane (table positions : 1 position par minute). Un gank reçu dans sa lane ne compte donc pas ;
    aider son jungler dans la jungle compte. Le support a la lane du bas : le bot et lui ne comptent pas l'un pour l'autre."""
    files = [str(f) for f in (Path(folder) / "positions").glob("*.parquet")]
    out = pd.Series(np.nan, index=p.index, dtype="float32")
    if not files:
        return out
    lane = p["position"].map({"UTILITY": "BOTTOM"}).fillna(p["position"]).astype(str)
    who = pd.DataFrame({"match_id": p["match_id"], "participant_id": p["participant_id"].astype("int8"),
                        "team": p["team"], "lane": lane, "row": p.index})
    flt = (ds.field("minute") >= 2) & (ds.field("minute") <= 15)
    found = []
    for f in files:
        t = ds.dataset(f).to_table(filter=flt).to_pandas().merge(who, on=["match_id", "participant_id"])
        if t.empty:
            continue
        where = zone(t["x"].to_numpy(), t["y"].to_numpy())
        t["off"] = (where != t["lane"].to_numpy()) & (where != "BASE")
        pairs = t.merge(t[["match_id", "minute", "team", "lane", "x", "y"]], on=["match_id", "minute", "team"],
                        suffixes=("", "_o"))
        near = (pairs["lane"] != pairs["lane_o"]) & (np.hypot(pairs["x"] - pairs["x_o"], pairs["y"] - pairs["y_o"]) <= PROX)
        hit = pairs[near & pairs["off"]].drop_duplicates(["row", "minute"]).groupby("row").size()
        minutes = t.groupby("row").size()
        found.append((hit.reindex(minutes.index).fillna(0) / minutes).astype("float32"))
    if found:
        s = pd.concat(found)
        out.loc[s.index] = s.groupby(level=0).first()
    return out


def load(folder):
    """Une ligne par joueur et par partie : champion, poste, patch et stats lisibles."""
    folder = Path(folder)
    read = lambda table, cols: ds.dataset([str(f) for f in (folder / table).glob("*.parquet")]).to_table(
        columns=cols).to_pandas()
    g = read("games", ["match_id", "patch", "duration_s", "had_afk"]).drop_duplicates("match_id")
    g = g[(g["duration_s"] >= 900) & ~g["had_afk"].fillna(False).astype(bool)]
    p = read("players", ["match_id", "puuid", "participant_id", "team", "champion_id", "position", *NUMBERS])
    p = p.drop_duplicates(["match_id", "puuid"]).merge(g, on="match_id")
    p[NUMBERS] = p[NUMBERS].astype("float32")
    p = p[p["goldDiff_15"].notna()].reset_index(drop=True)
    v, minutes, side = p.__getitem__, p["duration_s"].astype("float32") / 60, [p["match_id"], p["team"]]
    total = lambda x, how="sum": x.groupby(side).transform(how)
    part = lambda x, whole: 100 * x / whole.where(whole > 0)
    damage, objectives = p[DAMAGE].sum(axis=1), p[OBJECTIVES].sum(axis=1, min_count=1)
    # note v3 : kills et morts rapportés aux kills de toute la partie, pas de l'équipe
    game_kills = v("kills_end").groupby(p["match_id"]).transform("sum")
    out = pd.DataFrame({
        "match_id": v("match_id"), "puuid": v("puuid"), "patch": v("patch").astype(str),
        "champ": v("champion_id").astype(int), "pos": v("position").astype(str),
        "or15": v("goldDiff_15"), "cs": (v("totalMinionsKilled_end") + v("neutralMinionsKilled_end")) / minutes,
        "degats": part(damage, total(damage)), "kp": part(v("kills_end") + v("assists_end"), total(v("kills_end"))),
        "batiments": v("damageDealtToBuildings_end") / minutes, "solo_morts": v("soloDeaths_end"),
        "morts": v("deaths_end"), "epiques": v("damageDealtToEpicMonsters_end") / minutes,
        "camps": v("totalEnemyJungleMinionsKilled_end"), "cc": v("timeCCingOthers_end") / minutes,
        "vision": v("visionScore_end") / minutes, "soins": p[HEALS].sum(axis=1) / minutes,
        "solo_kills": v("soloKills_end"), "encaisse": p[TAKEN].sum(axis=1) / minutes,
        "groupe": 100 * v("proxAnyLane_end"), "roaming": 100 * roaming(folder, p),
        # par rapport au coéquipier le plus présent, comme dans la Note Vanilla
        "objectifs": part(objectives, total(objectives, "max")),
        "drag_larves": v("dragonTakedowns_15") + v("grubTakedowns_15"),
        "risque": part(v("deaths_end"), total(v("deaths_end"))), "pinks": v("detectorWardsPlaced_end"),
        "combats3": part(v("kills_end") + v("assists_end"), game_kills), "morts3": part(v("deaths_end"), game_kills),
        "dpm": damage / minutes, "degats_or": damage / v("goldEarned_end").clip(lower=1), "xp15": v("xpDiff_15"),
        "duels": 10 * (v("soloKills_end") - v("soloDeaths_end")) / minutes,
        "part_bat": part(v("damageDealtToBuildings_end"), total(v("damageDealtToBuildings_end"))),
        "part_epi": part(v("damageDealtToEpicMonsters_end"), total(v("damageDealtToEpicMonsters_end")))})
    return out[out["pos"].isin(ROLES)].reset_index(drop=True)


def patch_key(patch):
    return tuple(int(x) for x in patch.split("."))


def averages(d, base=None):
    """Moyenne et écart-type par poste × champion. Un champion rare est tiré vers son poste, ou vers sa valeur dans le
    patch principal (base) décalée de l'évolution du poste."""
    by, role = d.groupby(["pos", "champ"]), d.groupby("pos")
    n, mean, var = by[MEASURED].count(), by[MEASURED].mean(), by[MEASURED].var().fillna(0)
    of = lambda t: t.reindex(mean.index.get_level_values("pos")).set_axis(mean.index)
    prior_m, prior_v = of(role[MEASURED].mean()), of(role[MEASURED].var())
    if base is not None:
        weights = n.div(n.groupby("pos").transform("sum"))
        known = base[0].reindex(mean.index)
        shift = ((mean - known) * weights).groupby("pos").sum()
        prior_m = (known + of(shift)).fillna(prior_m)
        prior_v = (base[1] ** 2).reindex(mean.index).fillna(prior_v)
    w = n / (n + PRIOR)
    return w * mean.fillna(0) + (1 - w) * prior_m, np.sqrt(w * var + (1 - w) * prior_v)


def expected(d, table):
    """Moyenne et écart-type du champion de chaque ligne, au poste joué."""
    key = pd.MultiIndex.from_arrays([d["pos"], d["champ"]])
    return tuple(pd.DataFrame(t.reindex(key).to_numpy(), columns=MEASURED, index=d.index) for t in table)


def gaps(d, table):
    """Écarts au champion, en écarts-types. Les soins ne comptent que sur les champions qui en ont."""
    mean, sd = (t.to_numpy() for t in expected(d, table))
    z = pd.DataFrame((d[MEASURED].to_numpy(dtype="float64") - mean) / np.maximum(sd, 1e-6), columns=MEASURED, index=d.index)
    z.loc[~(mean[:, MEASURED.index("soins")] >= HEAL_MIN), "soins"] = np.nan
    return z


def build_references():
    folders = sorted(SOURCE.glob("patch_*"), key=lambda f: patch_key(f.name[6:]))
    if not folders:
        sys.exit(f"Aucun patch dans {SOURCE} : références impossibles à calculer")
    sizes = {f: ds.dataset([str(x) for x in (f / "games").glob("*.parquet")]).count_rows() for f in folders}
    big = [f for f in folders if sizes[f] >= MAIN_PATCH_GAMES]
    main = big[-1] if big else max(sizes, key=sizes.get)
    print(f"Références : patch principal {main.name[6:]} ({sizes[main]} parties)", flush=True)
    d = load(main)
    table = averages(d)
    z = gaps(d, table)
    per_player, quantiles = z.groupby([d["pos"], d["puuid"]]), {}
    mean, count = per_player.mean(), per_player.count()
    for role in ROLES:
        quantiles[role] = {}
        for k in MEASURED:
            x = mean.loc[role, k][count.loc[role, k] >= REF_MIN]
            if len(x) >= 500:
                quantiles[role][k] = [round(float(q), 4) for q in np.quantile(x, np.linspace(0, 1, 201))]
        print(f"  {role:8} {int((count.loc[role, 'or15'] >= REF_MIN).sum())} joueurs de référence", flush=True)
    tables = {main.name[6:]: table}
    for f in folders:
        if f != main:
            tables[f.name[6:]] = averages(load(f), table)
            print(f"  patch {f.name[6:]} : moyennes par champion ({sizes[f]} parties)", flush=True)
    pack = lambda t: {f"{r}|{c}": [round(float(x), 4) for x in row] for (r, c), row in zip(t.index, t.to_numpy())}
    write(REF, {"stats": MEASURED, "quantiles": quantiles,
                "patchs": {p: {"moyenne": pack(m), "ecart": pack(s)} for p, (m, s) in tables.items()}})


def weights():
    """Part de chaque question dans la note v3, par poste : poids des champions (victoire et niveau) ramenés à 100 %,
    moyennés selon leurs parties. Soutien : seulement chez les soigneurs, les seuls à qui il compte."""
    files = sorted((SOURCE / "notes").glob("poids_v3_*.csv"),
                   key=lambda f: patch_key(f.stem.split("_")[-1]))
    if not files:
        return {}
    w = pd.read_csv(files[-1])
    w.loc[~w["soigneur"].astype(bool), "soutien"] = 0
    share = lambda x: (x[QUESTIONS].div(x[QUESTIONS].sum(axis=1), axis=0).mul(x["games"], axis=0).groupby(x["position"]).sum()
                       .div(x.groupby("position")["games"].sum(), axis=0) * 100)
    out, healers = share(w), share(w[w["soigneur"].astype(bool)])
    out["soutien"] = healers["soutien"].reindex(out.index).fillna(0)
    return {r: {q: round(float(v), 1) for q, v in row.items()} for r, row in out.iterrows()}


def write(path, data):
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def unpack(rows):
    index = pd.MultiIndex.from_tuples([(k.split("|")[0], int(k.split("|")[1])) for k in rows], names=["pos", "champ"])
    return pd.DataFrame(list(rows.values()), index=index, columns=MEASURED)


def percentile(x, quantiles):
    """Place de x parmi les joueurs de référence (milieu des ex æquo), de 1 à 99."""
    q = np.asarray(quantiles)
    lo, hi = np.interp(x, q, np.linspace(0, 100, len(q))), 100 - np.interp(-x, -q[::-1], np.linspace(0, 100, len(q)))
    return min(99, max(1, (lo + hi) / 2))


def profile(values, z, mean, sd, notes, role, quantiles):
    """values, z : parties du joueur à ce poste ; mean, sd : attendus de ses champions ; notes : [note v3, avant 15, après 15]."""
    out, ends, mid = {}, {}, {}
    for k in ALL(role):
        src = SAME.get(k, k)
        kept = z[src].notna()
        if src not in quantiles or kept.sum() < SHOW_MIN or (k == "soins" and kept.mean() < .5):
            continue
        p = percentile(z.loc[kept, src].mean(), quantiles[src])
        out[k] = [round(100 - p if k in INVERSE else p), round(float(values.loc[kept, src].mean()), 2)]
        q = np.asarray(quantiles[src])
        at = lambda i: float((mean.loc[kept, src] + q[i] * sd.loc[kept, src]).mean())
        top = 100 if STATS[k][1] == "%" else np.inf
        mid[k] = round(min(top, max(0, at(len(q) // 2))) if STATS[k][1] == "%" else at(len(q) // 2), 2)   # joueur moyen (50)
        if k in AXES[role][1]:     # jauge de style : vraie valeur aux deux bouts (1 % et 99 % des joueurs de référence)
            ends[k] = [round(min(top, max(0, at(i))), 2) for i in (2, len(q) - 3)]
    avg = [None if notes[c].isna().all() else round(float(notes[c].mean()), 1) for c in notes]
    # m : vraie valeur du joueur moyen (percentile 50 des joueurs de référence), sur ses champions
    return {"n": len(values), "notes": avg, "s": out, "b": ends, "m": mid}


def publish():
    if not REF.exists():
        if not SOURCE.exists():
            print("Profils non recalculés : références absentes (python profil_site.py --references)")
            return
        build_references()
    ref = json.loads(REF.read_text(encoding="utf-8"))
    if ref["stats"] != MEASURED:       # stats modifiées depuis le dernier calcul
        build_references()
        ref = json.loads(REF.read_text(encoding="utf-8"))
    tables = {p: (unpack(t["moyenne"]), unpack(t["ecart"])) for p, t in ref["patchs"].items()}
    d = load(NOTE / "parties")
    known = sorted(tables, key=patch_key)
    order = lambda p: patch_key(p)[0] * 100 + patch_key(p)[1]
    used = d["patch"].map({p: min(known, key=lambda k: abs(order(k) - order(p))) for p in d["patch"].unique()})
    z = pd.concat([gaps(part, tables[p]) for p, part in d.groupby(used)]).reindex(d.index)
    exp = [expected(part, tables[p]) for p, part in d.groupby(used)]
    M, S = (pd.concat([e[i] for e in exp]).reindex(d.index) for i in (0, 1))
    index = json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    # où se situent les autres joueurs des mêmes parties : sépare « ce joueur » de « le niveau et les patchs de nos parties »
    # puuid actuel et ceux des anciennes clés API (une clé API chiffre les puuid à sa façon, voir ranked.py)
    ids = lambda c: {u for u in [c.get("puuid"), *c.get("anciens_puuid", [])] if u}
    tracked = set().union(*(ids(json.loads(f.read_text(encoding="utf-8"))) for f in (BASE / "cache").glob("*_4?0.json")))
    others, around = z[~d["puuid"].isin(tracked)].groupby(d["pos"]).mean(), {}
    for role in others.index:
        around[role] = {}
        for k in ALL(role):
            if SAME.get(k, k) in ref["quantiles"][role]:
                x = percentile(others.loc[role, SAME.get(k, k)], ref["quantiles"][role][SAME.get(k, k)])
                around[role][k] = round(100 - x if k in INVERSE else x)
    players = {}
    for label, *_ in stats.tracked():
        games, puuids = {}, set()
        for name, q in stats.RANKED_QUEUES:
            path = Path(stats.cache_path(label, q))
            cache = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"games": {}}
            games[name], puuids = set(cache["games"]), puuids | ids(cache)
        mine = d[d["puuid"].isin(puuids)]
        rated = index["joueurs"].get(label, {})
        notes = pd.DataFrame([[(rated.get(m) or [None] * 9)[i] for i in (5, 2, 3)] for m in mine["match_id"]],
                             index=mine.index, columns=["note", "avant", "apres"], dtype="float64")
        games["tout"] = set().union(*games.values())
        for role, rows in mine.groupby("pos"):
            for name in ("tout", "soloq", "flex"):
                at = rows.index[rows["match_id"].isin(games[name])]
                if len(at) >= SHOW_MIN:
                    players.setdefault(label, {}).setdefault(role, {})[name] = profile(
                        d.loc[at], z.loc[at], M.loc[at], S.loc[at], notes.loc[at], role, ref["quantiles"][role])
    write(OUT / "profil.json", {"patchs": known, "ref_min": REF_MIN, "stats": STATS, "inverse": INVERSE,
                                "axes": {r: {"perf": a, "style": b, "v3": c} for r, (a, b, c) in AXES.items()},
                                "autres": around, "poids": weights(), "v3_question": V3_QUESTION,
                                "joueurs": players})
    print(f"site/notes/profil.json : profils de {len(players)} joueur(s)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--references", action="store_true", help="recalculer les références avant les profils")
    if ap.parse_args().references:
        build_references()
    publish()
