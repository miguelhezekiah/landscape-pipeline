-- Work reported without a finding. It is about a bed, or a whole zone.
select
    work_id,
    cast(done_at as timestamp) as done_at,
    work_type,
    zone_id,
    nullif(bed_id, '') as bed_id,
    cast(people as integer) * cast(minutes as double) / 60 as labour_hours,
    cast(litres as double) as litres,
    cast(polybags_made as integer) as polybags_made,
    cast(nursery_plants_used as integer) as nursery_plants_used,
    cast(plants_bought as integer) as plants_bought,
    cast(purchase_cost_idr as double) as purchase_cost_idr,
    nullif(photo, '') as photo
from {{ source('raw', 'work') }}
