"""Build the phone site from the same map and code as the main site, and put it online behind its login.

The phone site only reports: findings, work done and waterings. It gets the real map, so it is built inside data/real,
which Git ignores, and it is only published after checking that strangers are sent to the login page.
"""
import hashlib
import json
import os
import secrets
import shutil
import subprocess
import urllib.error
import urllib.request
from datetime import datetime
from urllib.parse import urlparse

from . import map_view
from .config import MAP_DIR, MY_MAP, REPORT_SITE, ROOT, Stop
from .page import WEB, map_data

SOURCE, OUT = ROOT / "phone", MAP_DIR / "phone-site"
MOTIFS = ("id", "latin", "local", "also", "kind", "cover", "color", "motif", "shape", "crown_ratio", "crown_base")


def door():
    """The Worker that shows this site at <company domain>/landscape. Its key stays in data/real. The site only gets the fingerprint."""
    worker, key_file = MAP_DIR / "landscape-worker.js", MAP_DIR / "landscape-worker.key"
    if not key_file.exists():
        key_file.write_text(secrets.token_hex(32), encoding="utf-8")
        key_file.chmod(0o600)
    key = key_file.read_text(encoding="utf-8").strip()
    text = (SOURCE / "landscape-worker.js").read_text(encoding="utf-8")
    worker.write_text(text.replace("REPORT_HOST", urlparse(REPORT_SITE).hostname or "").replace("DOOR_KEY", key).replace("SITE_ADDRESS", "the company domain"), encoding="utf-8")
    return hashlib.sha256(key.encode()).hexdigest()


def build():
    shutil.rmtree(OUT, ignore_errors=True)
    shutil.copytree(SOURCE / "public", OUT / "website")
    shutil.copytree(SOURCE / "functions", OUT / "functions")
    site, front = OUT / "website", OUT / "functions" / "_middleware.js"
    front.write_text(front.read_text(encoding="utf-8").replace("DOOR_HASH", door()), encoding="utf-8")
    _, _, data = map_data()
    data["species"] = [{k: s[k] for k in MOTIFS if k in s} for s in data["species"]]
    data |= {"plan": map_view.site_plan(), "findings": []}
    (site / "data").mkdir()
    (site / "data" / "site.js").write_text("window.DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    read = lambda path: path.read_text(encoding="utf-8")
    (site / "assets" / "app.css").write_text(read(WEB / "app.css") + read(SOURCE / "phone.css"), encoding="utf-8")
    (site / "assets" / "app.js").write_text(read(WEB / "lang.js") + read(WEB / "map.js") + read(SOURCE / "phone.js"), encoding="utf-8")
    worker = site / "sw.js"  # a new name each time, so phones fetch the new files
    worker.write_text(read(worker).replace("BUILD", f"{datetime.now():%Y%m%d-%H%M%S}"), encoding="utf-8")
    print(f"  built {OUT.relative_to(ROOT)}")


class Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def needs_login():
    """What a stranger gets. Anything but a trip to the login or the sign-in page means the site is open."""
    for path in ("/", "/data/site.js"):
        try:
            urllib.request.build_opener(Stay).open(urllib.request.Request(REPORT_SITE + path, headers={"User-Agent": "Mozilla/5.0"}), timeout=30)
            return False
        except urllib.error.HTTPError as answer:
            to_login = answer.code in (302, 303, 307) and (urlparse(answer.headers.get("Location", "")).hostname or "").endswith(".cloudflareaccess.com")
            if not to_login and answer.code != 401:
                return False
        except OSError:
            raise Stop("The phone site can't be reached, so its login could not be checked.") from None
    return True


def publish():
    host = urlparse(REPORT_SITE).hostname or ""
    if not MY_MAP or not host.endswith(".pages.dev"):
        raise Stop("Set MY_MAP=1 and REPORT_SITE=https://<project>.pages.dev in .env first.")
    if not shutil.which("npx"):
        raise Stop("Node.js is needed to publish. Get it from https://nodejs.org")
    if not needs_login():
        raise Stop("The phone site is open to everyone right now. Turn on Cloudflare Access for the whole site first. Nothing was published.")
    build()
    command = ["npx", "--yes", "wrangler", "pages", "deploy", "website", "--project-name", host.removesuffix(".pages.dev"), "--branch", "main", "--commit-dirty=true"]
    # Wrangler uses your own Cloudflare login. The token in .env is only for storage, so it is kept out, like the other keys.
    keep_out = ("CLOUDFLARE_", "R2_", "SUPABASE_", "TREFLE_")
    env = {k: v for k, v in os.environ.items() if not k.startswith(keep_out)}
    if subprocess.run(command, cwd=OUT, env=env).returncode:
        raise Stop("Cloudflare didn't accept it, so the phone site is unchanged. Its message is above.")
    if not needs_login():
        raise Stop("It is online, but strangers may be able to open it. Turn on Cloudflare Access for the whole site now.")
    print(f"Published at {REPORT_SITE}. Close it on your phone and open it again to get the new version.")
