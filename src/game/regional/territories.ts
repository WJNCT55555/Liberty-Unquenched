import { PROVINCE_REGIONS } from '../../map/map_constants';
import { MAP_REGION_IDS, REGION_INFO, type MapRegionId } from './model';

export { MAP_REGION_IDS, type MapRegionId };

interface MapRegionInfo {
  zh: string;
  en: string;
  color: string;
  groups: readonly string[];
}

// Only the Regional Affairs dialog groups the 15 administrative regions into 13.
// The strategic map, province descriptions and military rules read PROVINCE_REGIONS.
export const MAP_REGION_INFO: Record<MapRegionId, MapRegionInfo> = {
  catalonia: { ...REGION_INFO.catalonia, color: '#C46B4E', groups: ['catalonia'] },
  basque: { ...REGION_INFO.basque, color: '#488E4F', groups: ['basque'] },
  galicia: { ...REGION_INFO.galicia, color: '#3F889D', groups: ['galicia'] },
  andalusia: { ...REGION_INFO.andalusia, color: '#719E5A', groups: ['andalusia'] },
  asturias: { zh: '阿斯图里亚斯', en: 'Asturias', color: '#2E7969', groups: ['asturias'] },
  aragon: { zh: '阿拉贡', en: 'Aragon', color: '#BCA32B', groups: ['aragon'] },
  navarra: { zh: '纳瓦拉', en: 'Navarre', color: '#7CA47F', groups: ['navarra'] },
  extremadura: { zh: '埃斯特雷马杜拉', en: 'Extremadura', color: '#547A46', groups: ['extremadura'] },
  canaries: { zh: '加那利群岛', en: 'Canary Islands', color: '#5082CD', groups: ['canaries'] },
  valencia: { zh: '瓦伦西亚', en: 'Valencia', color: '#DF9E3C', groups: ['valencia'] },
  murcia: { zh: '穆尔西亚', en: 'Murcia', color: '#CE825B', groups: ['murcia'] },
  balearic: { zh: '巴利阿里群岛', en: 'Balearic Islands', color: '#DE9273', groups: ['balearic'] },
  center: { zh: '中部', en: 'Centre', color: '#A66A51', groups: ['leon', 'old_castile', 'new_castile'] },
};

const byGroup = new Map(MAP_REGION_IDS.flatMap(id =>
  MAP_REGION_INFO[id].groups.map(group => [group, id] as const)));

export function mapRegionOfProvince(provinceId: string): MapRegionId | undefined {
  return byGroup.get(PROVINCE_REGIONS[provinceId]?.group);
}

// Oviedo has a separate wartime city counter inside the province of Asturias.
const provinces = Object.keys(PROVINCE_REGIONS).filter(key => key !== 'oviedo');
export function mapRegionProvinces(id: MapRegionId): string[] {
  return provinces.filter(key => mapRegionOfProvince(key) === id);
}
