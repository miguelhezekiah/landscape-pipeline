select bed_id, zone_id, plant, cast(area_m2 as double) as area_m2,
    cast(lat as double) as lat, cast(lon as double) as lon
from {{ source('raw', 'beds') }}
