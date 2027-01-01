"""Paths and settings. Values come from the environment, or from a .env file in the project folder.

MY_MAP=0 (default)  the invented map and records in data/sample -> landscape.html
MY_MAP=1            your own map in data/real, never committed  -> my-landscape.html
"""
import os
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
if (ROOT / ".env").exists():
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
        name, eq, value = line.partition("=")
        if eq and not name.lstrip().startswith("#"):
            os.environ.setdefault(name.strip(), value.strip().strip("\"'"))


class Stop(Exception):
    """A problem to explain to the user in plain words."""


class Offline(Stop):
    """A service on the internet isn't answering. Worth trying again."""


for flag, value in {"--my-map": "1", "--sample": "0"}.items():
    if flag in sys.argv:
        os.environ["MY_MAP"] = value
MY_MAP = os.getenv("MY_MAP", "0") == "1"
SITE = "real" if MY_MAP else "sample"
MAP_DIR = ROOT / "data" / SITE
MAP_FILE = MAP_DIR / "map.geojson"
BASEMAP_FILE = MAP_DIR / "basemap.json"

# The reporting site for phones. Its records are only read for your own map, and never leave this computer.
REPORT_SITE = os.getenv("REPORT_SITE", "").rstrip("/")
SUPABASE_URL, SUPABASE_KEY = os.getenv("SUPABASE_URL", "").rstrip("/"), os.getenv("SUPABASE_KEY", "")
FROM_PHONES = MY_MAP and bool(SUPABASE_URL and SUPABASE_KEY)

# On your own map, made-up records are used until phones are connected or data/real/findings.csv exists.
RECORDS_MADE_UP = not (FROM_PHONES or MY_MAP and (MAP_DIR / "findings.csv").exists())
RECORDS_DIR = MAP_DIR / "from-phones" if FROM_PHONES else MAP_DIR / "made-up" if MY_MAP and RECORDS_MADE_UP else MAP_DIR

LAKE = ROOT / "data" / "lake" / SITE  # raw copies, unless they are kept in the cloud (see store.py)
DB_PATH = ROOT / ("my-landscape.duckdb" if MY_MAP else "landscape.duckdb")
WAREHOUSE = ROOT / "data" / "warehouse" / SITE  # the two large tables, as partitioned Parquet
DBT_DIR = ROOT / "dbt"
DAGSTER_DIR = ROOT / ".dagster" / SITE  # run history
PAGE = ROOT / ("my-landscape.html" if MY_MAP else "landscape.html")
TREFLE_FILE = ROOT / "data" / "trefle.json"

# Rounded on purpose: close enough for weather, not an exact site address.
LATITUDE = float(os.getenv("SITE_LAT", "-6.8"))
LONGITUDE = float(os.getenv("SITE_LON", "107.6"))
TIMEZONE = "Asia/Jakarta"
FIRST_DAY = date.fromisoformat(os.getenv("FIRST_DAY", "2026-11-02"))


def yesterday():
    """The last finished day. Today is collected tomorrow, once its reports are in."""
    return datetime.now(ZoneInfo(TIMEZONE)).date() - timedelta(days=1)


def days(start, end):
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]
