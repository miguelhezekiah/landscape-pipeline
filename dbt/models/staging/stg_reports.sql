select
    report_id,
    finding_id,
    cast(done_at as timestamp) as done_at,
    cast(people as integer) as people,
    cast(minutes as double) as minutes,
    cast(people as integer) * cast(minutes as double) / 60 as labour_hours,
    cast(polybags_made as integer) as polybags_made,
    cast(nursery_plants_used as integer) as nursery_plants_used,
    cast(plants_bought as integer) as plants_bought,
    cast(plants_moved as integer) as plants_moved,
    cast(purchase_cost_idr as double) as purchase_cost_idr,
    photo
from {{ source('raw', 'reports') }}
