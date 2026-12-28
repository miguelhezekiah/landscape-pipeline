-- Every bed with its most urgent open finding. A bed with none is treated as fine.
select
    b.bed_id, b.zone_name, b.plant, b.cover, b.area_m2,
    count(f.finding_id) as open_findings,
    coalesce(arg_min(f.priority, f.priority_rank), 'fine') as status
from {{ ref('dim_beds') }} b
left join {{ ref('fct_findings') }} f on f.bed_id = b.bed_id and f.is_open
group by all
