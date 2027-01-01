"""Save beds, trees and buildings drawn on the main site into your own map.

Only files in data/real change, never a QGIS file. Each one is copied to data/real/backups first, and if anything goes
wrong, all of them are put back.
"""
import json
import math
import re
from datetime import datetime

from . import identity, species
from .config import MAP_DIR, MAP_FILE, Stop
from .site_map import COLUMNS, read_beds

BACKUPS, TREES, BUILDINGS = MAP_DIR / "backups", MAP_DIR / "trees.geojson", MAP_DIR / "buildings.geojson"
REMOVED = MAP_DIR / "trees-removed.geojson"  # so old reports about them keep their place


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


def features_in(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"type": "FeatureCollection", "features": []}


def change_trees(asked, box):
    """asked: {"put": [{id, at, species, height, crown, zone}], "remove": [ids]}. Columns the site doesn't know stay as they are."""
    layer, removed = features_in(TREES), features_in(REMOVED)
    here = {f["properties"].get("uid"): f for f in layer["features"]}
    for tree in asked.get("put", []):
        uid = str(tree["id"])
        lon, lat = (round(float(v), 7) for v in tree["at"])
        if not (box[0] - .01 <= lon <= box[2] + .01 and box[1] - .01 <= lat <= box[3] + .01):
            raise Stop("One tree is more than a kilometre from the site.")
        height, crown = float(tree["height"]), tree.get("crown")
        if not 0 < height <= 90 or crown is not None and not 0 < float(crown) < 60:
            raise Stop("One tree has an impossible height or crown.")
        feature = here.get(uid)
        if not feature:
            if not re.fullmatch(f"[{identity.ALPHABET}]{{10}}", uid):
                raise Stop("One tree has no proper ID. Reload the page.")
            feature = here[uid] = {"type": "Feature", "properties": {"uid": uid}, "geometry": None}
            layer["features"].append(feature)
        props = feature["properties"]
        feature["geometry"] = {"type": "Point", "coordinates": [lon, lat]}
        kind = next((s for s in species.everything() if s["id"] == tree.get("species") and s["kind"] == "tree"), None)
        if kind and props.get("species_id") != kind["id"]:
            props |= {"species_id": kind["id"], "species_la": kind["latin"], "species_lo": kind["local"]}
        props["height"] = height
        if crown is not None or "crown" in props:
            props["crown"] = crown and float(crown)
        if tree.get("zone"):
            props["zone_name"] = str(tree["zone"])[:60]
    gone = {str(uid) for uid in asked.get("remove", [])} & set(here)
    known = {f["properties"]["uid"] for f in removed["features"]}
    removed["features"] += [here[uid] for uid in sorted(gone - known)]
    layer["features"] = [f for f in layer["features"] if f["properties"].get("uid") not in gone]
    return {TREES: layer} | ({REMOVED: removed} if gone else {})


def all_buildings(asked, box):
    """The whole list replaces the old one: [{id, polys, name, code, note, height, form?}]."""
    out = []
    for b in asked:
        height, text = float(b["height"]), lambda k, n: str(b.get(k) or "")[:n]
        if not 0 < height < 200:
            raise Stop("One building has an impossible height.")
        props = {"layer": "building", "uid": text("id", 20), "name": text("name", 200), "identifier": text("code", 100), "description": text("note", 2000), "height": height}
        if b.get("form"):
            props["form"] = json.dumps(json.loads(text("form", 2000)))
        out.append({"type": "Feature", "properties": props, "geometry": outline(b["polys"], box)})
    return {BUILDINGS: {"type": "FeatureCollection", "features": out}}


def save(asked):
    """asked: {"add": [{id, polys, plant, zone}], "change": [{id, polys?, plant?}], "trees"?, "buildings"?}, in degrees.

    Returns the IDs of new beds."""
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

    files = {MAP_FILE: layer} if asked.get("add") or asked.get("change") else {}
    if asked.get("trees"):
        files |= change_trees(asked["trees"], box)
    if asked.get("buildings") is not None:
        files |= all_buildings(asked["buildings"], box)
    was = {path: path.read_bytes() if path.exists() else None for path in files} | {identity.REGISTRY: ids_before}
    if MAP_FILE in files:
        was[MAP_FILE] = before
    BACKUPS.mkdir(exist_ok=True)
    stamp = f"{datetime.now():%Y%m%d-%H%M%S-%f}"
    for path, old in was.items():
        if path in files and old is not None:
            (BACKUPS / f"{path.stem}-{stamp}.geojson").write_bytes(old)
    try:
        for path, content in files.items():
            fresh = path.with_suffix(".new")
            fresh.write_text(json.dumps(content, ensure_ascii=False), encoding="utf-8")
            fresh.replace(path)
        if MAP_FILE in files and {b["bed_id"] for b in read_beds()} != set(here):
            raise Stop("The new map didn't keep every bed.")
    except BaseException:
        for path, old in was.items():
            if old is not None:
                path.write_bytes(old)
            elif path in files:
                path.unlink(missing_ok=True)
        read_beds()  # also puts beds-with-ids.geojson back
        raise
    return added
