-- Only a warning for real reports: the plants it had before the first report aren't known.
{{ config(severity = 'error' if env_var('RECORDS_MADE_UP', '1') == '1' else 'warn') }}
-- The nursery can't give out more polybags than it has.
select * from {{ ref('mart_nursery_daily') }} where polybags_in_stock < 0
