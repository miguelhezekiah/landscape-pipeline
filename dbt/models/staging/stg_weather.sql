select
    cast(weather_date as date) as weather_date,
    cast(rain_mm as double) as rain_mm,
    cast(temp_c as double) as temp_c,
    cast(et0_mm as double) as et0_mm,
    source as weather_source
from {{ source('raw', 'weather') }}
