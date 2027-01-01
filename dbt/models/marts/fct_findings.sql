{{ config(
    materialized='external',
    location=env_var('WAREHOUSE_DIR', '../data/warehouse/sample') ~ '/fct_findings',
    options={'partition_by': 'month', 'overwrite': true}
) }}
-- One row per finding: what was seen, how urgent, what was done, and whether the bed needed work again.
with as_of as (
    select greatest(
        (select max(found_at) from {{ ref('stg_findings') }}),
        (select max(done_at) from {{ ref('stg_reports') }})
    ) as last_record_at
)
select
    strftime(f.found_at, '%Y-%m') as month,
    b.zone_name,
    f.finding_id,
    f.bed_id,
    f.tree_id,
    f.to_bed_id,
    f.priority,
    case f.priority when 'critical' then 1 when 'necessary' then 2 else 3 end as priority_rank,
    f.action,
    f.found_at,
    r.done_at,
    r.report_id is null as is_open,
    date_diff('day', cast(f.found_at as date), cast(coalesce(r.done_at, a.last_record_at) as date)) as days_open,
    coalesce(r.labour_hours, 0) as labour_hours,
    coalesce(r.polybags_made, 0) as polybags_made,
    coalesce(r.nursery_plants_used, 0) as nursery_plants_used,
    coalesce(r.plants_bought, 0) as plants_bought,
    coalesce(r.plants_moved, 0) as plants_moved,
    coalesce(r.purchase_cost_idr, 0) as purchase_cost_idr,
    -- Unknown until enough days have passed since the work was done.
    case when r.done_at + interval {{ var('stayed_fixed_days') }} day <= a.last_record_at then not exists (
        select 1 from {{ ref('stg_findings') }} n
        where n.bed_id = f.bed_id
            and n.found_at > r.done_at
            and n.found_at <= r.done_at + interval {{ var('stayed_fixed_days') }} day
    ) end as stayed_fixed,
    f.note,
    f.add_plant,
    f.photo,
    coalesce(f.lat, b.lat) as lat,
    coalesce(f.lon, b.lon) as lon
from {{ ref('stg_findings') }} f
cross join as_of a
left join {{ ref('stg_reports') }} r using (finding_id)
left join {{ ref('dim_beds') }} b on b.bed_id = f.bed_id
order by b.zone_name, f.found_at
