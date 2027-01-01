"""The main site on this computer only: http://localhost:8000

It shows the page the pipeline made, and asks for open findings while it is on screen. The key to the reports database
stays in this program and is never sent to the browser. A new day is collected by itself while this is running.
"""
import json
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import page, phones, real_map, site_map, species, trefle
from .config import FROM_PHONES, MY_MAP, PAGE, ROOT, Stop, yesterday

PORT = 8000
WHICH = ["--my-map" if MY_MAP else "--sample"]
HERE = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
latest = {"at": 0.0, "body": b""}
one_at_a_time = threading.Lock()
building = threading.Lock()  # the daily run and a saved map both write the page
map_changed = threading.Event()


def open_findings():
    """Asked at most every 20 seconds, however many tabs are open."""
    with one_at_a_time:
        if time.monotonic() - latest["at"] > 20 or not latest["body"]:
            latest.update(body=json.dumps(phones.open_now()).encode(), at=time.monotonic())
        return latest["body"]


class Site(BaseHTTPRequestHandler):
    def answer(self, body, kind, code=200, keep=False):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "private, max-age=86400" if keep else "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        # Other websites open in the same browser must not be able to read this one.
        if self.headers.get("Host") not in HERE:
            return self.answer(b"Open http://localhost:8000", "text/plain", 403)
        path = self.path.split("?")[0]
        try:
            if path == "/":
                return self.answer(PAGE.read_bytes(), "text/html; charset=utf-8")
            if path == "/open.json" and FROM_PHONES:
                return self.answer(open_findings(), "application/json")
            if path.startswith("/photo/") and FROM_PHONES:
                kind = {"png": "png", "webp": "webp"}.get(path.rsplit(".", 1)[-1], "jpeg")
                return self.answer(phones.photo(path.removeprefix("/photo/")), f"image/{kind}", keep=True)
            return self.answer(b"Not found", "text/plain", 404)
        except Stop as problem:
            return self.answer(json.dumps({"error": str(problem)}).encode(), "application/json", 502)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        """What can be saved here: a plant that isn't in the list, the planting status of beds, and beds for your own map."""
        same_page = self.headers.get("Host") in HERE and self.headers.get("Origin") in {f"http://{h}" for h in HERE}
        size = int(self.headers.get("Content-Length") or 0)
        limit = {"/plants": 5_000, "/planting": 10_000, "/beds": 5_000_000 if MY_MAP else 0}.get(self.path, 0)
        if not same_page or not 0 < size < limit:
            return self.answer(b"Not allowed", "text/plain", 403)
        if self.path == "/planting":
            return self.mark(self.rfile.read(size))
        if self.path == "/beds":
            return self.save_beds(self.rfile.read(size))
        try:
            plant, note = species.tidy(json.loads(self.rfile.read(size))), ""
        except (ValueError, AttributeError, KeyError):
            plant = None
        if not plant:
            return self.answer(b'{"error": "This plant needs a name."}', "application/json", 400)
        try:
            phones.add_plant(plant) if FROM_PHONES else species.keep([plant])
        except Stop as problem:
            note = str(problem)
        try:
            facts = trefle.add(plant)
        except Stop:
            facts = None  # only a bonus
        self.answer(json.dumps({"facts": facts, "note": note}).encode(), "application/json")

    def mark(self, body):
        try:
            if not FROM_PHONES:
                raise Stop("Not saved: this site has no reports database. Fill in SUPABASE_URL and SUPABASE_KEY in .env.")
            asked = json.loads(body)
            phones.mark_planting(asked["beds"], asked["status"], asked["priority"])
            with one_at_a_time:
                latest["body"] = b""  # so the next question gets the new marks
            self.answer(b"{}", "application/json")
        except (ValueError, KeyError, TypeError, AttributeError):
            self.answer(b'{"error": "These beds could not be marked."}', "application/json", 400)
        except Stop as problem:
            self.answer(json.dumps({"error": f"Not saved. {problem}"}).encode(), "application/json", 502)

    def save_beds(self, body):
        if not building.acquire(timeout=90):
            return self.answer(b'{"error": "Not saved: the daily run is still busy. Try again in a minute."}', "application/json", 503)
        try:
            added = real_map.save(json.loads(body))
            with one_at_a_time:
                latest["body"] = b""
            note = ""
            try:
                site_map.main()
                page.main()
            except Exception as problem:  # the map itself is safe by now
                note = f"The page could not be refreshed ({problem}). Start the site again."
            map_changed.set()
            self.answer(json.dumps({"added": added, "note": note}).encode(), "application/json")
        except (ValueError, KeyError, TypeError, AttributeError):
            self.answer(b'{"error": "Not saved: the shapes could not be read."}', "application/json", 400)
        except Stop as problem:
            self.answer(json.dumps({"error": f"Not saved. {problem}"}).encode(), "application/json", 400)
        except OSError as problem:
            self.answer(json.dumps({"error": f"Not saved: {problem.strerror}."}).encode(), "application/json", 500)
        finally:
            building.release()

    def log_message(self, *args):
        pass


def collect():
    """The daily run, at the start, once for each new day and after the map is changed. Tried again after 15 minutes if it didn't work."""
    done = None
    while True:
        day = yesterday()
        again = map_changed.is_set()
        map_changed.clear()
        if done != day or again:
            with building:
                worked = subprocess.run([sys.executable, str(ROOT / "run.py"), *WHICH], cwd=ROOT).returncode == 0
            if worked:
                done = day
                print(f"  {day} is collected. Reload the page to see the new reports.", flush=True)
        map_changed.wait(900)


def main():
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Site)
    except OSError:
        raise Stop(f"Port {PORT} is in use. The site may already be running in another window.") from None
    if not PAGE.exists() and subprocess.run([sys.executable, str(ROOT / "run.py"), *WHICH], cwd=ROOT).returncode:
        raise Stop("The first run didn't work, so there is no page to show yet.")
    print(f"The site is open at http://localhost:{PORT}, on this computer only. Ctrl+C stops it.", flush=True)
    threading.Thread(target=collect, daemon=True).start()
    webbrowser.open(f"http://localhost:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
