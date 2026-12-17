#!/usr/bin/env python3
"""Enregistre dans le cache SoloQ / Flex les notes DPM.LOL copiées avec le favori « Notes DPM » (voir dpm_bouton.html).

  python dpm_notes.py               # lit ce que le favori vient de copier (presse-papiers)
  python dpm_notes.py notes.txt     # lit un fichier où l'on a collé ce que le favori a copié

Le favori garde en mémoire tous les joueurs déjà cliqués et copie tout à chaque clic : on peut faire plusieurs joueurs
sur dpm.lol puis lancer ce script une seule fois.

Chaque partie est retrouvée dans cache/<joueur>_<queue>.json grâce au champion, au K/D/A et au jour, puis reçoit :
  dpm_score : la note DPM.LOL sur 100        dpm_place : « MVP », « ACE » ou le rang dans la partie (« 3 »)
Une partie déjà notée n'est jamais modifiée. Les parties absentes du cache (pas encore récupérées par ranked.py) sont
signalées : lance python ranked.py puis relance ce script avec les mêmes notes.
"""
import datetime, json, os, re, subprocess, sys, unicodedata

import stats

QUEUE = ((re.compile(r"solo", re.I), 420), (re.compile(r"flex", re.I), 440))
MONTHS = {"jan": 1, "janv": 1, "fev": 2, "feb": 2, "mar": 3, "mars": 3, "avr": 4, "apr": 4, "mai": 5, "may": 5,
          "juin": 6, "jun": 6, "juil": 7, "jul": 7, "aou": 8, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11,
          "dec": 12}
ALIAS = {"wukong": "monkeyking", "nunuwillump": "nunu", "renataglasc": "renata"}


def plain(s):
    """minuscules sans accents"""
    return unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()


def champ_key(c):
    k = re.sub(r"[^a-z0-9]", "", plain(c))
    return ALIAS.get(k, k)


def player_key(s):
    return re.sub(r"\s+", "", s).lower()


def parse_day(txt, at):
    """« 04 déc. », « 27 nov. 2025 », « Dec 4 », « Aujourd'hui », « Hier »… -> date, ou None si illisible.
    at = moment du clic. Sans année affichée : l'année la plus récente qui ne tombe pas après le clic."""
    if not txt:
        return None
    t = plain(txt)
    if re.search(r"aujourd|today", t):
        return at
    if re.search(r"hier|yesterday", t):
        return at - datetime.timedelta(days=1)
    d = re.search(r"\b(\d{1,2})\b", t)
    m = next((MONTHS[w] for w in re.findall(r"[a-z]+", t) if w in MONTHS), None)
    if not d or not m:
        return None
    y = re.search(r"\b(20\d\d)\b", t)
    try:
        if y:
            return datetime.date(int(y.group(1)), m, int(d.group(1)))
        day = datetime.date(at.year, m, int(d.group(1)))
        return day.replace(year=at.year - 1) if day > at + datetime.timedelta(days=1) else day
    except ValueError:
        return None


def place_of(p):
    p = p.strip().upper()
    return p if p in ("MVP", "ACE") else (re.match(r"\d+", p).group(0) if re.match(r"\d+", p) else p)


def read_input(argv):
    if len(argv) > 1:
        return open(argv[1], encoding="utf-8").read()
    try:
        import tkinter
        root = tkinter.Tk()
        root.withdraw()
        txt = root.clipboard_get()
        root.destroy()
        return txt
    except Exception:
        # repli Windows
        return subprocess.run(["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"],
                              capture_output=True, text=True, encoding="utf-8").stdout or ""


def payloads(txt):
    """Tous les blocs « DPMNOTES {...} » du texte (plusieurs collages à la suite sont acceptés)."""
    dec, out = json.JSONDecoder(), []
    for m in re.finditer(r"DPMNOTES\s*", txt):
        try:
            obj, _ = dec.raw_decode(txt, m.end())
            if isinstance(obj, dict) and obj.get("games"):
                out.append(obj)
        except ValueError:
            pass
    return out


def load(label, q):
    p = stats.cache_path(label, q)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else None


def save(label, q, c):
    p = stats.cache_path(label, q)
    json.dump(c, open(p + ".tmp", "w", encoding="utf-8"), ensure_ascii=False)
    os.replace(p + ".tmp", p)


def find(rows, g, day, used):
    """La partie du cache qui correspond à g (None si aucune ; "?" si plusieurs possibles)."""
    champs = {champ_key(c) for c in g.get("champs", [])}
    C = [r for r in rows if r["game"] not in used and (r["k"], r["d"], r["a"]) == (g["k"], g["d"], g["a"])
         and champ_key(r["champ"]) in champs]
    if day:
        local = lambda r: datetime.date.fromtimestamp(r["date"] / 1000)
        C = [r for r in C if abs((local(r) - day).days) <= 1]
        exact = [r for r in C if local(r) == day]
        if len(C) > 1 and len(exact) == 1:
            C = exact
    return C[0] if len(C) == 1 else ("?" if C else None)


def main():
    txt = read_input(sys.argv)
    P = payloads(txt)
    if not P:
        sys.exit("Aucune note trouvée. Clique sur le favori « Notes DPM » sur la page d'un joueur dpm.lol, "
                 "puis relance ce script (ou donne-lui le fichier où tu as collé le résultat).")
    labels = {player_key(t[0]): t[0] for t in stats.tracked()}
    season = datetime.date.fromtimestamp(stats.season_start_ms() / 1000)
    seen = set()  # parties déjà lues dans ce lancement : la même partie peut avoir été copiée plusieurs fois
    for pl in P:
        label = labels.get(player_key(pl.get("player", "")))
        if not label:
            print(f"{pl.get('player')} : pas dans players.txt, ignoré")
            continue
        at = datetime.date.fromtimestamp(pl.get("at", 0) / 1000) if pl.get("at") else datetime.date.today()
        caches, used = {}, set()
        n = {"ok": 0, "deja": 0, "file": 0, "old": 0, "double": 0, "absent": [], "doute": []}
        for g in pl["games"]:
            key = (label, g.get("queue"), g["k"], g["d"], g["a"], g.get("dur"), tuple(g.get("champs", [])))
            if key in seen:
                n["double"] += 1
                continue
            seen.add(key)
            q = next((q for rx, q in QUEUE if rx.search(g.get("queue", ""))), None)
            if q is None:
                n["file"] += 1  # ARAM, normale… : seules la SoloQ et la Flex nous intéressent
                continue
            if q not in caches:
                caches[q] = load(label, q)
            c = caches[q]
            day = parse_day(g.get("day"), datetime.date.fromtimestamp(g["at"] / 1000) if g.get("at") else at)
            if day and day < season:
                n["old"] += 1  # saison dernière : le cache ne garde que la saison en cours
                continue
            r = find(list(c["games"].values()), g, day, used) if c else None
            what = f"{g.get('day') or '?'} {'/'.join(g.get('champs', []))} {g['k']}/{g['d']}/{g['a']} ({g.get('queue')})"
            if r is None:
                n["absent"].append(what)
            elif r == "?":
                n["doute"].append(what)
            else:
                used.add(r["game"])
                if "dpm_score" in r:
                    n["deja"] += 1
                else:
                    r["dpm_score"], r["dpm_place"] = g["score"], place_of(g.get("place", ""))
                    n["ok"] += 1
        for q, c in caches.items():
            if c:
                save(label, q, c)
        print(f"{label} : {n['ok']} note(s) enregistrée(s), {n['deja']} déjà notée(s)"
              + (f", {n['file']} hors SoloQ/Flex ignorée(s)" if n["file"] else "")
              + (f", {n['old']} de la saison dernière ignorée(s)" if n["old"] else "")
              + (f", {n['double']} en double ignorée(s)" if n["double"] else ""))
        if n["absent"]:
            print(f"  {len(n['absent'])} partie(s) pas encore dans le cache (lance python ranked.py puis relance ce script) :")
            for w in n["absent"]:
                print("   -", w)
        if n["doute"]:
            print(f"  {len(n['doute'])} partie(s) impossibles à départager (même champion, même K/D/A, même jour) :")
            for w in n["doute"]:
                print("   -", w)


if __name__ == "__main__":
    main()
