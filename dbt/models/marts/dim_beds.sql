select b.bed_id, b.zone_id, z.zone_name, b.plant, b.area_m2, b.lat, b.lon,
    -- Plants missing from the seed still work, and show up as "other".
    coalesce(p.cover, 'other') as cover,
    coalesce(p.water_factor, 0.6) as water_factor
from {{ ref('stg_beds') }} b
left join {{ ref('stg_zones') }} z using (zone_id)
left join {{ ref('plant_types') }} p using (plant)
