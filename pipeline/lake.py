"""The data lake: raw copies of each day's records, one Parquet file per table and day.

    <site>/findings/day=2026-11-04/data.parquet

Every value is kept as text, exactly as it arrived. Collecting a day again replaces its file, and a day with no
records still gets an empty file, so "nothing happened" can be told apart from "never collected".
"""
import tempfile
from contextlib import contextmanager
from datetime import date
from pathlib import Path

import duckdb

from .config import RECORDS_DIR, Stop, days
from .store import STORE

# Which column says what day a record belongs to.
DAILY = {"findings": "found_at", "reports": "done_at", "waterings": "watered_at", "work": "done_at",
         "attendance": "arrived_at", "planting": "marked_at"}


def name(table, day):
    return f"{table}/day={day}/data.parquet"


def known_days(table):
    """The days of this table that are in the lake."""
    return {date.fromisoformat(n.split("/")[1].removeprefix("day=")) for n in STORE.names(table)}


@contextmanager
def writing(con, table):
    """Collect the files of one table, and send them to the lake only when all of them are ready."""
    with tempfile.TemporaryDirectory() as folder:
        files = {}

        def write(day, query):
            path = Path(folder) / f"{day}.parquet"
            con.execute(f"copy ({query}) to '{str(path).replace(chr(39), chr(39) * 2)}' (format parquet)")
            files[name(table, day)] = path
        yield write
        STORE.put(files)


@contextmanager
def reading(table, wanted):
    """The files of these days, as paths DuckDB can read."""
    with tempfile.TemporaryDirectory() as folder:
        yield STORE.get([name(table, d) for d in sorted(wanted)], Path(folder))


def collect(table, start, end):
    """Copy the records of these days from the source into the lake. Returns the number of rows."""
    source = RECORDS_DIR / f"{table}.csv"
    if not source.exists():
        raise Stop(f"Missing records: {source}")
    rows = 0
    with duckdb.connect() as con, writing(con, table) as write:
        con.execute("create table source as select * from read_csv(?, header = true, all_varchar = true)", [str(source)])
        for day in days(start, end):
            where = f"from source where cast({DAILY[table]} as date) = date '{day}'"
            write(day, f"select * {where}")
            rows += con.execute(f"select count(*) {where}").fetchone()[0]
    print(f"  lake/{table}: {rows} rows, {start} to {end}")
    return rows
