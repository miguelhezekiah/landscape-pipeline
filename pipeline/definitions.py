"""The pipeline as Dagster sees it: what gets made, from what, and when.

    source records -> lake/<table> (Parquet per day) -> raw/<table> (DuckDB) -> dbt models and tests -> page
"""
import hashlib
import os
import warnings
from contextlib import contextmanager
from datetime import date

import dagster as dg
from dagster_dbt import DagsterDbtTranslator, DbtCliResource, DbtProject, dbt_assets

from . import lake, load, page, phones, sample, site_map, weather
from .config import DAGSTER_DIR, DB_PATH, DBT_DIR, FIRST_DAY, FROM_PHONES, MAP_FILE, MY_MAP, RECORDS_DIR, RECORDS_MADE_UP, TIMEZONE, WAREHOUSE, Offline, Stop

warnings.filterwarnings("ignore", category=dg.BetaWarning)
os.environ.update(DUCKDB_PATH=str(DB_PATH), DBT_PROFILES_DIR=str(DBT_DIR), WAREHOUSE_DIR=str(WAREHOUSE),
                  RECORDS_MADE_UP=str(int(RECORDS_MADE_UP)))
WAREHOUSE.mkdir(parents=True, exist_ok=True)

DAILY = dg.DailyPartitionsDefinition(start_date=FIRST_DAY.isoformat(), timezone=TIMEZONE)
# Several days are done in one run, because DuckDB lets only one process write at a time.
ONE_RUN = dg.BackfillPolicy.single_run()
BUILT_FROM = DAGSTER_DIR / "built-from.txt"


@contextmanager
def retrying(context):
    """If the weather service or the cloud isn't answering, try again after 1, 2 and 4 minutes."""
    try:
        yield
    except Offline as problem:
        print(f"  {problem}" + (" Trying again later." if context.retry_number < 3 else ""))
        raise dg.RetryRequested(max_retries=3, seconds_to_wait=60 * 2 ** context.retry_number) from problem


def span(context):
    keys = context.partition_key_range
    return date.fromisoformat(keys.start), date.fromisoformat(keys.end)


def map_fingerprint():
    """Changes with the map, and with where its records come from."""
    return RECORDS_DIR.name + " " + hashlib.sha256((RECORDS_DIR / "beds.csv").read_bytes()).hexdigest()


@dg.asset(group_name="source")
def site(context):
    """The map with permanent bed IDs. Records from phones, or made-up ones, are written here too."""
    if not MY_MAP and not MAP_FILE.exists():
        RECORDS_DIR.mkdir(parents=True, exist_ok=True)
        sample.draw_map()
    site_map.main()
    if FROM_PHONES:
        with retrying(context):
            phones.main()
    elif RECORDS_MADE_UP:
        sample.main()


@dg.multi_asset(specs=[dg.AssetSpec(["raw", t], deps=[site], group_name="warehouse") for t in load.REFERENCE])
def reference():
    """Zones, beds and budgets in DuckDB. They describe the site as it is now, so they are replaced whole."""
    for table, rows in load.load_reference().items():
        yield dg.MaterializeResult(asset_key=["raw", table], metadata={"rows": rows})


def lake_asset(table):
    @dg.asset(name=table, key_prefix="lake", deps=[site], partitions_def=DAILY, backfill_policy=ONE_RUN, group_name="lake",
              description=f"Raw copy of each day's {table}, one Parquet file per day.")
    def collected(context):
        with retrying(context):
            return dg.MaterializeResult(metadata={"rows": lake.collect(table, *span(context))})
    return collected


@dg.asset(name="weather", key_prefix="lake", deps=[site], partitions_def=DAILY, backfill_policy=ONE_RUN, group_name="lake")
def lake_weather(context):
    """Rain, temperature and evaporation from Open-Meteo. Also asks again for the week before."""
    with retrying(context):
        since, rows = weather.collect(*span(context))
    return dg.MaterializeResult(metadata={"new days": rows, "from": since.isoformat()})


def raw_asset(table):
    @dg.asset(name=table, key_prefix="raw", deps=[dg.AssetKey(["lake", table])], partitions_def=DAILY, backfill_policy=ONE_RUN,
              group_name="warehouse", description=f"{table.capitalize()} in DuckDB. Loading a day again replaces it.")
    def loaded(context):
        start, end = span(context)
        with retrying(context):
            # Weather has one row a day, and earlier days may have been filled in, so all of it is loaded.
            return dg.MaterializeResult(metadata={"rows": load.load_days(table, start, end, everything=table == "weather")})
    return loaded


class Names(DagsterDbtTranslator):
    def get_group_name(self, props):
        return "dbt"


project = DbtProject(project_dir=DBT_DIR, profiles_dir=DBT_DIR)
dbt_files = [p for folder in ("models", "seeds", "tests") for p in (DBT_DIR / folder).rglob("*.*")] + [DBT_DIR / "dbt_project.yml"]
if not project.manifest_path.exists() or project.manifest_path.stat().st_mtime < max(p.stat().st_mtime for p in dbt_files):
    project.preparer.prepare(project)


@dbt_assets(manifest=project.manifest_path, project=project, dagster_dbt_translator=Names())
def dbt_models(context, dbt: DbtCliResource):
    """All models and tests. If a test fails, this step fails and the page is left as it was."""
    yield from dbt.cli(["build"], context=context).stream()


MARTS = [k for k in dbt_models.keys if k.path[-1].startswith(("fct_", "dim_", "mart_"))]


@dg.asset(name="page", deps=MARTS, group_name="page")
def web_page():
    """The map, planner and reports."""
    page.main()
    BUILT_FROM.write_text(map_fingerprint(), encoding="utf-8")


daily = dg.define_asset_job("daily", selection="*", partitions_def=DAILY, tags={"dagster/max_retries": "0"})


def missing_days(instance):
    """The days still to do, from the first to the last. None if everything is collected and the page is up to date."""
    every = DAILY.get_partition_keys()
    if RECORDS_MADE_UP and (RECORDS_DIR / "beds.csv").exists() and BUILT_FROM.exists() and BUILT_FROM.read_text() != map_fingerprint():
        return every[0], every[-1]  # made-up records belong to one map, so a new map starts them again
    # The lake itself says what is done, not Dagster's history, so any computer can pick up where another stopped.
    tables = [*lake.DAILY, "weather"]
    known = {t: lake.known_days(t) for t in tables}
    left = [d for d in every if any(date.fromisoformat(d) not in known[t] for t in tables)]
    if left and FROM_PHONES:
        return every[0], every[-1]  # a phone without signal sends its reports later, so every day is read again
    if left:
        return left[0], left[-1]
    loaded = load.loaded_days(lake.DAILY)
    made = lambda *key: getattr(instance.get_latest_materialization_event(dg.AssetKey(key)), "timestamp", 0)
    # Collected, but not all of it reached the warehouse or the page.
    if made("page") < made("raw", "findings") or any(known[t] - loaded[t] for t in lake.DAILY):
        return every[-1], every[-1]
    return None


def range_tags(start, end):
    return {"dagster/asset_partition_range_start": start, "dagster/asset_partition_range_end": end}


@dg.schedule(job=daily, cron_schedule="*/15 * * * *", execution_timezone=TIMEZONE, default_status=dg.DefaultScheduleStatus.RUNNING)
def catch_up(context):
    """Looks every 15 minutes for finished days that aren't collected yet, so a sleeping computer only delays them."""
    try:
        left = missing_days(context.instance)
    except Stop as problem:
        return dg.SkipReason(str(problem))
    if not left:
        return dg.SkipReason("Every finished day is collected.")
    # The same range is asked for once. If it fails, look at the run, or wait for the next day to include it.
    return dg.RunRequest(run_key=f"{left[0]}_{left[1]}", tags=range_tags(*left))


defs = dg.Definitions(
    assets=[site, reference, *map(lake_asset, lake.DAILY), lake_weather, *map(raw_asset, [*lake.DAILY, "weather"]), dbt_models, web_page],
    jobs=[daily], schedules=[catch_up], resources={"dbt": DbtCliResource(project_dir=project)}, executor=dg.in_process_executor)
