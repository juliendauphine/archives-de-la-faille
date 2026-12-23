"""Faux webhook Discord pour tester /api/bug en local (jamais le vrai).
GET /mode/<ok|fail|slow|ratelimit> change le comportement ; GET /last renvoie le dernier message reçu."""
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STATE = {"mode": "ok", "last": None, "count": 0}


class H(BaseHTTPRequestHandler):
    def _send(self, code, body=b""):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/mode/"):
            STATE["mode"] = self.path[6:]
            return self._send(200, json.dumps(STATE["mode"]).encode())
        if self.path == "/last":
            return self._send(200, json.dumps({"count": STATE["count"], "last": STATE["last"]}, ensure_ascii=False).encode())
        self._send(404)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        mode = STATE["mode"]
        if mode == "slow":
            time.sleep(8)
        if mode == "fail":
            return self._send(500, b'{"message":"panne"}')
        if mode == "ratelimit":
            return self._send(429, b'{"retry_after":5}')
        STATE["count"] += 1
        STATE["last"] = {"ua": self.headers.get("User-Agent"), "payload": json.loads(body)}
        self._send(204)

    def log_message(self, *a):
        pass


ThreadingHTTPServer(("127.0.0.1", 9999), H).serve_forever()
