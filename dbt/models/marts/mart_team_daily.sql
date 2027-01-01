-- People on site and reported working hours per day.
with team as (
    select cast(arrived_at as date) as day, count(*) as people, count(left_at) as people_left,
        sum(date_diff('minute', arrived_at, left_at)) / 60.0 as hours_on_site
    from {{ ref('stg_attendance') }}
    group by 1
),
jobs as (
    select cast(done_at as date) as day, labour_hours from {{ ref('fct_findings') }} where not is_open
    union all
    select cast(watered_at as date), labour_hours from {{ ref('fct_waterings') }}
    union all
    select cast(done_at as date), labour_hours from {{ ref('stg_work') }}
),
worked as (
    select day, sum(labour_hours) as reported_hours from jobs group by 1
)
select day, coalesce(people, 0) as people,
    -- Unknown until everyone has left.
    case when people = people_left then hours_on_site end as hours_on_site,
    coalesce(reported_hours, 0) as reported_hours
from team full join worked using (day)
