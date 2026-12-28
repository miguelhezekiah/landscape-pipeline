select
    finding_id,
    bed_id,
    nullif(to_bed_id, '') as to_bed_id,
    cast(found_at as timestamp) as found_at,
    lower(priority) as priority,
    lower(action) as action,
    cast(nullif(lat, '') as double) as lat,
    cast(nullif(lon, '') as double) as lon,
    photo
from {{ source('raw', 'findings') }}
