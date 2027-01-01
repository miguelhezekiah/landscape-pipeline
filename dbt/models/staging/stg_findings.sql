select
    finding_id,
    bed_id,
    nullif(to_bed_id, '') as to_bed_id,
    cast(found_at as timestamp) as found_at,
    lower(priority) as priority,
    lower(action) as action,
    cast(nullif(lat, '') as double) as lat,
    cast(nullif(lon, '') as double) as lon,
    nullif(tree_id, '') as tree_id,
    nullif(note, '') as note,
    nullif(add_plant, '') as add_plant,
    nullif(photo, '') as photo
from {{ source('raw', 'findings') }}
