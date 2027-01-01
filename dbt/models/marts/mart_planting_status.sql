-- Every bed with its newest planting mark. A bed without one, or with a cleared one, is "not_marked".
with newest as (
    select bed_id, arg_max(status, marked_at) as status, arg_max(coalesce(priority, ''), marked_at) as priority, max(marked_at) as marked_at
    from {{ ref('stg_planting') }}
    group by 1
)
select
    b.bed_id, b.zone_name, b.plant, b.area_m2,
    case when n.status is null or n.status = 'unset' then 'not_marked' else n.status end as status,
    case when n.status = 'not_planted' then coalesce(nullif(n.priority, ''), 'necessary') end as priority,
    case when n.status <> 'unset' then n.marked_at end as since
from {{ ref('dim_beds') }} b
left join newest n using (bed_id)
