"""Permanent random IDs for beds.

A bed gets its ID once and keeps it, even if its zone, plant or QGIS row number changes. IDs are kept in
ids.json next to the map. When a new QGIS export has no ID column, each shape is matched to the bed it
covers. IDs of removed beds stay in the list, so they are never given to another bed.
"""
import json
import secrets

from .config import MAP_DIR

REGISTRY = MAP_DIR / "ids.json"
WITH_IDS = MAP_DIR / "beds-with-ids.geojson"
ALPHABET = "23456789abcdefghjkmnpqrstvwxyz"  # no characters that look alike
COLUMN = "uid"


def new_id(rng=secrets):
    return "".join(rng.choice(ALPHABET) for _ in range(10))


def _box(polys):
    pts = [p for poly in polys for p in poly[0]]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def _overlap(a, b, contains, n=24):
    """Shared area as a share of both beds together, measured on a grid of points."""
    (ax1, ay1, ax2, ay2), (bx1, by1, bx2, by2) = _box(a), _box(b)
    if ax2 < bx1 or bx2 < ax1 or ay2 < by1 or by2 < ay1:
        return 0
    x1, y1, x2, y2 = min(ax1, bx1), min(ay1, by1), max(ax2, bx2), max(ay2, by2)
    both = either = 0
    for i in range(n):
        for j in range(n):
            x, y = x1 + (i + .5) * (x2 - x1) / n, y1 + (j + .5) * (y2 - y1) / n
            in_a, in_b = contains(a, x, y), contains(b, x, y)
            both += in_a and in_b
            either += in_a or in_b
    return both / either if either else 0


def resolve(shapes, contains):
    """shapes: list of (properties, polygons). Returns one permanent ID for each, in the same order."""
    known = json.loads(REGISTRY.read_text(encoding="utf-8")) if REGISTRY.exists() else {}
    as_lists = [json.loads(json.dumps(polys)) for _, polys in shapes]
    ids, taken = [None] * len(shapes), set()

    # Every plausible match, best first. An ID column counts most, but copying or splitting a shape in QGIS
    # copies its ID too, so the shape that overlaps the original best keeps it.
    options = []
    for i, (props, _) in enumerate(shapes):
        stated = str(props.get(COLUMN) or "")
        for uid, polys in known.items():
            score = 2 if polys == as_lists[i] else _overlap(as_lists[i], polys, contains)
            if stated == uid or score >= .5:
                options.append((stated == uid, score, i, uid))
        if stated and stated not in known:
            options.append((True, 0, i, stated))
    for _, _, i, uid in sorted(options, key=lambda o: (-o[0], -o[1], o[2])):
        if ids[i] is None and uid not in taken:
            ids[i] = uid
            taken.add(uid)

    for i in range(len(shapes)):
        if ids[i] is None:
            ids[i] = new_id()
            while ids[i] in known or ids[i] in taken:
                ids[i] = new_id()
            taken.add(ids[i])
    updated = known | dict(zip(ids, as_lists))
    if updated != known:
        REGISTRY.write_text(json.dumps(updated), encoding="utf-8")
    return ids


def duplicates(shapes, contains):
    """Pairs of beds drawn on top of each other, which would count the same ground twice."""
    return [(i, j) for i in range(len(shapes)) for j in range(i) if _overlap(shapes[i], shapes[j], contains) >= .9]


def write_layer(layer, ids):
    """The same map with its IDs, to load back into QGIS."""
    features = [f | {"properties": f["properties"] | {COLUMN: uid}} for f, uid in zip(layer["features"], ids)]
    WITH_IDS.write_text(json.dumps(layer | {"features": features}), encoding="utf-8")
