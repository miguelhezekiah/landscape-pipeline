select
    watering_id,
    bed_id,
    cast(watered_at as timestamp) as watered_at,
    cast(litres as double) as litres,
    cast(people as integer) * cast(minutes as double) / 60 as labour_hours
from {{ source('raw', 'waterings') }}
