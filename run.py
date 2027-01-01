"""Run the pipeline.

uv run run.py                                collect every missing day, test it and rebuild the page
uv run run.py --again 2026-12-20             collect one day again
uv run run.py --again 2026-12-20 2026-12-24  collect several days again
uv run run.py --site                         open the main site at http://localhost:8000, with findings from phones
uv run run.py --publish                      put the phone site online, behind its login
uv run run.py --ui                           open Dagster at http://localhost:3000 and run every day by itself
uv run run.py --new-sample                   invent the map and records again
uv run run.py --setup-cloud                  create the bucket for the data lake with Terraform
uv run run.py --trefle                       first look up plant facts at Trefle (needs TREFLE_TOKEN in .env)

Add --my-map or --sample to choose the map for one run. MY_MAP in .env sets the default.
"""
import argparse
import os
import shutil
import subprocess
import sys
from datetime import date

from pipeline.config import DAGSTER_DIR, DB_PATH, FIRST_DAY, FROM_PHONES, LAKE, MAP_FILE, MY_MAP, ROOT, Stop, yesterday

SETTINGS = "telemetry:\n  enabled: false\nconcurrency:\n  runs:\n    max_concurrent_runs: 1\n"


def setup_cloud():
    tool = shutil.which("terraform") or shutil.which("tofu")
    if not tool:
        raise Stop("Terraform is not installed. See https://developer.hashicorp.com/terraform/install")
    missing = [n for n in ("R2_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN") if not os.getenv(n)]
    if missing:
        raise Stop(f"First fill in {' and '.join(missing)} in .env. The README says where to find them.")
    env = os.environ | {"TF_VAR_account_id": os.environ["R2_ACCOUNT_ID"], "TF_VAR_bucket": os.getenv("R2_BUCKET") or "landscape-lake"}
    for step in ("init", "apply"):  # apply shows the plan and asks before it changes anything
        if subprocess.run([tool, f"-chdir={ROOT / 'terraform'}", step], env=env).returncode:
            raise Stop("Terraform stopped, so check its message above.")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--again", nargs="+", type=date.fromisoformat, metavar="DAY")
    for flag in ("--site", "--publish", "--ui", "--new-sample", "--setup-cloud", "--trefle", "--my-map", "--sample"):
        p.add_argument(flag, action="store_true")
    args = p.parse_args()
    if args.setup_cloud:
        return setup_cloud()
    if args.publish:
        from pipeline import phone_site
        return phone_site.publish()
    if args.site:
        from pipeline import local_site
        return local_site.main()
    if args.again and (len(args.again) > 2 or not FIRST_DAY <= args.again[0] <= args.again[-1] <= yesterday()):
        raise Stop(f"--again takes one or two days, from {FIRST_DAY} to {yesterday()}.")
    if args.new_sample:
        if MY_MAP:
            raise Stop("--new-sample is only for the invented map.")
        MAP_FILE.unlink(missing_ok=True)
        DB_PATH.unlink(missing_ok=True)
        for folder in (LAKE, DAGSTER_DIR):
            shutil.rmtree(folder, ignore_errors=True)

    DAGSTER_DIR.mkdir(parents=True, exist_ok=True)
    (DAGSTER_DIR / "dagster.yaml").write_text(SETTINGS, encoding="utf-8")
    os.environ["DAGSTER_HOME"] = str(DAGSTER_DIR)
    if args.trefle:
        from pipeline import trefle
        trefle.main()
    if args.ui:
        os.chdir(ROOT)
        os.execv(sys.executable, [sys.executable, "-m", "dagster", "dev", "-m", "pipeline.definitions"])

    import dagster as dg
    from pipeline import definitions as d
    with dg.DagsterInstance.get() as instance:
        last = yesterday().isoformat()
        start, end = (args.again[0].isoformat(), args.again[-1].isoformat()) if args.again else d.missing_days(instance) or (FIRST_DAY.isoformat() if FROM_PHONES else last, last)
        print(f"Collecting {start} to {end}. Data lake: {d.lake.STORE.place}")
        result = d.defs.resolve_job_def("daily").execute_in_process(instance=instance, tags=d.range_tags(start, end), raise_on_error=False,
                                                                    run_config={"loggers": {"console": {"config": {"log_level": "CRITICAL"}}}})
        for event in result.all_events:
            if event.is_step_failure:
                error = event.step_failure_data.error
                while error.cause:
                    error = error.cause
                print(f"\n{event.step_key} failed: {error.message.strip()}")
    if not result.success:
        raise Stop("The run failed, so the page was not updated. Run again to retry, or use --ui to see the details.")


if __name__ == "__main__":
    try:
        main()
    except Stop as problem:
        sys.exit(str(problem))
