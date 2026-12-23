"""POST /api/bug : signalement de bug envoyé par un visiteur, transmis à un salon Discord par webhook.

L'adresse du webhook est lue dans la variable d'environnement DISCORD_WEBHOOK_URL (Render, onglet Environment).
Elle n'est jamais écrite dans le code, les logs ou les réponses. Sans elle, la route répond 503 et le site marche.
"""
import json
import re
import threading
import time
import urllib.error
import urllib.request

MAX_BODY = 16 * 1024                # taille maximale de la requête (octets) : 1500 caractères accentués ou emojis passent
DESC_MIN, DESC_MAX = 10, 1500
EMAIL_MAX, PAGE_MAX, UA_MAX, SCREEN_MAX = 254, 300, 400, 40
TIMEOUT = 5                         # secondes, délai maximum pour Discord
WINDOW = 10 * 60                    # anti-spam : 5 envois par 10 min et par IP…
PER_IP = 5
GLOBAL = 30                         # … et 30 au total, au cas où une IP serait falsifiée
EMAIL_RE = re.compile(r"^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$")
SCREEN_RE = re.compile(r"^\d{1,5}\s*[x×]\s*\d{1,5}$")

_HITS = {}                          # ip -> [horodatages]  (mémoire du processus : remis à zéro au redémarrage)
_ALL = []
_LOCK = threading.Lock()


def client_ip(environ):
    """Vraie IP du visiteur derrière le proxy de Render (Cloudflare devant) : l'en-tête posé par Cloudflare,
    sinon la première adresse de X-Forwarded-For, sinon l'adresse de la connexion."""
    for key in ("HTTP_CF_CONNECTING_IP", "HTTP_TRUE_CLIENT_IP"):
        v = environ.get(key, "").strip()
        if v:
            return v[:64]
    xff = environ.get("HTTP_X_FORWARDED_FOR", "")
    if xff.split(",")[0].strip():
        return xff.split(",")[0].strip()[:64]
    return environ.get("REMOTE_ADDR", "?")


def _rate_limited(ip, now=None):
    """True si l'IP (ou le site entier) a déjà atteint la limite ; sinon compte cet envoi."""
    now = time.time() if now is None else now
    with _LOCK:
        for k in [k for k, v in _HITS.items() if not v or v[-1] < now - WINDOW]:
            del _HITS[k]
        hits = [t for t in _HITS.get(ip, []) if t > now - WINDOW]
        _ALL[:] = [t for t in _ALL if t > now - WINDOW]
        if len(hits) >= PER_IP or len(_ALL) >= GLOBAL:
            _HITS[ip] = hits
            return True
        hits.append(now)
        _HITS[ip] = hits
        _ALL.append(now)
        return False


def _clean(v, limit):
    """Texte d'une ligne : caractères de contrôle retirés, coupé à limit."""
    if not isinstance(v, str):
        return ""
    return re.sub(r"[\x00-\x1f\x7f]", " ", v).strip()[:limit]


def validate(data):
    """Vérifie le JSON reçu. Renvoie (champs propres, None) ou (None, message d'erreur en français)."""
    if not isinstance(data, dict):
        return None, "Requête invalide."
    desc = data.get("description")
    if not isinstance(desc, str):
        return None, "La description est obligatoire."
    desc = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", desc).replace("\r\n", "\n").strip()
    if len(desc) < DESC_MIN:
        return None, f"La description doit faire au moins {DESC_MIN} caractères."
    if len(desc) > DESC_MAX:
        return None, f"La description ne doit pas dépasser {DESC_MAX} caractères."
    email = data.get("email") or ""
    if not isinstance(email, str):
        return None, "Adresse email invalide."
    email = email.strip()
    if email and (len(email) > EMAIL_MAX or not EMAIL_RE.match(email)):
        return None, "Adresse email invalide."
    # chemin seul : paramètres d'URL et ancre retirés aussi côté serveur
    page = _clean(data.get("page"), 2000).split("?")[0].split("#")[0][:PAGE_MAX]
    if not page.startswith("/"):
        page = "/"
    screen = _clean(data.get("screen"), SCREEN_MAX)
    if screen and not SCREEN_RE.match(screen):
        screen = ""
    return {"description": desc, "email": email, "page": page,
            "user_agent": _clean(data.get("userAgent"), UA_MAX), "screen": screen}, None


def _field(name, value, inline=False):
    return {"name": name, "value": (value or "—")[:1024], "inline": inline}


def discord_payload(r, now=None):
    """Message Discord (embed) en respectant les limites : titre 256, description 4096, champ 1024, total 6000."""
    now = int(time.time() if now is None else now)
    return {
        "username": "Signalement de bug",
        "allowed_mentions": {"parse": []},          # pas de @everyone / @here / mentions
        "embeds": [{
            "title": "🐞 Nouveau signalement de bug",
            "description": r["description"][:4000],
            "color": 0xC8453D,
            "fields": [
                _field("Page", "`" + r["page"].replace("`", "'") + "`"),
                _field("Navigateur", r["user_agent"]),
                _field("Écran", r["screen"], True),
                _field("Contact", r["email"] or "non renseigné", True),
                _field("Date", f"<t:{now}:F>", True),
            ],
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)),
        }],
    }


def send_to_discord(url, payload):
    """Envoie à Discord en TIMEOUT secondes au plus. Renvoie (True, None) ou (False, code d'erreur interne)."""
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json",
        # Discord refuse parfois l'agent par défaut de Python
        "User-Agent": "ArchivesDeLaFaille-BugReport/1.0"})
    out = {}

    def run():
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
                out["status"] = resp.status
        except urllib.error.HTTPError as e:
            out["status"] = e.code
        except Exception as e:                      # réseau, DNS, délai dépassé…
            out["error"] = type(e).__name__

    t = threading.Thread(target=run, daemon=True)
    t.start()
    t.join(TIMEOUT)                                 # délai total, même si Discord répond au compte-gouttes
    if t.is_alive():
        return False, "timeout"
    if "error" in out:
        return False, "timeout" if "imeout" in out["error"] else out["error"]
    if 200 <= out["status"] < 300:
        return True, None
    return False, f"http {out['status']}"


def handle(environ, get_webhook_url):
    """Traite POST /api/bug. Renvoie (statut HTTP, dict JSON, en-têtes en plus)."""
    try:
        length = int(environ.get("CONTENT_LENGTH") or 0)
    except ValueError:
        length = 0
    if length <= 0:
        return "400 Bad Request", {"error": "Requête vide."}, []
    if length > MAX_BODY:
        return "413 Payload Too Large", {"error": "Le signalement est trop long."}, []
    if environ.get("CONTENT_TYPE", "").split(";")[0].strip().lower() != "application/json":
        return "415 Unsupported Media Type", {"error": "Format attendu : JSON."}, []
    try:
        data = json.loads(environ["wsgi.input"].read(length).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return "400 Bad Request", {"error": "Requête invalide."}, []

    url = (get_webhook_url() or "").strip()
    if not url:
        return "503 Service Unavailable", {"error": "Le signalement de bugs n'est pas encore configuré sur ce site. "
                                                    "Réessaie plus tard."}, []

    report, err = validate(data)
    if err:
        return "400 Bad Request", {"error": err}, []

    ip = client_ip(environ)
    if _rate_limited(ip):
        return "429 Too Many Requests", {"error": "Trop de signalements envoyés. Réessaie dans quelques minutes."}, \
               [("Retry-After", str(WINDOW))]

    # champ piège rempli = robot : on fait comme si c'était envoyé, sans rien transmettre
    if isinstance(data, dict) and data.get("website"):
        print("Signalement de bug ignoré (champ piège rempli).", flush=True)
        return "200 OK", {"ok": True}, []

    ok, why = send_to_discord(url, discord_payload(report))
    if ok:
        return "200 OK", {"ok": True}, []
    print("Signalement de bug : échec de l'envoi à Discord :", why, flush=True)   # jamais l'adresse du webhook
    if why == "timeout":
        return "504 Gateway Timeout", {"error": "Discord n'a pas répondu à temps. Ton signalement n'a pas été "
                                                "envoyé, réessaie dans un moment."}, []
    if why == "http 429":
        return "503 Service Unavailable", {"error": "Le service de signalement est saturé. Réessaie dans un moment."}, []
    return "502 Bad Gateway", {"error": "L'envoi du signalement a échoué. Réessaie dans un moment."}, []
