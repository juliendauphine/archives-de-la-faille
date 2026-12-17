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
   "joueurs": {"Nom#TAG": {"EUW1_…": [note, note relative, avant 15 min, après 15 min, place]}},
   "non_notees": {"EUW1_…": "raison"}}
site/notes/parties/<ID>.json : les 10 joueurs d'une partie, chargés quand on l'ouvre sur le site
Place : 1 à 10 selon la note ; à note égale, même place.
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


def publish(games):
    """site/notes/ à partir de note/notes.json, pour les seules parties de cache/ et sans les puuid."""
    notes, tracked = g.read(g.NOTE / "notes.json"), g.tracked_names()
    players, written, kept = {label: {} for label, *_ in stats.tracked()}, 0, set()
    for mid in sorted(notes["parties"].keys() & games):
        rated = notes["parties"][mid]
        team = []
        for p in rated["joueurs"]:
            label = tracked.get(p["puuid"])
            place = 1 + sum(o["note"] > p["note"] for o in rated["joueurs"])
            team.append({"nom": label or p["nom"], **{k: p[k] for k in ("champ", "pos", "team", "win", "k", "d", "a", "note",
                                                                       "note_relative", "note_15", "note_apres_15")},
                         "place": place})
            if label:
                players[label][mid] = [p["note"], p["note_relative"], p["note_15"], p["note_apres_15"], place]
        written += write(OUT / "parties" / f"{mid}.json", {"duree_s": rated["duree_s"], "joueurs": team})
        kept.add(mid)
    for old in (OUT / "parties").glob("*.json"):
        if old.stem not in kept:       # joueur retiré de players.txt
            old.unlink()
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
    publish(games)
    if stopped:
        sys.exit(f"\nArrêt avant la fin : {stopped}\nCe qui est fait est gardé. Pour continuer : python notes_site.py")


if __name__ == "__main__":
    main()
