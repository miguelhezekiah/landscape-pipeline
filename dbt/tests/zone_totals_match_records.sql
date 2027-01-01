{{ config(meta={'dagster': {'ref': {'name': 'mart_zone_month'}}}) }}
-- Zone totals must match the underlying records, so no join has duplicated or lost rows.
with a as (select coalesce(sum(labour_hours), 0) as h, coalesce(sum(litres), 0) as l from {{ ref('mart_zone_month') }}),
b as (
    select (select coalesce(sum(labour_hours), 0) from {{ ref('stg_reports') }})
         + (select coalesce(sum(labour_hours), 0) from {{ ref('stg_waterings') }})
         + (select coalesce(sum(labour_hours), 0) from {{ ref('stg_work') }}) as h,
        (select coalesce(sum(litres), 0) from {{ ref('stg_waterings') }}) + (select coalesce(sum(litres), 0) from {{ ref('stg_work') }}) as l
)
select * from a, b where abs(a.h - b.h) > 0.01 or abs(a.l - b.l) > 0.01
