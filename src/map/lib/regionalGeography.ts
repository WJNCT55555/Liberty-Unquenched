import { geoCentroid, geoMercator, geoPath } from 'd3';
import type { FeatureCollection } from 'geojson';
import { MAP_REGION_IDS, mapRegionProvinces, type MapRegionId } from '../../game/regional/territories';
import { INITIAL_PROVINCES } from '../map_constants';

export interface RegionalGeography {
  portugal: string[];
  regions: Record<MapRegionId, string[]>;
}

const key = (name: string) => name.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');

/** The regional view uses the strategic map's legal province groups, independent of wartime control. */
export function regionalGeography(data: FeatureCollection): RegionalGeography {
  const projection = geoMercator().center([-2.65, 40]).scale(2140).translate([300, 270]);
  const path = geoPath(projection);
  const byName = new Map<string, MapRegionId>();
  for (const id of MAP_REGION_IDS) {
    for (const province of mapRegionProvinces(id)) byName.set(key(INITIAL_PROVINCES[province].name), id);
  }
  const islands = data.features.filter(f => byName.get(key(f.properties.name_es || f.properties.name)) === 'canaries');
  const inset = geoPath(geoMercator().fitExtent([[407, 433], [574, 489]], {
    type: 'FeatureCollection', features: islands,
  }));
  const result: RegionalGeography = {
    portugal: [], regions: Object.fromEntries(MAP_REGION_IDS.map(id => [id, []])) as RegionalGeography['regions'],
  };
  for (const feature of data.features) {
    const properties = feature.properties;
    if (properties.iso_a2 === 'PT' && geoCentroid(feature)[0] > -10) {
      const outline = path(feature);
      if (outline) result.portugal.push(outline);
    }
    if (properties.iso_a2 !== 'ES') continue;
    const id = byName.get(key(properties.name_es || properties.name));
    if (!id) continue;
    const outline = id === 'canaries' ? inset(feature) : path(feature);
    if (outline) result.regions[id].push(outline);
  }
  if (MAP_REGION_IDS.some(id => result.regions[id].length !== mapRegionProvinces(id).length)) {
    throw new Error('Incomplete regional boundaries');
  }
  return result;
}
