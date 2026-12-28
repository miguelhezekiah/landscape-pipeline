{{ config(
    materialized='external',
    location=env_var('WAREHOUSE_DIR', '../data/warehouse/sample') ~ '/fct_waterings',
    options={'partition_by': 'month', 'overwrite': true}
) }}
-- Was a watering needed? Compares rain with plant water use over the days before it.
with checked as (
    select
        strftime(w.watered_at, '%Y-%m') as month,
        b.zone_name,
        w.watering_id,
        w.bed_id,
        w.watered_at,
        w.litres,
        w.labour_hours,
        count(x.weather_date) as weather_days,
        sum(x.rain_mm) as recent_rain_mm,
        sum(x.et0_mm * b.water_factor) as recent_need_mm
    from {{ ref('stg_waterings') }} w
    join {{ ref('dim_beds') }} b using (bed_id)
    left join {{ ref('stg_weather') }} x
        on x.weather_date >= cast(w.watered_at as date) - {{ var('rain_lookback_days') }}
        and x.weather_date < cast(w.watered_at as date)
    group by all
)
select
    * exclude (weather_days),
    -- Unknown when any day of weather is missing.
    case when weather_days = {{ var('rain_lookback_days') }}
        then recent_rain_mm >= recent_need_mm end as rain_covered_need
from checked
order by zone_name, watered_at
