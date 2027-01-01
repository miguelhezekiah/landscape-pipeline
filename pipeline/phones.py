"""Real field records, reported from phones on the reporting site.

Phones -> Cloudflare (login) -> Supabase -> this file. It only reads, except for new plants and planting marks made on the main site. Reports are turned into the same tables the
invented records use, so everything after this step is the same for both.

The reporting site has records from before it shared this map. Those name beds and trees by old codes, so they are
matched by where they are.
"""
import csv
import json
import math
import re
import shutil
import urllib.error
import urllib.request
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

from . import species
from .config import FIRST_DAY, MAP_DIR, RECORDS_DIR, SUPABASE_KEY, SUPABASE_URL, TIMEZONE, Offline, Stop
from .site_map import contains, read_beds

PRIORITY = {"Tinggi": "critical", "Sedang": "necessary", "Rendah": "note"}
ACTION = {"Perbaiki": "repair", "Bersihkan": "clean", "Tambah": "add", "Pangkas": "prune", "Pindahkan": "move"}
CLOSED = {"Selesai", "Ditutup"}
WORK = {"Siram": "water", "Pangkas": "prune", "Bersihkan": "clean", "Potong rumput": "mow", "Cabut gulma": "weed", "Pupuk": "feed",
        "Tanam": "plant", "Ganti tanaman": "plant", "Perbaikan": "repair"}  # anything else is "other"
NEAR = 30  # metres. A phone's position is matched to the nearest bed within this distance.
COLUMNS = {
    "findings": ["finding_id", "found_at", "bed_id", "tree_id", "priority", "action", "to_bed_id", "lat", "lon", "photo", "note", "add_plant"],
    "reports": ["report_id", "finding_id", "done_at", "people", "minutes", "polybags_made", "nursery_plants_used",
                "plants_bought", "plants_moved", "purchase_cost_idr", "photo"],
    "waterings": ["watering_id", "watered_at", "bed_id", "litres", "people", "minutes"],
    "work": ["work_id", "done_at", "work_type", "zone_id", "bed_id", "people", "minutes", "litres", "polybags_made", "nursery_plants_used",
             "plants_bought", "purchase_cost_idr", "photo"],
    "attendance": ["attendance_id", "arrived_at", "worker_id", "left_at"],
    "planting": ["mark_id", "marked_at", "bed_id", "status", "priority"],
    "budgets": ["month", "zone_id", "budget_idr"],
}


def request(path, body=None):
    headers = {"Content-Type": "application/json", "Prefer": "resolution=ignore-duplicates",
               "apikey": SUPABASE_KEY, "User-Agent": "landscape-pipeline"}
    if SUPABASE_KEY.startswith("eyJ"):  # the older kind of key is also sent as a login
        headers["Authorization"] = f"Bearer {SUPABASE_KEY}"
    try:
        with urllib.request.urlopen(urllib.request.Request(SUPABASE_URL + path, body, headers), timeout=30) as answer:
            return answer.read()
    except urllib.error.HTTPError as problem:
        if problem.code in (401, 403):
            raise Stop("Supabase didn't accept SUPABASE_KEY. Check it in .env.") from None
        if problem.code >= 500:
            raise Offline("The reports database isn't answering.") from None
        raise Stop(f"The reports database refused the question ({problem.code}). Check SUPABASE_URL in .env.") from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise Offline("The reports database can't be reached.") from None


def ask(table, columns, where="", order="id"):
    """All rows of a table, a thousand at a time. Names and emails of staff are never asked for."""
    rows, size = [], 1000
    while True:
        part = json.loads(request(f"/rest/v1/{table}?select={columns}{where}&order={order}&limit={size}&offset={len(rows)}"))
        rows += part
        if len(part) < size:
            return rows


def updated():
    """Whether phone/database.sql has been run. Without it, the older kind of records still works."""
    try:
        request("/rest/v1/spesies_tambahan?select=id&limit=1")
        return True
    except Offline:
        raise
    except Stop as problem:
        if "(404)" in str(problem):
            return False
        raise


def local(moment):
    """Supabase answers in UTC. Records use the time on the clock at the site."""
    return datetime.fromisoformat(moment).astimezone(ZoneInfo(TIMEZONE)).replace(tzinfo=None, microsecond=0)


def number(text):
    try:
        return max(0, float(text))
    except (TypeError, ValueError):
        return 0


def details(row):
    """Counts that have no column of their own: 'people=2;bought=10'. The first version wrote '2 orang.' in the note."""
    found = dict(p.split("=", 1) for p in (row.get("produk") or "").split(";") if "=" in p)
    people = re.match(r"(\d+) orang\.", row.get("catatan") or "")
    return {"people": people.group(1)} | found if people else found


class Places:
    """Turns what a phone reported into a bed on the map, and a tree if it was about one."""

    def __init__(self):
        self.beds = read_beds()
        self.by_id = {b["bed_id"]: b for b in self.beds}
        features = []
        for name in ("trees-removed.geojson", "trees.geojson"):  # reports about a tree that is gone keep their place
            path = MAP_DIR / name
            features += json.loads(path.read_text(encoding="utf-8"))["features"] if path.exists() else []
        self.trees = {f["properties"]["uid"]: f["geometry"]["coordinates"][:2] for f in features if f["properties"].get("uid")}
        self.species = {f["properties"].get("uid"): f["properties"].get("species_la") for f in features}
        self.zone = {f["properties"].get("uid"): (f["properties"].get("zone_name") or "").lower() for f in features}
        self.zones = {b["zone_name"].lower(): b["zone_id"] for b in self.beds}
        self.scale = 111_320 * math.cos(math.radians(self.beds[0]["lat"]))
        self.old = None  # old codes, only asked for when a record uses one

    def metres(self, a, b):
        return math.hypot((a[0] - b[0]) * self.scale, (a[1] - b[1]) * 110_574)

    def to_edge(self, p, a, b):
        dx, dy = (b[0] - a[0]) * self.scale, (b[1] - a[1]) * 110_574
        px, py = (p[0] - a[0]) * self.scale, (p[1] - a[1]) * 110_574
        t = max(0, min(1, (px * dx + py * dy) / (dx * dx + dy * dy))) if dx or dy else 0
        return math.hypot(px - t * dx, py - t * dy)

    def far(self, bed, point):
        """Metres from a point to the edge of a bed."""
        return min(self.to_edge(point, p, q) for poly in bed["polygons"] for p, q in zip(poly[0], poly[0][1:]))

    def bed_at(self, point, limit, zone=None):
        beds = [b for b in self.beds if b["zone_name"].lower() == zone] or self.beds
        inside = [b for b in beds if contains(b["polygons"], *point)]
        if inside:
            return min(inside, key=lambda b: b["area_m2"])["bed_id"]
        distance, bed = min((self.far(b, point), b["bed_id"]) for b in beds)
        return bed if distance <= limit else None

    def tree_at(self, point):
        distance, tree = min(((self.metres(point, p), uid) for uid, p in self.trees.items()), default=(math.inf, None))
        return tree if distance <= 2 else None

    def old_places(self):
        if self.old is None:
            beds = ask("bedeng", "kode_bedeng,geom", "&geom=not.is.null", "kode_bedeng")
            trees = ask("tanaman", "kode_tanaman,lat,lon", "&lat=not.is.null", "kode_tanaman")
            middle = lambda ring: [sum(p[i] for p in ring[:-1]) / (len(ring) - 1) for i in (0, 1)]
            self.old = {b["kode_bedeng"]: ("bed", self.best_bed(b["geom"]["coordinates"], middle)) for b in beds}
            self.old |= {t["kode_tanaman"]: ("tree", (t["lon"], t["lat"])) for t in trees}
        return self.old

    def best_bed(self, polygons, middle):
        """The bed with the closest outline middle, if it is really the same bed."""
        at = middle(polygons[0][0])
        distance, bed = min((self.metres(at, middle([list(p) for p in b["polygons"][0][0]])), b["bed_id"]) for b in self.beds)
        return bed if distance < 5 else self.bed_at(at, 5)

    def bed_of(self, code):
        """The bed a code stands for, or nothing if it isn't a bed."""
        if code in self.by_id:
            return code
        kind, place = self.old_places().get(code, (None, None))
        return place if kind == "bed" and place else ""

    def find(self, row):
        """(bed_id, tree_id, lon, lat), or None if the record doesn't say where it was."""
        phone = (row["lon"], row["lat"]) if row.get("lat") is not None and row.get("lon") is not None else None
        code = row.get("kode_tanaman") or row.get("kode_bedeng")
        bed = tree = point = None
        if code in self.by_id:
            bed = code
        elif code in self.trees:
            tree, point = code, self.trees[code]
        elif code and code in self.old_places():
            kind, place = self.old_places()[code]
            if kind == "bed":
                bed = place
            else:
                point, tree = place, self.tree_at(place)
        if point:
            bed = self.bed_at(point, 1000, self.zone.get(tree))  # a tree in paving is counted with the nearest bed of its zone
        elif not bed and phone:
            bed = self.bed_at(phone, NEAR)
        if not bed:
            return None
        if not point:
            shape = self.by_id[bed]
            near = phone and (contains(shape["polygons"], *phone) or self.far(shape, phone) <= 10)  # standing beside the bed
            point = phone if near else (shape["lon"], shape["lat"])
        return bed, tree, point[0], point[1]


def photos_of(row, photos):
    return ",".join(photos[i.strip()] for i in (row.get("foto_ids") or "").split(",") if i.strip() in photos)


def corrected(rows):
    """Each piece of work once, as it reads after corrections. The last one received wins."""
    last = {}
    for row in sorted(rows, key=lambda r: r["diterima"]):
        first = row["koreksi_dari"] or row["id"]
        last[first] = row | {"id": first}
    return last


def read():
    """Findings, reports, waterings, other work and attendance as the pipeline knows them, and how many records had no place."""
    new = updated()
    seen = ask("masalah", "id,waktu,masalah_id,kode_tanaman,kode_bedeng,jenis_masalah,prioritas,status,foto_ids,lat,lon,catatan"
               + (",spesies" if new else ""), order="waktu,id")
    work = corrected(ask("aktivitas", "id,waktu,diterima,jenis_aktivitas,kode_tanaman,kode_bedeng,zona,jumlah,satuan,produk,durasi_menit,"
                         "foto_ids,lat,lon,catatan,koreksi_dari"))
    photos = {p["id"]: p["path"] for p in ask("foto", "id,path", "&path=not.is.null")}
    if new:
        species.keep([p for p in (species.tidy(r["data"] | {"id": r["id"]}) for r in ask("spesies_tambahan", "id,data")) if p])
    places, history, lost = Places(), {}, 0
    for row in seen:
        history.setdefault(row["masalah_id"], []).append(row)

    findings, reports, waterings, other = [], [], [], []
    for finding_id, rows in history.items():
        changes = [r for r in rows if r["id"].startswith("ME-")]  # an edit on a phone replaces what the finding says
        events = [r for r in rows if not r["id"].startswith("ME-")]
        if not events:
            continue
        start = next((r for r in events if r["id"] == finding_id), events[0])
        end = ([r for r in events if r is not start] or [start])[-1]  # phone clocks can be slightly off
        says = changes[-1] if changes else start
        found_at = local(start["waktu"])
        if found_at.date() < FIRST_DAY:
            continue
        place = places.find(says)
        if not place:
            lost += 1
            continue
        bed, tree, lon, lat = place
        action = ACTION.get(says["jenis_masalah"], "repair")
        note, target = says["catatan"] or "", re.search(r"\s*\[([^\]]+)\]", says["catatan"] or "")
        to_bed = places.bed_of(target.group(1)) if action == "move" and target else ""
        note = re.sub(r"\s*(Pindah ke:[^\[]*)?\[[^\]]*\]\.?", "", note).strip()
        if says["jenis_masalah"] not in ACTION and says["jenis_masalah"]:
            note = " ".join([says["jenis_masalah"] + ".", note]).strip()
        priority = next((PRIORITY[r["prioritas"]] for r in reversed(rows) if r["prioritas"] in PRIORITY), "necessary")
        findings.append(dict(finding_id=finding_id, found_at=found_at, bed_id=bed, tree_id=tree or "", priority=priority, action=action,
                             to_bed_id=to_bed, lat=round(lat, 7), lon=round(lon, 7), photo=photos_of(says, photos), note=note,
                             add_plant=(says.get("spesies") or "") if action == "add" else ""))
        if end["status"] not in CLOSED:
            continue
        job = work.pop("SL-" + finding_id, {})
        more, bags = details(job), int(number(job.get("jumlah")))
        reports.append(dict(report_id=end["id"], finding_id=finding_id, done_at=max(local(end["waktu"]), found_at),
                            people=max(1, int(number(more.get("people")))), minutes=number(job.get("durasi_menit")),
                            polybags_made=bags if action == "prune" else 0, nursery_plants_used=bags if action == "add" else 0,
                            plants_bought=int(number(more.get("bought"))), plants_moved=bags if action == "move" else 0,
                            purchase_cost_idr=number(more.get("cost")), photo=photos_of(job or end, photos)))
    for work_id, row in work.items():
        if work_id.startswith("SL-") or local(row["waktu"]).date() < FIRST_DAY:
            continue
        place = places.find(row)
        zone = places.by_id[place[0]]["zone_id"] if place else places.zones.get((row["zona"] or "").lower())
        if not zone:
            lost += 1
            continue
        kind, more, amount = WORK.get(row["jenis_aktivitas"], "other"), details(row), number(row["jumlah"])
        litres = amount if kind == "water" and (row["satuan"] or "liter").lower().startswith("l") else 0
        same = dict(people=max(1, int(number(more.get("people")))), minutes=number(row["durasi_menit"]))
        if kind == "water" and place:
            waterings.append(same | dict(watering_id=work_id, watered_at=local(row["waktu"]), bed_id=place[0], litres=litres))
        else:
            other.append(same | dict(work_id=work_id, done_at=local(row["waktu"]), work_type=kind, zone_id=zone, bed_id=place[0] if place else "",
                                     litres=litres, polybags_made=int(amount) if kind == "prune" else 0,
                                     nursery_plants_used=int(amount) if kind == "plant" else 0, plants_bought=int(number(more.get("bought"))),
                                     purchase_cost_idr=number(more.get("cost")), photo=photos_of(row, photos)))
    return {"findings": findings, "reports": reports, "waterings": waterings, "work": other, "attendance": attendance(),
            "planting": planting(places)}, places, lost


def attendance():
    """One row per worker and day: first arrival and last departure. Workers are kept by code, never by name."""
    days = {}
    for row in ask("absensi", "id,waktu,kode_staf,jenis", order="waktu,id"):
        at, kind = local(row["waktu"]), (row["jenis"] or "").lower()
        if at.date() < FIRST_DAY or not row["kode_staf"]:
            continue
        day = days.setdefault((at.date(), row["kode_staf"]), {"arrived_at": None, "left_at": ""})
        if kind == "masuk":
            day["arrived_at"], day["left_at"] = day["arrived_at"] or at, ""
        elif day["arrived_at"]:
            day["left_at"] = at
    return [dict(attendance_id=f"{day}-{worker}", worker_id=worker, **d) for (day, worker), d in days.items() if d["arrived_at"]]


def planting(places):
    """Every planting mark, oldest first. The last one of a bed is its status now."""
    try:
        rows = ask("status_tanam", "id,waktu,diterima,kode_bedeng,status,prioritas", order="waktu,diterima,id")
    except Offline:
        raise
    except Stop as problem:
        if "(404)" in str(problem):  # phone/database.sql of this version hasn't been run yet
            return []
        raise
    marks = []
    for r in rows:
        at = datetime.fromisoformat(r["waktu"]).astimezone(ZoneInfo(TIMEZONE)).replace(tzinfo=None)
        if r["kode_bedeng"] in places.by_id and at.date() >= FIRST_DAY:
            marks.append(dict(mark_id=r["id"], marked_at=at, bed_id=r["kode_bedeng"], status=r["status"],
                              priority=PRIORITY.get(r["prioritas"], "necessary") if r["status"] == "not_planted" else ""))
    return marks


def mark_planting(beds, status, priority):
    """Marks made on the main site, in the same table as those from phones."""
    words = {v: k for k, v in PRIORITY.items()}
    with open(RECORDS_DIR / "beds.csv", encoding="utf-8") as f:  # written by every run, and much quicker than the map
        known = {b["bed_id"] for b in csv.DictReader(f)}
    if not isinstance(beds, list) or not beds or not set(beds) <= known or status not in ("planted", "not_planted", "unset"):
        raise ValueError
    at = datetime.now(ZoneInfo(TIMEZONE)).isoformat()
    rows = [{"id": str(uuid.uuid4()), "waktu": at, "kode_bedeng": b, "status": status,
             "prioritas": words[priority] if status == "not_planted" else None} for b in dict.fromkeys(beds)]
    try:
        request("/rest/v1/status_tanam", json.dumps(rows).encode())
    except Offline:
        raise
    except Stop as problem:
        raise Stop("Run phone/database.sql in Supabase first, so planting marks can be kept.") if "(404)" in str(problem) else problem


def main():
    """Write the records where the rest of the pipeline looks for them."""
    tables, _, lost = read()
    for name, columns in COLUMNS.items():
        if name == "budgets" and (MAP_DIR / "budgets.csv").exists():
            shutil.copy(MAP_DIR / "budgets.csv", RECORDS_DIR / "budgets.csv")
            continue
        with open(RECORDS_DIR / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, columns)
            w.writeheader()
            w.writerows(tables.get(name, []))
    print("  from phones: " + ", ".join(f"{len(rows)} {name}" for name, rows in tables.items())
          + (f". {lost} left out, because they don't say where they were" if lost else ""))


def open_now():
    """What is open at this moment, and who is on site, for the main site while it is on screen."""
    tables, places, _ = read()
    closed, now = {r["finding_id"] for r in tables["reports"]}, datetime.now(ZoneInfo(TIMEZONE)).date()
    name = lambda bed: (places.by_id[bed]["zone_name"], places.by_id[bed]["plant"]) if bed else (None, None)
    rows = []
    for f in tables["findings"]:
        if f["finding_id"] in closed:
            continue
        zone, plant = name(f["bed_id"])
        to_zone, to_plant = name(f["to_bed_id"])
        rows.append({k: f[k] for k in ("bed_id", "tree_id", "priority", "action", "lat", "lon", "photo", "note", "add_plant")} | dict(
            zone_name=zone, plant=places.species.get(f["tree_id"]) or plant, to_zone=to_zone, to_plant=to_plant,
            found_at=f"{f['found_at']:%d %b}", days_open=(now - f["found_at"].date()).days))
    order = list(PRIORITY.values())
    names = {p["kode_staf"]: p["nama"] for p in ask("personel", "kode_staf,nama", order="kode_staf")}  # only shown, never kept
    here = [a for a in tables["attendance"] if a["arrived_at"].date() == now]
    zones = {b["zone_id"]: b["zone_name"] for b in places.beds}
    today = [dict(type=w["work_type"], zone=zones[w["zone_id"]], plant=name(w["bed_id"])[1], minutes=w["minutes"], people=w["people"], at=w["done_at"])
             for w in tables["work"] if w["done_at"].date() == now]
    today += [dict(type="water", zone=name(w["bed_id"])[0], plant=name(w["bed_id"])[1], minutes=w["minutes"], people=w["people"], at=w["watered_at"])
              for w in tables["waterings"] if w["watered_at"].date() == now]
    marks = {m["bed_id"]: {"status": m["status"], "priority": m["priority"]} for m in tables["planting"]}
    return {"planting": {b: m for b, m in marks.items() if m["status"] != "unset"},
            "findings": sorted(rows, key=lambda r: (order.index(r["priority"]), -r["days_open"])),
            "species": [p for p in species.everything() if p["id"].startswith("x")],
            "team": sorted((dict(name=names.get(a["worker_id"], "Unknown"), since=f"{a['arrived_at']:%H.%M}",
                                 left=f"{a['left_at']:%H.%M}" if a["left_at"] else "") for a in here), key=lambda w: (bool(w["left"]), w["name"])),
            "work": [w | {"at": f"{w['at']:%H.%M}"} for w in sorted(today, key=lambda w: w["at"], reverse=True)]}


def add_plant(plant):
    """A plant added on the main site, so phones know it too."""
    species.keep([plant])
    if not updated():
        raise Stop("Saved on this computer. Run phone/database.sql in Supabase, so phones get new plants too.")
    request("/rest/v1/spesies_tambahan", json.dumps({"id": plant["id"], "data": {k: v for k, v in plant.items() if k != "id"}}).encode())


def photo(path):
    if not re.fullmatch(r"[\w-]+/[\w-]+\.(jpg|png|webp)", path):
        raise Stop("No such photo.")
    return request(f"/storage/v1/object/foto/{path}")
