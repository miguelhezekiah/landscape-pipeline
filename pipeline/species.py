"""The plant dictionary: names, light needs and care notes from data/species.json."""
import json
import re

from .config import MAP_DIR, ROOT

SPECIES = json.loads((ROOT / "data" / "species.json").read_text(encoding="utf-8"))
EXTRA = MAP_DIR / "species.json"  # plants added on the main site or a phone


def everything():
    """The dictionary, and the plants people added for this site."""
    known = {s["id"] for s in SPECIES}
    extra = json.loads(EXTRA.read_text(encoding="utf-8")) if EXTRA.exists() else []
    return SPECIES + [s for s in extra if s["id"] not in known]


def keep(plants):
    """Add plants to this site's own list. Ones it already has are left as they are."""
    have = json.loads(EXTRA.read_text(encoding="utf-8")) if EXTRA.exists() else []
    new = [p for p in plants if p["id"] not in {h["id"] for h in have}]
    if new:
        EXTRA.write_text(json.dumps(have + new, ensure_ascii=False, indent=1), encoding="utf-8")


def tidy(plant):
    """Only the fields the sites use, checked, because this comes from a form."""
    text = lambda k, n=80: " ".join(str(plant.get(k) or "").split())[:n]
    one = lambda k, options: plant.get(k) if plant.get(k) in options else options[0]
    kind = one("kind", ["plant", "tree"])
    out = {"id": text("id"), "latin": text("latin") or text("local"), "local": text("local") if text("latin") else "", "kind": kind,
           "color": plant["color"] if re.fullmatch("#[0-9a-f]{6}", str(plant.get("color"))) else "#4c8a5b"}
    if not re.fullmatch(r"x[a-z0-9]{8,20}", out["id"]) or not out["latin"]:
        return None
    if kind == "tree":
        return out | {"shape": one("shape", ["round", "cone"]), "crown_ratio": 0.6 if one("shape", ["round", "cone"]) == "round" else 0.35,
                      "crown_base": 0.35, "start_height": 4}
    return out | {"cover": one("cover", ["shrubs", "flowers", "groundcover", "lawn"]),
                  "motif": one("motif", ["star", "blade", "pea", "daisy", "globe", "trumpet", "spike", "finger"])}


def find(name):
    name = str(name or "").strip().lower()
    return next((s for s in everything() if name and name in (str(s.get(k) or "").lower() for k in ("id", "local", "latin", "also"))), None)
