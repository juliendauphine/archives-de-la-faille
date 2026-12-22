#!/usr/bin/env python3
"""Note Vanilla : note toutes les parties SoloQ / Flex de cache/ et écrit les données du site dans site/notes/.

  python notes_site.py                        # récupère et note les parties qui manquent, puis écrit site/notes/
  python notes_site.py --sans-telecharger     # régénère site/notes/ avec ce qui est déjà sur le PC
  python notes_site.py EUW1_8078245729        # se limite à ces parties-là (essai)

Premier lancement : environ 2 h 30 (2 requêtes par partie, 100 requêtes / 2 min). On peut l'interrompre (Ctrl+C) : ce qui
est fait est gardé et publié, relancer la commande reprend la suite. Ensuite, seules les nouvelles parties sont traitées.
Le calcul est dans note/ (voir note/README.md), qui n'est pas suivi par git : seul site/notes/ part sur Render.

site/notes/index.json : pour les moyennes et les listes de la page joueur
  {"modele": "16.23",
   "joueurs": {"Nom#TAG": {"EUW1_…": [note, note relative, avant 15 min, après 15 min, place,
                                       note v3, note v3 relative, place v3, {question: 0-100}, "MVP" | "ACE" | null]}},
   "non_notees": {"EUW1_…": "raison"}}
Notes affichées (note, avant / après 15 min, note v3) : 100 x (percentile / 100) ^ 0,72 de note/notes.json, voir shown() ;
61 = attendu. Notes relatives recalculées sur ces notes affichées. {question: 0-100} reste en percentile (50 = attendu).
site/notes/parties/<ID>.json : les 10 joueurs d'une partie, chargés quand on l'ouvre sur le site
site/notes/equipe.json : {"EUW1_…": même contenu que parties/<ID>.json} pour les parties du dossier games/ (onglet
  Historique du site) qui ont pu être notées ; pas les Clash, dont la timeline n'a pas les dégâts
site/notes/profil.json : radar et jauges de style de la page joueur (voir profil_site.py)
Place : 1 à 10 selon la note (place v3 : selon note_v3) ; à note égale, même place.
MVP : meilleure note v3 de l'équipe gagnante ; ACE : meilleure note v3 de l'équipe perdante (comme dpm.lol).
Note v3 : nouvelle note à l'essai, publiée à côté de la Note Vanilla pour comparer (voir note/README.md).
Clé API : celle de download.py (key.txt).
"""
import argparse
import json
import os
import signal
import sys
import time
from pathlib import Path

import requests

import download as dl
import stats

BASE = Path(__file__).resolve().parent
OUT = BASE / "site" / "notes"
REGION = "europe"
RETRIES = (5, 15, 60, 180)             # secondes d'attente entre deux essais quand le réseau ou l'API ne répond pas
NOT_FOUND = "introuvable chez Riot"    # seul refus réessayé à chaque lancement
SAVE_EVERY = 10

sys.path.insert(0, str(BASE / "note"))
try:
    import generer_notes as g
    import profil_site
except ModuleNotFoundError as e:
    sys.exit(f"Calcul des notes impossible : {e.name} est absent (dossier note/, ou : pip install pandas pyarrow)")


def api(path):
    """dl.api, avec de nouveaux essais si le réseau ou l'API ne répond pas."""
    for wait in (*RETRIES, None):
        try:
            return dl.api(REGION, path)
        except requests.RequestException as e:
            if wait is None:
                raise
            print(f"  pas de réponse ({type(e).__name__}), nouvel essai dans {wait} s", flush=True)
            time.sleep(wait)


def save(lib):
    """Un Ctrl+C pendant l'écriture laisserait des parties en double : il est ignoré le temps de finir."""
    before = signal.signal(signal.SIGINT, signal.SIG_IGN)
    try:
        lib.save()
    finally:
        signal.signal(signal.SIGINT, before)


def duration(seconds):
    m = max(1, round(seconds / 60))
    return f"{m // 60} h {m % 60:02d}" if m >= 60 else f"{m} min"


def each(ids, per_game, label, lib, work):
    """Applique work à chaque partie, en affichant la progression et le temps restant, avec une sauvegarde régulière."""
    if not ids:
        return
    print(f"\n{label} : {len(ids)} partie(s), environ {duration(len(ids) * per_game)}", flush=True)
    start = time.time()
    for i, mid in enumerate(ids, 1):
        why = work(mid)
        left = (time.time() - start) / i * (len(ids) - i)
        print(f"  {i}/{len(ids)} {mid}" + (f" : {why}" if why else "") +
              (f" · reste {duration(left)}" if i < len(ids) else ""), flush=True)
        if i % SAVE_EVERY == 0:
            save(lib)


def complete_names(lib, mid):
    """Noms des 10 joueurs d'une partie reprise sans eux (une requête, pas de timeline)."""
    match = api(f"/lol/match/v5/matches/{mid}")
    if not match:
        return NOT_FOUND
    info = match["info"]
    lib.infos[mid] = {"queue": info.get("queueId"), "date": info.get("gameCreation"), "refus": None,
                      **lib.infos.get(mid, {}),
                      "noms": {p["puuid"]: f"{p.get('riotIdGameName', '?')}#{p.get('riotIdTagline', '')}"
                               for p in info["participants"]}}


def fetch(lib, mid, date):
    """Télécharge une partie et l'ajoute aux parties connues. Renvoie la raison si elle ne peut pas être notée."""
    match = api(f"/lol/match/v5/matches/{mid}")
    timeline = api(f"/lol/match/v5/matches/{mid}/timeline") if match else None
    try:
        why = lib.add(match, timeline) if timeline else NOT_FOUND
    except (KeyError, IndexError, TypeError, ValueError) as e:
        why = f"données incomplètes ({type(e).__name__})"
    if why:
        lib.infos[mid] = {"date": date, "noms": {}, **lib.infos.get(mid, {}), "refus": why}
        return f"non notée, {why}"


def download(lib, games, only):
    """Complète les noms manquants puis récupère les parties absentes, des plus récentes aux plus anciennes."""
    wanted = [m for m in sorted(games, key=lambda m: -games[m]) if not only or m in only]
    refused = {m: i.get("refus") for m, i in lib.infos.items()}
    nameless = [m for m in wanted if m in lib.known and not refused.get(m) and not lib.infos.get(m, {}).get("noms")]
    missing = [m for m in wanted if m not in lib.known or refused.get(m) == NOT_FOUND]
    print(f"{len(wanted)} partie(s) SoloQ / Flex concernée(s), {len(missing)} à récupérer")
    if not nameless and not missing:
        return
    dl.KEY = dl.get_key()
    each(nameless, 1.6, "Noms manquants", lib, lambda m: complete_names(lib, m))
    each(missing, 3.2, "Parties à récupérer", lib, lambda m: fetch(lib, m, games[m]))


def write(path, data):
    """N'écrit que si le contenu change, pour ne pas toucher les parties déjà publiées."""
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)
    return True


SHOWN = ("note", "note_15", "note_apres_15", "note_v3")   # passées par shown() ; axes_v3 reste en percentile (radar)
# Exposant de la courbe d'affichage (1 = percentile brut). Point de référence choisi par l'équipe : Dreamin91 à 40 de
# moyenne en ADC (79 parties notées au 2026-12-21). Fixé une fois pour toutes, pour que l'échelle ne bouge pas à chaque partie.
CURVE = 0.72


def shown(v):
    """Note affichée : 100 x (percentile / 100) ^ 0,72 (50 = devant 38 % des parties comparables, 61 = attendu,
    90 = devant 86 %).

    Même ordre que le percentile, donc mêmes places et mêmes MVP, mais une partie un peu sous l'attendu n'est plus écrasée.
    Sur les parties des joueurs suivis : médiane 50 (dpm.lol : 59), 38 % sous 40 (dpm.lol : 27 %) ; en percentile brut,
    52 % des parties étaient sous 40."""
    return None if v is None else round(100 * (max(v, 0) / 100) ** CURVE, 1)


def relative(ten, p, k):
    """Note affichée k du joueur p moins la moyenne de celles de ses 4 alliés (None s'il en manque une)."""
    mates = [o[k] for o in ten if o["team"] == p["team"] and o is not p]
    return None if p[k] is None or not mates or None in mates else round(p[k] - sum(mates) / len(mates), 1)


def ten_players(rated, tracked):
    """Les 10 joueurs d'une partie pour le site, et {Nom#TAG: valeurs de index.json} pour les joueurs suivis."""
    team, entries, raw = [], {}, rated["joueurs"]
    ten = [{**p, **{k: shown(p.get(k)) for k in SHOWN}} for p in raw]
    for p, r in zip(ten, raw):
        label = tracked.get(p["puuid"])
        # places et MVP sur le percentile : même ordre que la note affichée, sans les égalités dues à l'arrondi
        place = 1 + sum(o["note"] > r["note"] for o in raw)
        v3, axes = r.get("note_v3"), p.get("axes_v3") or {}
        place_v3 = None if v3 is None else 1 + sum((o.get("note_v3") or -1) > v3 for o in raw)
        best = v3 is not None and not any((o.get("note_v3") or -1) > v3 for o in raw if o["team"] == p["team"])
        mvp = ("MVP" if p["win"] else "ACE") if best else None
        rel, rel_v3 = relative(ten, p, "note"), relative(ten, p, "note_v3")
        team.append({"nom": label or p["nom"], **{k: p[k] for k in ("champ", "pos", "team", "win", "k", "d", "a", "note")},
                     "note_relative": rel, "note_15": p["note_15"], "note_apres_15": p["note_apres_15"],
                     "place": place, "note_v3": p["note_v3"], "note_v3_relative": rel_v3,
                     "place_v3": place_v3, "mvp_v3": mvp, "axes_v3": axes,
                     # d'où vient la note (assistant du site) : « sans » = note affichée si la question était à l'attendu
                     "explication": [{**q, "sans": shown(q["sans"])} for q in r.get("explication") or []]})
        if label:
            entries[label] = [p["note"], rel, p["note_15"], p["note_apres_15"], place,
                              p["note_v3"], rel_v3, place_v3, axes, mvp]
    return {"duree_s": rated["duree_s"], "joueurs": team}, entries


def publish(games, folder):
    """site/notes/ à partir de note/notes.json, pour les seules parties de cache/ (et du dossier games/) et sans les puuid."""
    notes, tracked = g.read(g.NOTE / "notes.json"), g.tracked_names()
    players, written, kept = {label: {} for label, *_ in stats.tracked()}, 0, set()
    for mid in sorted(notes["parties"].keys() & games):
        rated, entries = ten_players(notes["parties"][mid], tracked)
        for label, row in entries.items():
            players[label][mid] = row
        written += write(OUT / "parties" / f"{mid}.json", rated)
        kept.add(mid)
    for old in (OUT / "parties").glob("*.json"):
        if old.stem not in kept:       # joueur retiré de players.txt
            old.unlink()
    write(OUT / "equipe.json", {m: ten_players(notes["parties"][m], tracked)[0]
                                for m in sorted(notes["parties"].keys() & folder)})
    write(OUT / "index.json", {"modele": notes["modele"], "joueurs": players,
                               "non_notees": {m: why for m, why in sorted(notes["non_notees"].items()) if m in games}})
    print(f"\nsite/notes/ : {len(kept)} partie(s) publiée(s), dont {written} nouvelle(s) ou modifiée(s)")
    for label, rows in players.items():
        print(f"  {label:24} {len(rows)} partie(s) notée(s)")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ids", nargs="*", help="se limiter à ces parties de cache/, ex. EUW1_8078245729")
    ap.add_argument("--sans-telecharger", action="store_true", help="régénérer site/notes/ avec ce qui est déjà sur le PC")
    args = ap.parse_args()

    games = g.cached_matches("tous", [q for _, q in stats.RANKED_QUEUES], 10 ** 6)
    unknown = [m for m in args.ids if m not in games]
    if unknown:
        sys.exit("Absente(s) de cache/ : " + ", ".join(unknown))
    lib, stopped = g.Library(), None
    lib.store.batch_size = 10 ** 9     # écriture seulement dans save(), hors du traitement d'une partie
    if not args.sans_telecharger:
        try:
            download(lib, games, set(args.ids))
        except KeyboardInterrupt:
            stopped = "interrompu"
        except SystemExit as e:        # clé absente, expirée ou refusée
            stopped = str(e)
        except requests.RequestException as e:
            stopped = f"l'API Riot ne répond plus ({type(e).__name__})"
        finally:
            save(lib)
    g.rate(lib)
    folder = {f.stem for f in (BASE / "games").glob("*.json") if not f.stem.endswith("_timeline")}
    publish(games, folder)
    profil_site.publish()              # radar et jauges de style de la page joueur
    if stopped:
        sys.exit(f"\nArrêt avant la fin : {stopped}\nCe qui est fait est gardé. Pour continuer : python notes_site.py")


if __name__ == "__main__":
    main()
