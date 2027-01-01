"""Save beds drawn on the main site into your own map.

Only data/real/map.geojson changes, never a QGIS file. The map as it was is kept in data/real/backups first. If anything
goes wrong, both the map and the list of IDs are put back.
"""
import json
import math
import re
from datetime import datetime

from . import identity, species
from .config import MAP_DIR, MAP_FILE, Stop
from .site_map import COLUMNS, read_beds

BACKUPS = MAP_DIR / "backups"


def outline(polys, box):
    """Checked rings in degrees, closed, as a GeoJSON geometry. They come from a browser, so nothing is assumed."""
    done = []
    for poly in polys:
        rings = []
        for ring in poly:
            points = [[round(float(x), 7), round(float(y), 7)] for x, y in ring]
            if points and points[0] == points[-1]:
                points.pop()
            if len(points) < 3 or not all(map(math.isfinite, sum(points, []))):
                raise Stop("One outline isn't a closed shape.")
            if not all(box[0] - .01 <= x <= box[2] + .01 and box[1] - .01 <= y <= box[3] + .01 for x, y in points):
                raise Stop("One shape is more than a kilometre from the site.")
            rings.append(points + points[:1])
        if not rings:
            raise Stop("One shape has no outline.")
        done.append(rings)
    if not done:
        raise Stop("One shape has no outline.")
    return {"type": "MultiPolygon", "coordinates": done} if len(done) > 1 else {"type": "Polygon", "coordinates": done[0]}


def put(props, field, value, sample):
    """Write to the column this map uses, such as species_lo or jenis_penutup."""
    used = [c for c in COLUMNS[field] if c in sample]
    props[used[0] if used else COLUMNS[field][0]] = value


def put_plant(props, plant_id, sample):
    plant = next((s for s in species.everything() if s["id"] == plant_id), None)
    if not plant:
        raise Stop("A bed has a plant that isn't in the list. Choose its plant again.")
    name = next((n for n in (plant["local"], plant["latin"]) if n and (species.find(n) or {}).get("id") == plant_id), plant_id)
    put(props, "plant", name, sample)
    for column, value in {"species_id": plant_id, "species_la": plant["latin"], "species_lo": name}.items():
        if column in sample:
            props[column] = value


def save(asked):
    """asked: {"add": [{id, polys, plant, zone}], "change": [{id, polys?, plant?}]}, outlines in degrees. Returns the IDs of new beds."""
    before, ids_before = MAP_FILE.read_bytes(), identity.REGISTRY.read_bytes() if identity.REGISTRY.exists() else None
    layer = json.loads(before)
    beds = read_beds()
    here = {b["bed_id"]: f for b, f in zip(beds, layer["features"])}
    sample = layer["features"][0]["properties"]
    points = [p for b in beds for poly in b["polygons"] for p in poly[0]]
    box = min(p[0] for p in points), min(p[1] for p in points), max(p[0] for p in points), max(p[1] for p in points)
    for uid, feature in here.items():
        feature["properties"][identity.COLUMN] = uid  # so a new outline can't cost a bed its ID

    for change in asked.get("change", []):
        feature = here.get(change["id"])
        if not feature:
            raise Stop("A changed bed isn't in the map anymore. Reload the page.")
        if change.get("polys"):
            feature["geometry"] = outline(change["polys"], box)
        if change.get("plant"):
            put_plant(feature["properties"], change["plant"], sample)

    zones = {b["zone_name"]: (b["zone_id"], f) for b, f in zip(beds, layer["features"])}
    as_written = lambda f: next(f["properties"][c] for c in COLUMNS["zone_name"] if f["properties"].get(c) not in (None, ""))
    capitals = all(str(as_written(f)).isupper() for _, f in zones.values())
    numbers = [f["properties"].get("asset_id") for f in layer["features"]]
    number = max((n for n in numbers if isinstance(n, int)), default=0) if "asset_id" in sample else None
    added = []
    for bed in asked.get("add", []):
        uid = str(bed["id"])
        if uid in here:
            continue  # already saved, for example from another tab
        if not re.fullmatch(f"[{identity.ALPHABET}]{{10}}", uid):
            uid = identity.new_id()
        zone = " ".join(str(bed.get("zone") or "").split())[:60].capitalize()
        if not zone:
            raise Stop("A new bed needs a zone.")
        props = {c: None for c in sample}
        if zone in zones:
            zone_id, feature = zones[zone]
            name = as_written(feature)
        else:
            taken = {z for z, _ in zones.values()}
            zone_id = next(z for z in [*"ABCDEFGHIJKLMNOPQRSTUVWXYZ", *(f"Z{i}" for i in range(1, 999))] if z not in taken)
            name = zone.upper() if capitals else zone
        put(props, "zone_id", zone_id, sample)
        put(props, "zone_name", name, sample)
        put_plant(props, str(bed["plant"]), sample)
        props[identity.COLUMN] = uid
        geometry = outline(bed["polys"], box)
        ring = (geometry["coordinates"] if geometry["type"] == "Polygon" else geometry["coordinates"][0])[0]
        if "latitude" in sample and "longitude" in sample:
            props["longitude"], props["latitude"] = (round(sum(p[i] for p in ring[:-1]) / (len(ring) - 1), 7) for i in (0, 1))
        if number is not None:
            number += 1
            props["asset_id"] = number
        feature = {"type": "Feature", "properties": props, "geometry": geometry}
        layer["features"].append(feature)
        here[uid] = feature
        zones.setdefault(zone, (zone_id, feature))
        added.append(uid)

    BACKUPS.mkdir(exist_ok=True)
    (BACKUPS / f"map-{datetime.now():%Y%m%d-%H%M%S-%f}.geojson").write_bytes(before)
    fresh = MAP_FILE.with_suffix(".new")
    fresh.write_text(json.dumps(layer, ensure_ascii=False), encoding="utf-8")
    fresh.replace(MAP_FILE)
    try:
        if {b["bed_id"] for b in read_beds()} != set(here):
            raise Stop("The new map didn't keep every bed.")
    except BaseException:
        MAP_FILE.write_bytes(before)
        if ids_before is not None:
            identity.REGISTRY.write_bytes(ids_before)
        read_beds()  # also puts beds-with-ids.geojson back
        raise
    return added
