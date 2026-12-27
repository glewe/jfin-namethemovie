"""Serves the game on http://localhost:8000 and passes the login from .env to it."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).parent
PORT = 8000
# Only these files are served, so .env stays private.
STATIC = {"/theme.css": "text/css; charset=utf-8"}
STATIC.update({f"/assets/fonts/{f.name}": "font/ttf" for f in (ROOT / "assets/fonts").glob("*.ttf")})
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}


def read_env():
    env = {}
    file = ROOT / ".env"
    if file.exists():
        for line in file.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = (part.strip() for part in line.split("=", 1))
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            env[key] = value
    return env


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        # Rejects other host names, so a foreign website cannot read the login.
        if self.headers.get("Host") not in HOSTS:
            return self.send_error(403)
        path = self.path.split("?")[0]
        if path in ("/", "/index.html"):
            self.reply("text/html; charset=utf-8", (ROOT / "index.html").read_bytes())
        elif path in STATIC:
            self.reply(STATIC[path], (ROOT / path[1:]).read_bytes())
        elif path == "/env.json":
            env = read_env()
            login = {
                "url": env.get("JELLYFIN_URL", ""),
                "user": env.get("JELLYFIN_USER", ""),
                "pw": env.get("JELLYFIN_PASSWORD", ""),
            }
            self.reply("application/json", json.dumps(login).encode())
        else:
            self.send_error(404)

    def reply(self, content_type, body):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    print(f"Open http://localhost:{PORT} (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
