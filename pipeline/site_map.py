"""Read beds from a QGIS export and write beds.csv and zones.csv.

In QGIS: Export > Save Features As > GeoJSON, CRS EPSG:4326. Column names are matched from the lists below.
"""
import csv
import json
import math
import random

from . import identity
from .config import MAP_FILE, RECORDS_DIR, Stop

COLUMNS = {
    "zone_id": ["zone_id", "kode_zona", "zona"],
    "zone_name": ["zone_name", "nama_zona", "nama"],
    "plant": ["plant", "species_lo", "jenis_penutup", "spesies"],
}


def polygons(geometry):
    kind, coords = geometry["type"], geometry["coordinates"]
    if kind not in ("Polygon", "MultiPolygon"):
        raise Stop(f"The map must contain polygons, but it has a {kind}.")
    polys = [coords] if kind == "Polygon" else coords
    return [[[(p[0], p[1]) for p in ring] for ring in poly] for poly in polys]


def ring_area(ring):
    """Area in m². Flat-earth maths is accurate enough for one site."""
    lat = math.radians(ring[0][1])
    kx = 111_412.84 * math.cos(lat) - 93.5 * math.cos(3 * lat)
    ky = 111_132.92 - 559.82 * math.cos(2 * lat) + 1.175 * math.cos(4 * lat)
    x0, y0 = ring[0]
    pts = [((x - x0) * kx, (y - y0) * ky) for x, y in ring]
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))) / 2


def contains(polys, x, y):
    inside = False
    for poly in polys:
        for ring in poly:
            for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    inside = not inside
    return inside


def point_inside(polys, rng):
    """A random point in the bed, so markers never land outside curved shapes."""
    ring = max((poly[0] for poly in polys), key=ring_area)
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    for _ in range(3000):
        x, y = rng.uniform(min(xs), max(xs)), rng.uniform(min(ys), max(ys))
        if contains(polys, x, y):
            return x, y
    return ring[0]


def read_beds():
    if not MAP_FILE.exists():
        raise Stop(f"No map found. Save your QGIS export as {MAP_FILE}")
    layer = json.loads(MAP_FILE.read_text(encoding="utf-8"))
    beds = []
    for i, feature in enumerate(layer["features"], 1):
        if not feature.get("geometry"):
            raise Stop(f"Shape {i} in the map has no outline.")
        props, bed = feature["properties"], {}
        for field, names in COLUMNS.items():
            value = next((props[n] for n in names if props.get(n) not in (None, "")), None)
            if value is None:
                raise Stop(f"Shape {i} has no {field}. Expected one of these columns: {', '.join(names)}")
            bed[field] = str(value).strip()
        bed["zone_name"] = bed["zone_name"].capitalize()
        polys = polygons(feature["geometry"])
        if not all(-180 <= x <= 180 and -90 <= y <= 90 for poly in polys for ring in poly for x, y in ring):
            raise Stop("The map isn't in degrees. Export it from QGIS again with CRS EPSG:4326.")
        bed["area_m2"] = round(sum(ring_area(p[0]) - sum(map(ring_area, p[1:])) for p in polys), 1)
        bed["polygons"] = polys
        beds.append(bed)
    ids = identity.resolve([(f["properties"], b["polygons"]) for f, b in zip(layer["features"], beds)], contains)
    for bed, uid in zip(beds, ids):
        bed["bed_id"] = uid
        bed["lon"], bed["lat"] = point_inside(bed["polygons"], random.Random(uid))
    identity.write_layer(layer, ids)
    return beds


def main():
    beds = read_beds()
    RECORDS_DIR.mkdir(parents=True, exist_ok=True)
    fields = ["bed_id", "zone_id", "plant", "area_m2", "lat", "lon"]
    with open(RECORDS_DIR / "beds.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(beds)
    with open(RECORDS_DIR / "zones.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["zone_id", "zone_name"])
        w.writerows(sorted({(b["zone_id"], b["zone_name"]) for b in beds}))
    twins = identity.duplicates([b["polygons"] for b in beds], contains)
    if twins:
        extra = sum(beds[i]["area_m2"] for i in {i for i, _ in twins})
        print(f"  check in QGIS: {len({i for i, _ in twins})} beds lie on top of another bed ({extra:,.0f} m² counted twice)")
    print(f"  map: {len(beds)} beds, {sum(b['area_m2'] for b in beds):,.0f} m²")
