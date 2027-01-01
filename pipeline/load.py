"""Load the lake into raw DuckDB tables.

Each day is deleted and inserted again in one transaction, so a day can be loaded any number of times without
duplicates, and a failed load leaves the old rows in place.
"""
import duckdb

from .config import DB_PATH, RECORDS_DIR, Offline, Stop, days
from .lake import known_days, reading

REFERENCE = ["zones", "beds", "budgets"]


def loaded_days(tables):
    """The days of each table that DuckDB already has, including days without any records."""
    done = {t: set() for t in tables}
    if DB_PATH.exists():
        try:
            with duckdb.connect(str(DB_PATH), read_only=True) as con:
                if con.execute("select 1 from information_schema.tables where table_schema = 'raw' and table_name = 'loaded_days'").fetchone():
                    for table, day in con.execute("select table_name, day from raw.loaded_days").fetchall():
                        done.setdefault(table, set()).add(day)
        except duckdb.IOException:
            raise Offline("The warehouse is in use by another run.") from None
    return done


def load_days(table, start, end, everything=False):
    """Load these days, and any other day the lake has and the warehouse doesn't. A new warehouse fills itself this way."""
    known = known_days(table)
    missing = [d for d in days(start, end) if d not in known]
    if missing:
        raise Stop(f"{table}: {len(missing)} days are not in the lake yet, starting with {missing[0]}")
    wanted = sorted(known if everything else known - loaded_days([table])[table] | set(days(start, end)))
    with reading(table, wanted) as files, duckdb.connect(str(DB_PATH)) as con:
        con.execute("create schema if not exists raw")
        con.execute("begin")
        lake = "select * replace (cast(day as date) as day), now() as loaded_at from read_parquet(?, hive_partitioning = true, union_by_name = true)"
        con.execute(f"create table if not exists raw.{table} as {lake} limit 0", [files])
        have = {c[0] for c in con.execute(f"describe raw.{table}").fetchall()}
        for column, kind, *_ in con.execute(f"describe {lake}", [files]).fetchall():
            if column not in have:  # a column that was added later
                con.execute(f'alter table raw.{table} add column "{column}" {kind}')
        con.execute(f"delete from raw.{table} where day in (select unnest(?))", [wanted])
        con.execute(f"insert into raw.{table} by name {lake}", [files])
        rows = con.execute(f"select count(*) from raw.{table} where day in (select unnest(?))", [wanted]).fetchone()[0]
        con.execute("create table if not exists raw.loaded_days (table_name varchar, day date, primary key (table_name, day))")
        con.execute("insert or ignore into raw.loaded_days select ?, unnest(?)", [table, wanted])
        con.execute("commit")
    print(f"  raw.{table}: {rows} rows from {len(wanted)} days")
    return rows


def load_reference():
    """The map and budgets describe the site as it is now, so they are replaced whole."""
    counts = {}
    with duckdb.connect(str(DB_PATH)) as con:
        con.execute("create schema if not exists raw")
        con.execute("begin")
        for table in REFERENCE:
            path = RECORDS_DIR / f"{table}.csv"
            if not path.exists():
                raise Stop(f"Missing records: {path}")
            con.execute(f"create or replace table raw.{table} as select *, now() as loaded_at "
                        "from read_csv(?, header = true, all_varchar = true)", [str(path)])
            counts[table] = con.execute(f"select count(*) from raw.{table}").fetchone()[0]
            if not counts[table] and table != "budgets":
                raise Stop(f"{table} is empty, nothing was loaded")
        con.execute("commit")
    return counts
