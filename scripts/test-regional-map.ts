import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { FeatureCollection } from 'geojson';
import { REGION_IDS } from '../src/game/regional/model';
import {
  MAP_REGION_IDS, MAP_REGION_INFO, mapRegionOfProvince, mapRegionProvinces,
} from '../src/game/regional/territories';
import { regionalGeography } from '../src/map/lib/regionalGeography';
import { PROVINCE_REGIONS } from '../src/map/map_constants';

const source = new URL('../public/date/iberia-complete.geojson', import.meta.url);
const data: FeatureCollection = JSON.parse(readFileSync(source, 'utf8'));
const { regions, portugal } = regionalGeography(data);

const centralGroups = {
  old_castile: ['santander', 'burgos', 'rioja', 'soria', 'segovia', 'avila', 'palencia', 'valladolid'],
  leon: ['leon', 'zamora', 'salamanca'],
  new_castile: ['madrid', 'cuenca', 'guadalajara', 'toledo', 'ciudadreal'],
};
const expected = {
  catalonia: ['barcelona', 'gerona', 'lerida', 'tarragona'],
  basque: ['vizcaya', 'guipuzcoa', 'alava'],
  galicia: ['coruna', 'lugo', 'orense', 'pontevedra'],
  andalusia: ['sevilla', 'malaga', 'cadiz', 'huelva', 'cordoba', 'granada', 'jaen', 'almeria'],
  asturias: ['asturias'],
  aragon: ['zaragoza', 'huesca', 'teruel'],
  navarra: ['navarra'],
  extremadura: ['badajoz', 'caceres'],
  canaries: ['laspalmas', 'santacruzdetenerife'],
  valencia: ['valencia', 'alicante', 'castellon'],
  murcia: ['murcia', 'albacete'],
  balearic: ['balears'],
  center: Object.values(centralGroups).flat(),
};

// Only the original four regions have autonomous elections.
assert.deepEqual([...REGION_IDS].sort(), ['andalusia', 'basque', 'catalonia', 'galicia']);
assert.deepEqual([...MAP_REGION_IDS].sort(), Object.keys(expected).sort());
assert.deepEqual(Object.keys(regions).sort(), Object.keys(expected).sort());
assert.deepEqual(Object.keys(MAP_REGION_INFO).sort(), Object.keys(expected).sort());
for (const language of ['zh', 'en'] as const) {
  assert.equal(new Set(MAP_REGION_IDS.map(id => MAP_REGION_INFO[id][language])).size, 13);
}
const provinces = MAP_REGION_IDS.flatMap(id => mapRegionProvinces(id));
assert.equal(provinces.length, 50);
assert.equal(new Set(provinces).size, 50);
// The strategic map must keep its 15 historical administrative regions.
const { center, ...otherGroups } = expected;
assert.equal(center.length, 16);
const strategic = { ...otherGroups, ...centralGroups };
assert.equal(Object.keys(strategic).length, 15);
for (const [group, ids] of Object.entries(strategic)) {
  for (const province of ids) assert.equal(PROVINCE_REGIONS[province].group, group, province);
}
for (const id of MAP_REGION_IDS) {
  const { zh, en, color } = MAP_REGION_INFO[id];
  assert.ok(zh.trim() && en.trim() && color.trim(), `Incomplete map legend for ${id}`);
  assert.deepEqual([...mapRegionProvinces(id)].sort(), [...expected[id]].sort(), id);
  for (const province of expected[id]) assert.equal(mapRegionOfProvince(province), id, province);
  assert.equal(regions[id].length, expected[id].length, `Wrong path count for ${id}`);
}
assert.equal(mapRegionOfProvince('oviedo'), 'asturias');
assert.ok(!provinces.includes('oviedo'));
for (const id of ['tetouan', 'larache', 'nador', 'chefchaouen', 'alhoceima', 'ceuta', 'melilla',
  'lisboa', 'andorra', 'gibraltar']) {
  assert.equal(mapRegionOfProvince(id), undefined, id);
}

const seen = new Set<string>();
for (const [id, paths] of Object.entries({ ...regions, portugal })) {
  assert.ok(paths.length > 0, `Missing map layer: ${id}`);
  for (const path of paths) {
    assert.match(path, /^M.+/, `Missing SVG path in ${id}`);
    assert.doesNotMatch(path, /NaN|Infinity/, `Invalid coordinates in ${id}`);
    assert.ok(!seen.has(path), `Duplicate province in ${id}`);
    seen.add(path);
  }
}

console.log('Regional map passed: 13 survey regions, 15 strategic regions and 50 unique provinces.');
