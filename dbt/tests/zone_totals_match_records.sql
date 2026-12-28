{{ config(meta={'dagster': {'ref': {'name': 'mart_zone_month'}}}) }}
-- Zone totals must match the underlying records, so no join has duplicated or lost rows.
with a as (select sum(labour_hours) as h, sum(litres) as l from {{ ref('mart_zone_month') }}),
b as (
    select (select sum(labour_hours) from {{ ref('stg_reports') }})
         + (select sum(labour_hours) from {{ ref('stg_waterings') }}) as h,
        (select sum(litres) from {{ ref('stg_waterings') }}) as l
)
select * from a, b where abs(a.h - b.h) > 0.01 or abs(a.l - b.l) > 0.01
