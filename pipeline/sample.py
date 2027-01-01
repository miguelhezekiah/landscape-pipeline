"""Create MADE-UP field records that follow the real working loop:

walk the site -> note what needs work, with a priority -> do it and report -> walk again.

Problems, people, prices, wages and budgets are invented. The seed is fixed, so past days
stay the same each time and new days are added at the end.
"""
import csv
import json
import math
import random
from collections import defaultdict
from datetime import datetime, time, timedelta

from .config import FIRST_DAY, MAP_FILE, RECORDS_DIR, days, yesterday
from .identity import REGISTRY, new_id
from .site_map import point_inside, read_beds

ZONES = {"A": "Car park", "B": "Entrance", "C": "Main lawn", "D": "Promenade", "E": "Garden court"}
DAYS_TO_DO = {"critical": (0, 2), "necessary": (1, 8), "note": (3, 21)}
PLANT_PRICE, HOURLY_WAGE = 9000, 20000


def draw_map():
    """An invented site: five zones with six rounded beds each."""
    rng, features = random.Random(3), []
    ids = random.Random(5)
    REGISTRY.unlink(missing_ok=True)
    for z, (zone_id, name) in enumerate(ZONES.items()):
        for i, plant in enumerate(["Rumput Gajah Mini", "Kacang-kacangan", "Kacang-kacangan", "Ravenia", "Ravenia", "Verbena"]):
            size = {"Rumput Gajah Mini": 13, "Kacang-kacangan": 9, "Ravenia": 6, "Verbena": 4}[plant]
            cx, cy = (z % 3) * 95 + (i % 3) * 29 + (z // 3) * 45, -(z // 3) * 75 - (i // 3) * 30
            a, b, turn = size * rng.uniform(.8, 1.1), size * rng.uniform(.6, .95), rng.uniform(0, 3)
            ring = []
            for k in range(29):
                t = k % 28 / 28 * 2 * math.pi
                x, y = a * math.cos(t) * (1 + .12 * math.sin(3 * t)), b * math.sin(t)
                ring.append([round(107.6 + (cx + x * math.cos(turn) - y * math.sin(turn)) / 110_500, 7),
                             round(-6.8 + (cy + x * math.sin(turn) + y * math.cos(turn)) / 110_580, 7)])
            features.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [ring]},
                             "properties": {"uid": new_id(ids), "zone_id": zone_id, "zone_name": name, "plant": plant}})
    MAP_FILE.write_text(json.dumps({"type": "FeatureCollection", "features": features}), encoding="utf-8")


def write(name, rows):
    with open(RECORDS_DIR / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def team(beds):
    """Work without a finding, and who was on site. A separate dice, so the other records stay the same."""
    rng, work, attendance = random.Random(7), [], []
    zones = sorted({b["zone_id"] for b in beds})
    for i, day in enumerate(days(FIRST_DAY, yesterday())):
        at = lambda hour: datetime.combine(day, time(hour, rng.randrange(60)))
        for n in range(1, 7):
            if rng.random() < (0.85 if day.weekday() < 6 else 0.3):
                attendance.append({"attendance_id": f"{day}-worker-{n}", "arrived_at": at(7), "worker_id": f"worker-{n}", "left_at": at(16)})
        for k, zone in enumerate(zones):
            kind = "clean" if (i + k) % 2 == 0 else "mow" if (i + k) % 7 == 1 else "weed" if (i + k) % 5 == 0 else None
            if kind:
                work.append({"work_id": new_id(rng), "done_at": at(10), "work_type": kind, "zone_id": zone, "bed_id": "", "people": rng.choice([1, 2, 3]),
                             "minutes": rng.choice([30, 45, 60, 90]), "litres": 0, "polybags_made": 0, "nursery_plants_used": 0,
                             "plants_bought": 0, "purchase_cost_idr": 0, "photo": ""})
    return work, attendance


def planting(beds):
    """Most beds are planted over the weeks, the rest wait with an urgency, and a few aren't marked."""
    rng, rows = random.Random(5), []
    span = (yesterday() - FIRST_DAY).days
    for bed in beds:
        if rng.random() < .1:
            continue
        add = lambda after, status, priority: rows.append({"mark_id": new_id(rng), "marked_at": datetime.combine(FIRST_DAY + timedelta(days=after), time(8, rng.randrange(60))),
                                                           "bed_id": bed["bed_id"], "status": status, "priority": priority})
        add(0, "not_planted", rng.choice(["critical", "necessary", "necessary", "note"]))
        if rng.random() < .6:
            add(rng.randint(1, max(1, span)), "planted", "")
    return sorted(rows, key=lambda r: r["marked_at"])


def main():
    rng, beds = random.Random(42), read_beds()
    findings, reports, waterings = [], [], []
    waiting, cost, nursery = [], defaultdict(float), 0

    for i, day in enumerate(days(FIRST_DAY, yesterday())):
        at = lambda hour: datetime.combine(day, time(hour, rng.randint(0, 59))).isoformat(" ")

        # 1 and 2. Walk the site and note only what needs work.
        for bed in rng.choices(beds, weights=[math.sqrt(b["area_m2"]) for b in beds], k=rng.randint(0, 4)):
            priority = rng.choices(["critical", "necessary", "note"], weights=[2, 5, 4])[0]
            action = rng.choice(["repair", "clean", "add", "prune", "prune", "move"])
            others = [b["bed_id"] for b in beds if b["bed_id"] != bed["bed_id"]]
            lon, lat = point_inside(bed["polygons"], rng)
            n = new_id(rng)
            findings.append({"finding_id": n, "found_at": at(7), "bed_id": bed["bed_id"], "tree_id": "", "priority": priority,
                             "action": action, "to_bed_id": rng.choice(others) if action == "move" else "",
                             "lat": round(lat, 7), "lon": round(lon, 7), "photo": f"photos/{n}.jpg", "note": "", "add_plant": ""})
            waiting.append((day + timedelta(days=rng.randint(*DAYS_TO_DO[priority])), findings[-1], bed))

        # 3. Do it and report back.
        for item in [w for w in waiting if w[0] <= day]:
            waiting.remove(item)
            _, finding, bed = item
            made = used = bought = moved = 0
            plants = max(3, min(80, round(bed["area_m2"] * rng.uniform(.03, .10))))
            if finding["action"] == "prune":
                made = rng.choice([0, rng.randint(6, 30)])
                nursery += made
            elif finding["action"] == "add":
                used = min(plants, nursery)
                nursery -= used
                bought = plants - used
            elif finding["action"] == "move":
                moved = plants
            people, minutes = rng.choice([1, 2, 2, 3]), rng.choice([20, 30, 45, 60, 90]) + min(120, int(bed["area_m2"] // 10))
            n = new_id(rng)
            reports.append({"report_id": n, "finding_id": finding["finding_id"], "done_at": at(15), "people": people,
                            "minutes": minutes, "polybags_made": made, "nursery_plants_used": used,
                            "plants_bought": bought, "plants_moved": moved, "purchase_cost_idr": bought * PLANT_PRICE,
                            "photo": f"photos/{n}.jpg"})
            cost[f"{day:%Y-%m}-01", bed["zone_id"]] += people * minutes / 60 * HOURLY_WAGE + bought * PLANT_PRICE

        for k, bed in enumerate(beds):
            if (i + k) % 3 == 0:
                minutes = 5 + int(bed["area_m2"] // 15)
                waterings.append({"watering_id": new_id(rng), "watered_at": at(9), "bed_id": bed["bed_id"],
                                  "litres": round(bed["area_m2"] * rng.uniform(1.5, 4.5)), "people": 1, "minutes": minutes})
                cost[f"{day:%Y-%m}-01", bed["zone_id"]] += minutes / 60 * HOURLY_WAGE

    budgets = [{"month": m, "zone_id": z, "budget_idr": round(c * rng.uniform(.85, 1.35) / 50_000) * 50_000}
               for (m, z), c in sorted(cost.items())]
    work, attendance = team(beds)
    for name, rows in dict(findings=findings, reports=reports, waterings=waterings, budgets=budgets, work=work, attendance=attendance, planting=planting(beds)).items():
        write(name, rows)
        print(f"  {name}: {len(rows)} made-up rows")
