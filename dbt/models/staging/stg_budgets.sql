select cast(month as date) as month, zone_id, cast(budget_idr as double) as budget_idr
from {{ source('raw', 'budgets') }}
