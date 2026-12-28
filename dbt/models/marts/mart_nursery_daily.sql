-- Polybags made from pruning, less those planted out.
with days as (
    select cast(done_at as date) as day, sum(polybags_made) as polybags_in, sum(nursery_plants_used) as polybags_out
    from {{ ref('fct_findings') }}
    where not is_open
    group by 1
)
select *, sum(polybags_in - polybags_out) over (order by day) as polybags_in_stock
from days
