"""Write the one page people use: the map with findings, design tools and shade, plus the reports."""
import json
import random
from html import escape

from . import map_view, reports, species
from .config import MAP_DIR, MY_MAP, PAGE, REPORT_SITE, ROOT, TREFLE_FILE
from .site_map import point_inside, read_beds

WEB = ROOT / "pipeline" / "web"


def example_trees(beds):
    """Made-up trees, only so the shade view has something to show."""
    rng, out = random.Random(11), []
    for bed in sorted(beds, key=lambda b: -b["area_m2"])[:24]:
        for _ in range(2):
            lon, lat = point_inside(bed["polygons"], rng)
            out.append({"lon": lon, "lat": lat, "species": rng.choice(["PM", "AH", "LI", "TS", "FR", "MR", "TP"]),
                        "height": rng.choice([4, 6, 8, 10, 12])})
    return out


def optional(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def map_data():
    """What both sites draw: beds, trees and species, with the same permanent IDs."""
    beds = read_beds()
    origin = map_view.Origin(beds)
    if MY_MAP:  # drawings in the browser are kept in metres from this point, so it has to stay where it was the first time
        fixed = optional(MAP_DIR / "origin.json")
        if fixed:
            origin = map_view.Origin([{"lon": fixed[0], "lat": fixed[1]}])
        else:
            (MAP_DIR / "origin.json").write_text(json.dumps([origin.lon, origin.lat]), encoding="utf-8")
    trees = optional(MAP_DIR / "trees.geojson")
    return beds, trees, {
        "origin": [origin.lon, origin.lat],
        "name": "my-site" if MY_MAP else "sample",
        "species": species.everything(),
        "beds": [{"id": b["bed_id"], "zone": b["zone_name"], "plant": (species.find(b["plant"]) or {"id": b["plant"]})["id"],
                  "area": b["area_m2"], "polys": [[[origin.xy(*p) for p in (ring[:-1] if ring[0] == ring[-1] else ring)] for ring in poly]
                                                  for poly in b["polygons"]]} for b in beds],
        "priorities": map_view.PRIORITIES,
        "work": map_view.WORK,
        "shapes": map_view.SHAPES,
        "trees": trees,
        "buildings": optional(MAP_DIR / "buildings.geojson"),
    }


def main():
    report = reports.build()
    beds, trees, data = map_data()
    data |= {
        "trefle": optional(TREFLE_FILE) or {},
        "findings": report["findings"],
        "planting": report["planting"],
        "live": report["from_phones"],
        "own_map": MY_MAP,
        "report": REPORT_SITE if report["from_phones"] else "",
        "plan": map_view.site_plan(),
        "examples": [] if trees else example_trees(beds),
        "design": optional(MAP_DIR / "design.geojson"),
    }
    note = f"Made-up data: {' and '.join(report['made_up'])}." if report["made_up"] else ""
    page = (WEB / "app.html").read_text(encoding="utf-8")
    for mark, text in {
        "<!--REPORTS-->": report["html"], "<!--NOTE-->": escape(note), "<!--PERIOD-->": escape(report["period"]),
        "/*CSS*/": (WEB / "app.css").read_text(encoding="utf-8"),
        "/*CLIP*/": (WEB / "vendor" / "polygon-clipping.umd.min.js").read_text(encoding="utf-8"),
        "/*JS*/": "".join((WEB / f).read_text(encoding="utf-8") for f in ("lang.js", "map.js", "app.js")),
        "/*DATA*/": json.dumps(data, ensure_ascii=False).replace("<", "\\u003c"),
    }.items():
        page = page.replace(mark, text, 1)
    PAGE.write_text(page, encoding="utf-8")
    print(f"  wrote {PAGE.name}")
