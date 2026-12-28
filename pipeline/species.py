"""The plant dictionary: names, light needs and care notes from data/species.json."""
import json

from .config import ROOT

SPECIES = json.loads((ROOT / "data" / "species.json").read_text(encoding="utf-8"))
_BY_NAME = {n.lower(): s for s in SPECIES for n in (s["id"], s["local"], s["latin"], s.get("also") or s["local"])}


def find(name):
    return _BY_NAME.get(str(name or "").strip().lower())
