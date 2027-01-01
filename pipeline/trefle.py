"""Look up plant facts at Trefle (trefle.io) and keep them in data/trefle.json.

Trefle describes plants in the wild. It has no fertiliser advice, and its light, moisture and nutrient classes
were made for Europe, so those are left out. Its data is CC-BY-4.0: the page shows the credit and links back.
"""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

from .config import Stop, TREFLE_FILE
from .species import everything

API = "https://trefle.io/api/v1"


def get(path, key, **params):
    url = f"{API}/{path}?" + urllib.parse.urlencode(params | {"token": key})
    request = urllib.request.Request(url, headers={"User-Agent": "landscape-pipeline"})
    for wait in (5, 20, None):
        try:
            with urllib.request.urlopen(request, timeout=20) as r:
                return json.load(r).get("data")
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                raise Stop("Trefle did not accept the token. Check TREFLE_TOKEN in .env.") from None
            if e.code == 404:
                return None
            if wait is None or e.code not in (429, 500, 502, 503):
                raise Stop(f"Trefle answered with error {e.code}. Try again later.") from None
        except (OSError, ValueError):  # the message could hold the address, which includes the token
            if wait is None:
                raise Stop("Trefle can't be reached. Check the internet connection and try again.") from None
        time.sleep(wait)


def centimetres(value):
    return value.get("cm") if isinstance(value, dict) else value if isinstance(value, (int, float)) else None


def facts(record):
    """Only the fields worth showing. Trefle leaves many of them empty."""
    spec, growth = record.get("specifications") or {}, record.get("growth") or {}
    flower, foliage = record.get("flower") or {}, record.get("foliage") or {}
    joined = lambda v: ", ".join(v) if isinstance(v, list) else v
    low, high = growth.get("ph_minimum"), growth.get("ph_maximum")
    height = centimetres(spec.get("maximum_height")) or centimetres(spec.get("average_height"))
    out = {
        "Accepted name": record.get("scientific_name"),
        "Family": record.get("family"),
        "Height in the wild": f"{height / 100:g} m" if height else None,
        "Flower colour": joined(flower.get("color")),
        "Leaves": {True: "Evergreen", False: "Drops its leaves"}.get(foliage.get("leaf_retention")),
        "Growth rate": spec.get("growth_rate"),
        "Fixes nitrogen": spec.get("nitrogen_fixation"),
        "Toxicity": spec.get("toxicity"),
        "Soil pH": f"{low:g}–{high:g}" if low is not None and high is not None else None,
    }
    return {k: v for k, v in out.items() if v}


def plain(name):
    """Genus and species only, without a cultivar name or a hybrid sign."""
    return [w for w in str(name or "").replace("×", " ").split() if w[0] not in "'\""][:2]


def look_up(s, key):
    """What Trefle knows about one plant, or None."""
    for name in dict.fromkeys(" ".join(plain(n)) for n in (s.get("also"), s["latin"]) if len(plain(n)) == 2):
        hits = get("species/search", key, q=name) or []
        time.sleep(1.1)  # free accounts may ask 60 times a minute
        hit = next((h for h in hits if " ".join(plain(h.get("scientific_name"))).lower() == name.lower()), None)
        record = get(f"species/{hit['id']}", key) if hit else None
        if hit:
            time.sleep(1.1)
        if record:
            return {"facts": facts(record), "url": "https://trefle.io"}
    return None


def add(s):
    """Look up one new plant and keep the answer."""
    found = look_up(s, os.getenv("TREFLE_TOKEN", "")) if os.getenv("TREFLE_TOKEN") else None
    if found:
        have = json.loads(TREFLE_FILE.read_text(encoding="utf-8")) if TREFLE_FILE.exists() else {}
        TREFLE_FILE.write_text(json.dumps(have | {s["id"]: found}, ensure_ascii=False, indent=1), encoding="utf-8")
    return found


def main():
    key = os.getenv("TREFLE_TOKEN", "")
    if not key:
        raise Stop("No Trefle token found. Add a line TREFLE_TOKEN=your-token to the .env file in this folder.")
    found, missing = {}, []
    plants = everything()
    for s in plants:
        facts_found = look_up(s, key)
        if facts_found:
            found[s["id"]] = facts_found
        else:
            missing.append(s["latin"])
    TREFLE_FILE.write_text(json.dumps(found, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"  trefle: {len(found)} of {len(plants)} species found" + (f". Not found: {', '.join(missing)}" if missing else ""))
