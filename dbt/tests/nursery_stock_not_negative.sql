-- The nursery can't give out more polybags than it has.
select * from {{ ref('mart_nursery_daily') }} where polybags_in_stock < 0
