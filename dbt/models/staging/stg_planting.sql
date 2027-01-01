select
    mark_id,
    bed_id,
    cast(marked_at as timestamp) as marked_at,
    status,
    nullif(priority, '') as priority
from {{ source('raw', 'planting') }}
