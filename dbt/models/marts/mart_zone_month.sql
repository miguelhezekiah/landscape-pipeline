-- One row per zone and month: effort, water, plants and cost against budget.
with work as (
    select date_trunc('month', done_at) as month, b.zone_id, labour_hours, 0.0 as litres, purchase_cost_idr,
        case when action = 'add' then plants_bought + nursery_plants_used else 0 end as plants_added
    from {{ ref('fct_findings') }} f
    join {{ ref('dim_beds') }} b using (bed_id)
    where not is_open
    union all
    select date_trunc('month', watered_at), b.zone_id, labour_hours, litres, 0, 0
    from {{ ref('fct_waterings') }} w
    join {{ ref('dim_beds') }} b using (bed_id)
    union all
    select date_trunc('month', done_at), zone_id, labour_hours, litres, purchase_cost_idr, plants_bought + nursery_plants_used
    from {{ ref('stg_work') }}
),
by_zone as (
    select cast(w.month as date) as month, w.zone_id, sum(w.labour_hours) as labour_hours, sum(w.litres) as litres,
        sum(w.plants_added) as plants_added, sum(w.purchase_cost_idr) as purchase_cost_idr
    from work w
    group by all
),
areas as (
    select zone_id, zone_name, sum(area_m2) as area_m2 from {{ ref('dim_beds') }} group by all
)
select
    month, zone_id, a.zone_name, a.area_m2,
    coalesce(z.labour_hours, 0) as labour_hours,
    coalesce(z.litres, 0) as litres,
    coalesce(z.plants_added, 0) as plants_added,
    coalesce(z.labour_hours, 0) * {{ var('hourly_wage_idr') }} as labour_cost_idr,
    coalesce(z.purchase_cost_idr, 0) as purchase_cost_idr,
    coalesce(z.labour_hours, 0) * {{ var('hourly_wage_idr') }} + coalesce(z.purchase_cost_idr, 0) as actual_cost_idr,
    g.budget_idr
from by_zone z
full join {{ ref('stg_budgets') }} g using (month, zone_id)
join areas a using (zone_id)
