-- Work can't be reported done before it was found.
select * from {{ ref('fct_findings') }} where done_at < found_at
