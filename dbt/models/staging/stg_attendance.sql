select
    attendance_id,
    worker_id,
    cast(arrived_at as timestamp) as arrived_at,
    cast(nullif(left_at, '') as timestamp) as left_at
from {{ source('raw', 'attendance') }}
