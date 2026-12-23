#!/usr/bin/env python3
"""Note le rang SoloQ / Flex du jour de chaque joueur de players.txt dans site/elo.json (frise des élos, page Joueurs).

Lancé chaque jour par GitHub (.github/workflows/elo.yml), ou à la main :
  python elo.py
Riot ne donne pas l'historique des LP : chaque lancement ajoute un point par joueur (un seul par jour : relancer
le même jour remplace le point du jour). Clé API : voir download.py (key.txt, RIOT_API_KEY ou --key).

site/elo.json : {"updated": "AAAA-MM-JJTHH:MM:SSZ",
                 "players": {"Nom#TAG": {"soloq": [[jour, palier, division, LP, victoires, défaites], ...], "flex": [...]}}}
"""
import argparse, datetime, json, os, urllib.parse

import download as dl
import stats

OUT = os.path.join(stats.BASE, "site", "elo.json")
PLATFORM = "euw1"
QUEUES = {"RANKED_SOLO_5x5": "soloq", "RANKED_FLEX_SR": "flex"}
DIV = {"I": 1, "II": 2, "III": 3, "IV": 4}


def load():
    if os.path.exists(OUT):
        return json.load(open(OUT, encoding="utf-8"))
    return {"updated": None, "players": {}}


def snapshot(label):
    """{"soloq": [palier, division, LP, V, D], "flex": [...]} pour ce joueur (file absente = pas classé)."""
    puuid = dl.puuid_of("europe", label)
    entries = dl.api(PLATFORM, f"/lol/league/v4/entries/by-puuid/{urllib.parse.quote(puuid)}") or []
    out = {}
    for e in entries:
        q = QUEUES.get(e.get("queueType"))
        if q:
            out[q] = [e["tier"], DIV.get(e.get("rank"), 1), e["leaguePoints"], e["wins"], e["losses"]]
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--key")
    a = ap.parse_args()
    dl.KEY = dl.get_key(a.key)
    data = load()
    now = datetime.datetime.now(datetime.timezone.utc)
    # jour en heure de Paris (UTC+1 l'hiver, +2 l'été : l'heure d'été est assez proche pour dater un point par jour)
    day = (now + datetime.timedelta(hours=1)).strftime("%Y-%m-%d")
    for label, _, _ in stats.tracked():
        try:
            snap = snapshot(label)
        except SystemExit as e:  # joueur introuvable : on passe aux suivants
            print(f"{label} : ignoré ({e})")
            continue
        hist = data["players"].setdefault(label, {})
        for q, v in snap.items():
            pts = hist.setdefault(q, [])
            if pts and pts[-1][0] == day:
                pts.pop()
            pts.append([day] + v)
        print(f"{label} : " + (", ".join(f"{q} {v[0]} {v[1]} {v[2]} LP" for q, v in snap.items()) or "pas classé"))
    data["updated"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    tmp = OUT + ".tmp"
    json.dump(data, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, OUT)
    print(f"Élos du {day} enregistrés dans site/elo.json")


if __name__ == "__main__":
    main()
