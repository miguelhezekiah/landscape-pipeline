select zone_id, zone_name
from {{ source('raw', 'zones') }}
