# Landscape pipeline

Turns daily landscape findings into a tested data model and one page with a site map, reports and a planting planner.

**The map and all field records in this repository are made up**, including prices, wages and budgets.
Weather is real when Open-Meteo can be reached. Until then it is made up and labelled so.

## The problem

A landscape team walks the site every day. They need to know what needs work, how urgent it is, where it is,
whether finished work lasted, and where labour, water and plants go.

## The working loop

1. **Walk the site** and record only what needs work. A bed with no open finding is treated as fine.
2. **Mark each finding** with a priority (critical, necessary or note) and an action (repair, clean, add,
   prune or move).
3. **Report** when it's done: people, minutes, plants and polybags.
4. **Walk again.** There are no deadlines. A finding stays open until someone reports it done.

If the bed needs nothing else for 14 days, the work counts as having stayed fixed.

## Run it

Needs [uv](https://docs.astral.sh/uv/).

    uv run run.py

This collects every finished day that is still missing, tests the data and rebuilds `landscape.html`. If anything
fails, the old page is left as it was. Other ways to run it:

| Command | What it does |
| --- | --- |
| `uv run run.py --site` | Opens the main site at http://localhost:8000, with findings from phones, and runs each new day by itself |
| `uv run run.py --publish` | Puts the phone site online, behind its login |
| `uv run run.py --ui` | Opens Dagster at http://localhost:3000, and runs each new day by itself while it is open. Ctrl+C stops it |
| `uv run run.py --again 2026-12-20 2026-12-24` | Collects those days again, for example after a correction |
| `uv run run.py --sample` | Uses the invented site when `.env` is set to your own map |
| `uv run run.py --new-sample` | Invents the map and records again |

## Design

    phones ─> field records ─┐
    Open-Meteo ──────────────┴─> data lake ────────┐
                                 (Parquet per day) ├─> raw tables ─> staging ─> facts and marts ─> main site
    QGIS map, budgets ─────────────────────────────┘   (DuckDB)      (dbt, with tests)

[Dagster](https://dagster.io) runs these steps in order and remembers which days are done. It was chosen because it
treats each table as something to keep up to date day by day, understands dbt, and runs without Docker.

- **One day at a time.** Every record belongs to the day it was made. Today is collected tomorrow, once its reports
  are in.
- **Safe to run again.** Collecting a day replaces its file, and loading it deletes and inserts that day in one
  transaction. Nothing is counted twice.
- **Catches up.** Every 15 minutes it looks for finished days that are missing, so a computer that was asleep only
  delays them. All missing days go in one run.
- **A failed test changes nothing people see.** The page is only rebuilt after every test passes.
- **The lake is the memory.** It keeps records exactly as they arrived, and decides which days are missing. A computer
  that starts empty fills its warehouse from the lake and only collects what is new.
- **Late weather.** The newest days are often empty at Open-Meteo, so each run asks again for the week before it.

| Table | One row per | Answers |
| --- | --- | --- |
| `fct_findings` | finding | What was found and done, how fast, and did it last? |
| `mart_bed_status` | bed | What is the most urgent open finding here? |
| `fct_waterings` | watering | Had rain already covered the need? |
| `mart_zone_month` | zone and month | Labour, water, plants and cost against budget |
| `mart_nursery_daily` | day | How many polybags are in stock? |

**Layout.** The two tables that grow every day, `fct_findings` and `fct_waterings`, are stored as Parquet in
`data/warehouse`, with one folder per month and the rows sorted by zone. Most questions are about one month or one
zone, so DuckDB skips the other months' files, and inside a file it uses each block's lowest and highest zone to skip
rows. Months rather than days, because a day has only about ten rows and would make hundreds of tiny files. The other
tables stay small, so they aren't split. To see it working, run this in DuckDB and look for `Scanning Files`:

    explain analyze select sum(litres) from fct_waterings where month = '2026-12';

With today's few hundred rows the gain is too small to notice. It matters once there are years of records.

**Rain rule.** A watering counts as covered when rain over the 3 days before it was at least as much as the
plants used: evapotranspiration × a water factor. The factors in `dbt/seeds/plant_types.csv` are starting
assumptions. Days with missing weather are reported as unknown.

**Checks.** Besides keys and allowed values, tests confirm that work isn't reported before it was found, the
nursery never goes below zero, and zone totals match the original records. Unit tests cover the rain rule and
bed status.

## Data lake in the cloud

Optional. Without it, the lake is the folder `data/lake`. With it, the files of the invented site are kept in a private
[Cloudflare R2](https://developers.cloudflare.com/r2/) bucket, made by [Terraform](https://developer.hashicorp.com/terraform)
from `terraform/main.tf`. Your own map always stays on your computer, whatever is filled in.

1. In the Cloudflare dashboard, open **Storage & databases > R2 > Overview** and switch R2 on. Copy your account ID.
2. Under **My Profile > API Tokens**, create a custom token with the account permission **Workers R2 Storage: Edit**.
3. Put both in `.env` as `R2_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, install Terraform, and run
   `uv run run.py --setup-cloud`. It shows what it will create and waits for you to type `yes`.
4. On the R2 overview page, choose **Manage** next to **API Tokens** and create a token with **Object Read & Write**, for
   the bucket `landscape-lake` only. Put its two keys in `.env` as `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.
5. Run `uv run run.py --sample`. It notices the bucket is empty and collects every day into it.

The pipeline only ever uses the second token, which can't create or delete buckets. The first one is only for Terraform,
so it can be deleted afterwards. If R2 stops answering, a step tries again after 1, 2 and 4 minutes.

## Every day on GitHub

GitHub Actions runs the pipeline without anyone's computer being on:

- **Test** runs on every change, with a local lake and no keys. It runs all checks, then collects some days again to
  confirm nothing is counted twice.
- **Daily** runs at about 06:17 in Jakarta. It collects yesterday into R2, rebuilds the warehouse and publishes the page.

To set it up, once the bucket exists:

1. Put the project in its own public GitHub repository.
2. Under **Settings > Secrets and variables > Actions**, add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and
   `R2_SECRET_ACCESS_KEY`. Not the Terraform token: the daily run doesn't need it.
3. Under **Settings > Pages**, set the source to **GitHub Actions**.
4. Under **Actions > Daily**, press **Run workflow** to try it now.

GitHub switches a schedule off after 60 days without any change to the repository. It can be switched on again there.

## Phones

The main site stays on one computer. In the field, a small phone site does the reporting: findings with an exact
spot and photos, finished work, work without a finding, and who is on site. It is built from the same map, species, symbols and permanent IDs, so both always agree.

    phone ─> Cloudflare Pages, behind a login ─> Supabase ─> this computer (reads, and adds new plants)

- Reports are saved on the phone first and sent when there is signal.
- On the main site, open findings appear within a minute or so. The Reports tab follows in the next daily run.
- A phone without signal can send days later, so every run reads all days again.
- A finding or a report can be changed later. Every change is a new record, so nothing is lost.
- A plant that isn't in the list can be added on either site, and gets a permanent random ID.
- Workers' names are shown live but never kept here: the pipeline only stores their codes. Emails are never read. The database key stays in `.env` and is never sent to a browser.
- Older records that name beds and trees by code are matched by position. Any without a place are counted and left out.
- Workers sign in with one team code and choose their name. Managers have their own code in the same box. Changing a code signs its people out (the team code: everyone).
- To show it at `<company domain>/landscape`, the domain's Cloudflare account runs the Worker that `--publish` writes to `data/real/landscape-worker.js`.
- Anyone who knows the code can report under any worker's name, but never as a manager.
- `--publish` checks before and after that strangers only get the sign-in page. If not, it stops.

To connect it, fill in `REPORT_SITE`, `SUPABASE_URL` and `SUPABASE_KEY` in `.env`. Make a separate secret key in Supabase
for this, so it can be deleted without affecting the phone site. The database itself isn't part of this repository,
only the update these features need: `phone/database.sql`.

## The map

One page holds the daily work and the design: open findings by priority, beds, new planting, trees, buildings and shade.

- **Draw** planting or buildings as rectangles (straight or angled), circles, rings, polygons or freehand. Type sizes
  in metres while drawing. **Cut a hole** works on any shape.
- **Edit** with corner, radius and rotation handles, exact sizes, duplicate, mirror and join. Points snap to corners,
  middles and edges. Beds from QGIS stay locked until you choose **Edit shape**, and your QGIS file never changes.
- **Buildings** have a name, your own identifier, a height and a description.
- **Planting status** is a layer on both sites. Each bed is planted, not planted (critical, necessary or note, darker is more
  urgent) or not marked yet. Shift-click marks several beds at once. Every mark is kept, so progress can be followed.
- **Trees** have one symbol per species, drawn at crown width. Place them singly, in a row or across an area.
- **Shade** shows the shadow at any time, or hours of direct sun in a day, and which plants suit that light.

Drawings are kept in the browser until you use one of these:

- **English | Indonesia** at the top changes the language. On phones it is on the sign-in page, and under the status at the top right.
  The first time, the site follows the language of the device. All Indonesian texts are in `pipeline/web/lang.js`.
- **Save** puts new beds, changed outlines, changed plants, trees and buildings in your own map: `map.geojson`, `trees.geojson` and
  `buildings.geojson` in `data/real`. The old files are kept in `data/real/backups`. It works on `--site` only. To keep working in QGIS, load `data/real/beds-with-ids.geojson` from then on.
  An older QGIS layer doesn't have the new beds, so exporting it over the map would remove them.
- **Download GeoJSON** gives `design.geojson`, which opens in QGIS and here again. Put it in `data/real` to load it on a
  computer that has no drawings yet.

Shade uses the sun's position and each height. Crown width is estimated from height unless it was measured
(`crown` in metres). It assumes clear sky, flat ground and dense crowns.

## Plant facts

Names, care notes and their sources are in `data/species.json`. Starting tree heights and crown shapes there are
assumptions, so check them against your trees.

Optional: add facts from [Trefle](https://trefle.io). Copy `.env.example` to `.env`, add your token, and run with
`--trefle`. Results are kept in `data/trefle.json`, so it only needs running once. Trefle has no fertiliser advice, and
its light and moisture classes describe plants in the wild in Europe, so those stay out. Trefle data is CC-BY-4.0.

## IDs

Beds, trees and records have random IDs that never change and are never reused. People see zone and plant names
instead. Bed IDs are kept in `ids.json` next to the map. A new QGIS export without IDs is matched by shape, so
renumbering rows or changing a plant doesn't matter. To keep the IDs in QGIS too, use `beds-with-ids.geojson`.
Back up `ids.json`: without it, IDs can't be matched.

## Use your own map

Files in `data/real` and the page made from them are ignored by Git, so a real site stays private.

1. In QGIS, export the beds layer as GeoJSON with CRS EPSG:4326, and save it as `data/real/map.geojson`.
   Each shape needs a zone ID, zone name and plant. Accepted column names are in `pipeline/site_map.py`.
2. Optional: add a site plan image and `data/real/basemap.json`:
   `{"image": "plan.png", "bounds": [[south, west], [north, east]], "opacity": 1}`
3. Optional: save the tree points as `data/real/trees.geojson`, with `species_id` and `height` in metres.
4. Copy `.env.example` to `.env`, set `MY_MAP=1` and run `uv run run.py`. Then open `my-landscape.html`.

Made-up findings are placed on your map until phones are connected (see "Phones") or `data/real/findings.csv` exists.
For records from files, add `findings`, `reports`, `waterings` and `budgets` CSV files with the same columns as
`data/sample`. A `budgets.csv` in `data/real` also works together with phones. Set your wage in `dbt/dbt_project.yml`. In `.env`, set `SITE_LAT` and `SITE_LON` for local weather.

## Limits

- The warehouse is a DuckDB file that is rebuilt from the lake where needed, not a shared cloud database.
- With records from files, one added late for an earlier day is only picked up with `--again`. Another computer that already loaded that
  day keeps the old rows until its `.duckdb` file is deleted.
- It can't tell a bed that was checked and fine from one nobody visited.
- One flat wage is used for all labour.

Shapes are cut and joined with [polygon-clipping](https://github.com/mfogel/polygon-clipping) (MIT).
