"""Shared map helpers: local coordinates, the site plan image and priority markers."""
import base64
import json
import math

from .config import BASEMAP_FILE, MAP_DIR

WORK = {"water": "Watered", "prune": "Pruned", "clean": "Cleaned", "mow": "Mowed", "weed": "Weeded", "feed": "Fertilised",
        "plant": "Planted", "repair": "Repaired", "other": "Other"}
PRIORITIES = {"critical": "Critical", "necessary": "Necessary", "note": "Note"}
# Shape as well as colour, so the priorities can be told apart without colour.
SHAPES = {"critical": "M0,-9L9,7H-9Z", "necessary": "M0,-9L9,0L0,9L-9,0Z", "note": "M-7,0A7,7 0 1 0 7,0A7,7 0 1 0 -7,0Z"}


class Origin:
    """Turns longitude and latitude into metres from the first bed. North is up, so y grows downwards."""

    def __init__(self, beds):
        self.lon, self.lat = beds[0]["lon"], beds[0]["lat"]
        self.kx = 111_320 * math.cos(math.radians(self.lat))

    def xy(self, lon, lat):
        return round((lon - self.lon) * self.kx, 1), round((self.lat - lat) * 110_574, 1)


def site_plan():
    """The optional plan image, ready to embed, with its bounds."""
    if not BASEMAP_FILE.exists():
        return None
    base = json.loads(BASEMAP_FILE.read_text(encoding="utf-8"))
    kind = "png" if base["image"].lower().endswith("png") else "jpeg"
    data = base64.b64encode((MAP_DIR / base["image"]).read_bytes()).decode()
    return {"href": f"data:image/{kind};base64,{data}", "bounds": base["bounds"], "opacity": base.get("opacity", 1)}


def key(priority):
    return f'<svg class="key" viewBox="-10 -10 20 20" aria-hidden="true"><path class="{priority}-c" d="{SHAPES[priority]}"/></svg>'
