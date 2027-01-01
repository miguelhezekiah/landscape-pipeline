"""Daily weather from Open-Meteo, copied into the lake.

The newest days are often empty at the source, so every run asks again for the week before it.
With made-up records, made-up weather fills in when the service can't be reached. Those rows say so, and are
replaced as soon as the service answers. With real records a failed request stops the run if a day has no
weather yet, and Dagster tries again.
"""
import json
import random
import time
import urllib.parse
import urllib.request
from datetime import timedelta

import duckdb

from .config import LATITUDE, LONGITUDE, RECORDS_MADE_UP, TIMEZONE, Offline, days
from .lake import known_days, reading, writing

URL = "https://archive-api.open-meteo.com/v1/archive"
FIELDS = ["precipitation_sum", "temperature_2m_mean", "et0_fao_evapotranspiration"]
LOOK_BACK = timedelta(days=7)


def fetch(start, end, tries=3):
    query = urllib.parse.urlencode({"latitude": LATITUDE, "longitude": LONGITUDE, "start_date": start,
                                    "end_date": end, "daily": ",".join(FIELDS), "timezone": TIMEZONE})
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(f"{URL}?{query}", timeout=20) as r:
                daily = json.load(r)["daily"]
            return {d: (*vals, "open-meteo") for d, *vals in zip(daily["time"], *(daily[f] for f in FIELDS))}
        except (OSError, KeyError, ValueError) as e:
            print(f"  weather attempt {attempt} of {tries} failed: {e}")
            if attempt < tries:
                time.sleep(attempt)
    return None


def made_up(day):
    rng = random.Random(day.isoformat())
    return (round(rng.expovariate(1 / 9), 1) if rng.random() < 0.6 else 0, round(rng.uniform(20, 23.5), 1),
            round(rng.uniform(2.4, 4.4), 2), "made-up")


def window(start, known):
    """Start a week earlier, or at the first day that still has made-up weather."""
    since = [start - LOOK_BACK]
    if known:
        with duckdb.connect() as con, reading("weather", known) as files:
            first = con.execute("select min(cast(weather_date as date)) from read_parquet(?) where source = 'made-up'", [files]).fetchone()[0]
        since += [first] if first else []
    return min(since)


def collect(start, end):
    known, wanted = known_days("weather"), days(start, end)
    start = window(start, known)
    found = fetch(start, end)
    if found is None and not RECORDS_MADE_UP and not known.issuperset(wanted):
        raise Offline("Open-Meteo can't be reached.")
    counts = {}
    with duckdb.connect() as con, writing(con, "weather") as write:
        con.execute("create table w (weather_date varchar, rain_mm varchar, temp_c varchar, et0_mm varchar, source varchar)")
        for day in days(start, end):
            row = found.get(day.isoformat()) if found is not None else made_up(day) if RECORDS_MADE_UP else None
            ready = row is not None and None not in row
            if day in known and (found is None or not ready):
                continue  # keep what an earlier run found
            con.execute("delete from w")
            if ready:
                con.execute("insert into w values (?, ?, ?, ?, ?)", [day.isoformat(), *map(str, row)])
                counts[row[-1]] = counts.get(row[-1], 0) + 1
            write(day, "select * from w")
    print(f"  lake/weather: {', '.join(f'{n} days {s}' for s, n in counts.items()) or 'no new days'}, {start} to {end}")
    return start, sum(counts.values())
