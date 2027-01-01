"""The Reports tab, and the open findings for the map, from the tested tables."""
import json
from html import escape

import duckdb

from . import map_view
from .config import DB_PATH, FIRST_DAY, FROM_PHONES, RECORDS_MADE_UP

# People see zone and plant names. Bed IDs only link records behind the scenes.
NAMES = {"zone_name": "b.zone_name", "plant": "b.plant", "to_zone": "t.zone_name", "to_plant": "t.plant"}

def card(title, subtitle, body):
    return f'<section class="card"><h2>{escape(title)}</h2><p class="soft">{escape(subtitle)}</p>{body}</section>'


def bars(rows, fmt, unit):
    """rows: (label, value). Sorted here so the largest is on top."""
    if not rows:
        return "<p>No records yet.</p>"
    rows = sorted(rows, key=lambda r: -r[1])
    top = max((v for _, v in rows), default=0) or 1
    return '<div class="bars">' + "".join(
        f'<div class="bar" data-tip="{escape(str(k))}: {fmt(v)} {unit}"><span>{escape(str(k))}</span>'
        f'<div class="track"><div class="fill" style="width:{v / top * 100:.1f}%"></div></div><b>{fmt(v)}</b></div>'
        for k, v in rows) + "</div>"


def table(heads, rows, numeric=()):
    cls = lambda i: ' class="n"' if i in numeric else ""
    head = "".join(f"<th{cls(i)}>{escape(h)}</th>" for i, h in enumerate(heads))
    body = "".join("<tr>" + "".join(f"<td{cls(i)}>{c}</td>" for i, c in enumerate(r)) + "</tr>" for r in rows)
    return f'<div class="scroll"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'


def stock_line(rows):
    if not rows:
        return "<p>No nursery records yet.</p>"
    w, h, left, right, top, base = 480, 190, 34, 40, 14, 160
    first, span = rows[0][0], max((rows[-1][0] - rows[0][0]).days, 1)
    peak = max(max(v for _, v in rows), 1)
    pts = [(round(left + (d - first).days / span * (w - left - right), 1),
            round(base - v / peak * (base - top), 1), f"{d:%d %b}: {v} polybags") for d, v in rows]
    path = f"M{pts[0][0]},{pts[0][1]}" + "".join(f"H{x}V{y}" for x, y, _ in pts[1:])
    grid = "".join(f'<line x1="{left}" x2="{w - right}" y1="{base - f * (base - top)}" y2="{base - f * (base - top)}" stroke="var(--line)"/>'
                   f'<text x="{left - 6}" y="{base - f * (base - top) + 4}" text-anchor="end">{round(peak * f)}</text>' for f in (0, .5, 1))
    return (f'<svg id="stock" viewBox="0 0 {w} {h}" role="img" aria-label="Polybag stock over time, now {rows[-1][1]}" '
            f"data-points='{escape(json.dumps(pts))}'>{grid}"
            f'<path d="{path}" fill="none" stroke="var(--mark)" stroke-width="2"/>'
            f'<text x="{pts[-1][0] + 6}" y="{pts[-1][1] + 4}" style="fill:var(--ink);font-weight:600">{rows[-1][1]}</text>'
            f'<text x="{left}" y="{h - 8}">{first:%d %b}</text><text x="{w - right}" y="{h - 8}" text-anchor="end">{rows[-1][0]:%d %b}</text>'
            f'<line id="cross" y1="{top}" y2="{base}" stroke="var(--axis)" style="display:none"/>'
            f'<circle id="dot" r="4" fill="var(--mark)" stroke="var(--card)" stroke-width="2" style="display:none"/></svg>')


PLANTING = {"critical": "Not planted: critical", "necessary": "Not planted: necessary", "note": "Not planted: note", "planted": "Planted", "unmarked": "Not marked yet"}


def planting_card(rows):
    """rows: (zone, kind, m2). One bar per zone, in the same colours as the map."""
    zones = {}
    for zone, kind, area in rows:
        zones.setdefault(zone, {})[kind] = area
    if not any(k != "unmarked" for z in zones.values() for k in z):
        return "<p>No bed is marked yet. Turn on Planting status on the map, and click a bed.</p>"
    share = lambda z: z.get("planted", 0) / sum(z.values())
    line = lambda name, z: (f'<div class="bar"><span>{escape(name)}</span><div class="stack">' + "".join(
        f'<i class="ps-{k}" style="flex:{z[k]:.1f}" data-tip="{escape(name)}, {t[0].lower() + t[1:]}: {z[k]:,.0f} m²"></i>' for k, t in PLANTING.items() if z.get(k))
        + f"</div><b>{share(z):.0%}</b></div>")
    return ('<div class="bars">' + "".join(line(n, z) for n, z in sorted(zones.items(), key=lambda i: share(i[1]))) + '</div><p class="pskey">'
            + "".join(f'<span><i class="ps-{k}"></i>{t}</span>' for k, t in PLANTING.items()) + "</p>")


def build():
    con = duckdb.connect(str(DB_PATH), read_only=True)
    q = lambda sql: con.execute(sql).fetchall()

    first, last = q("select min(found_at)::date, max(found_at)::date from stg_findings")[0]
    first, last = first or FIRST_DAY, last or FIRST_DAY
    columns = ["bed_id", "tree_id", "note", "photo", "add_plant", "zone_name", "plant", "priority", "action", "to_zone", "to_plant", "days_open", "found_at", "lat", "lon"]
    open_findings = [dict(zip(columns, r)) for r in q(f"""select {", ".join(NAMES.get(c, "f." + c) for c in columns)}
        from fct_findings f join dim_beds b on b.bed_id = f.bed_id left join dim_beds t on t.bed_id = f.to_bed_id where is_open order by priority_rank, days_open desc, finding_id""")]
    statuses = dict(q("select bed_id, status from mart_bed_status"))
    critical = sum(f["priority"] == "critical" for f in open_findings)
    done_week = q(f"select count(*) from fct_findings where done_at::date > date '{last}' - 7")[0][0]
    stayed, known_fixes = q("select count(*) filter (stayed_fixed), count(stayed_fixed) from fct_findings")[0]
    speed = q("select priority, count(*), count(*) filter (is_open), avg(days_open) filter (not is_open) from fct_findings group by priority, priority_rank order by priority_rank")
    zones = q("""select zone_name, sum(labour_hours) / any_value(area_m2) * 100, sum(litres) / any_value(area_m2)
                 from mart_zone_month group by 1""")
    plants = "sum(plants_bought + nursery_plants_used)"
    added_zone = q(f"select dim_beds.zone_name, {plants} from fct_findings join dim_beds using (bed_id) where action = 'add' group by 1")
    added_cover = q(f"select cover, {plants} from fct_findings join dim_beds using (bed_id) where action = 'add' group by 1")
    rain = q("""select cover, 100.0 * count(*) filter (rain_covered_need) / count(rain_covered_need),
                       count(*) filter (rain_covered_need), count(rain_covered_need)
                from fct_waterings join dim_beds using (bed_id) group by 1 having count(rain_covered_need) > 0""")
    covered, known = sum(r[2] for r in rain), sum(r[3] for r in rain)
    unknown = q("select count(*) from fct_waterings where rain_covered_need is null")[0][0]
    stock = q("select day, polybags_in_stock::int from mart_nursery_daily order by day")
    team = q("select day, people, hours_on_site, reported_hours from mart_team_daily order by day desc limit 14")
    other_work = q("select work_type, sum(labour_hours) from stg_work group by 1")
    budget = q("""select month, zone_name, labour_cost_idr, purchase_cost_idr, actual_cost_idr, budget_idr
                  from mart_zone_month order by month desc, zone_name""")
    planting = q("""select zone_name, case status when 'not_planted' then priority when 'planted' then 'planted' else 'unmarked' end, sum(area_m2)
                    from mart_planting_status group by 1, 2""")
    marks = {b: {"status": s, "priority": p or ""} for b, s, p in q("select bed_id, status, priority from mart_planting_status where status <> 'not_marked'")}
    weather = {r[0] for r in q("select distinct weather_source from stg_weather")}

    made_up = []
    if RECORDS_MADE_UP:
        made_up.append("field records")
    if "made-up" in weather:
        made_up.append("weather")

    num = lambda v: f"{v:,.0f}"
    one = lambda v: f"{v:,.1f}"
    pct = lambda a, b: f"{a / b:.0%}" if b else "–"
    tile = lambda label, value, sub: f'<div class="card"><p class="soft">{label}</p><p class="big">{value}</p><p class="soft">{sub}</p></div>'

    def gap(actual, limit):
        if limit is None:
            return "–"
        diff = limit - actual
        return f'<span class="over">{num(-diff)} over</span>' if diff < 0 else f"{num(diff)} left"

    html = f"""<div class="tiles">{tile("Critical now", critical, "open findings")}{tile("All open findings", len(open_findings), f"on {sum(v != 'fine' for v in statuses.values())} of {len(statuses)} beds")}
{tile("Done in the last 7 days", done_week, "reported jobs")}{tile("Stayed fixed", pct(stayed, known_fixes), "bed needed nothing else for 14 days")}</div>
<div class="grid">
{card("Planting progress by zone", "Share of the area that is planted. The zone with the most left to do is on top.", planting_card(planting))}
{card("Response by priority", "Average days from finding a problem to reporting it done",
    table(["Priority", "Found", "Still open", "Average days"],
          [[map_view.key(p) + map_view.PRIORITIES[p], n, o, one(d) if d is not None else "–"] for p, n, o, d in speed], (1, 2, 3)))}
{card("Polybags in the nursery", "Made from pruning, less those planted out", stock_line(stock))}
{card("Team by day", "People on site, their hours there, and the hours in reports. The last 14 days with records.",
    table(["Day", "People", "Hours on site", "Hours reported"],
          [[f"{d:%a %d %b}", n or "–", one(h) if h is not None else "–", one(r)] for d, n, h, r in team], (1, 2, 3)) if team else "<p>No records yet.</p>")}
{card("Work without a finding", "Hours, by kind of work", bars([(map_view.WORK[k], h) for k, h in other_work], one, "hours"))}
{card("Labour by zone", "Hours per 100 m², all work and watering", bars([(z, h) for z, h, _ in zones], one, "hours per 100 m²"))}
{card("Water by zone", "Litres per m²", bars([(z, l) for z, _, l in zones], num, "litres per m²"))}
{card("Watering that rain had already covered", f"{pct(covered, known)} of {known} waterings. Share by cover, using the 3 days before each one."
      + (f" {unknown} left out: weather missing." if unknown else ""), bars([(r[0], r[1]) for r in rain], lambda v: f"{v:.0f}%", "of waterings"))}
{card("Plants added by zone", "New and replacement plants", bars(added_zone, num, "plants"))}
{card("Plants added by cover", "New and replacement plants", bars(added_cover, num, "plants"))}
</div>
{card("Cost against budget", "Indonesian rupiah. Labour is hours × one flat wage.",
    table(["Month", "Zone", "Labour", "Plants", "Total", "Budget", "Difference"],
          [[f"{r[0]:%b %Y}", escape(r[1]), *("–" if v is None else num(v) for v in r[2:6]), gap(r[4], r[5])] for r in budget], (2, 3, 4, 5, 6)))}
<p class="soft">{'<a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>' if "open-meteo" in weather else "Weather is made up because the weather service was not reached."}</p>"""
    for f in open_findings:
        f["found_at"] = f"{f['found_at']:%d %b}"
    return {"html": html, "findings": open_findings, "planting": marks, "made_up": made_up, "from_phones": FROM_PHONES, "period": f"Records from {first:%d %b %Y} to {last:%d %b %Y}"}
