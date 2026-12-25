import type { GameState, Party, RegionalStatus, RegionalStatuses } from '../types';

/** Regions with playable statutes, regional cards and an election calendar. */
export const REGION_IDS = ['catalonia', 'basque', 'galicia', 'andalusia'] as const;
export type RegionId = typeof REGION_IDS[number];
/** These three regions share a card, but have separate polls and statuses. */
export const LEVANT_REGIONS = ['valencia', 'murcia', 'balearic'] as const;
export type LevantRegionId = typeof LEVANT_REGIONS[number];
/** Regional Affairs groups only León and the two Castiles. */
export const MAP_REGION_IDS = [
  ...REGION_IDS, 'asturias', 'aragon', 'navarra', 'extremadura', 'canaries', ...LEVANT_REGIONS, 'center',
] as const;
export type MapRegionId = typeof MAP_REGION_IDS[number];
export const isLevantRegion = (id: MapRegionId): id is LevantRegionId =>
  LEVANT_REGIONS.some(region => region === id);
export const hasRegionalPolitics = (id: MapRegionId): id is RegionId =>
  REGION_IDS.some(region => region === id);
// Saves from the 11-region layout have a single status for the whole coast.
export const createRegionalStatuses = (overrides: Partial<RegionalStatuses> & { levant?: RegionalStatus } = {}): RegionalStatuses =>
  Object.fromEntries(MAP_REGION_IDS.map(id => [
    id, overrides[id] ?? (isLevantRegion(id) ? overrides.levant : undefined) ?? 'direct',
  ])) as RegionalStatuses;

export const REGION_INFO = {
  catalonia: { zh: '加泰罗尼亚', en: 'Catalonia', seats: 85, term: 60 },
  basque: { zh: '巴斯克', en: 'Basque Country', seats: 45, term: 48 },
  galicia: { zh: '加利西亚', en: 'Galicia', seats: 51, term: 36 },
  andalusia: { zh: '安达卢西亚', en: 'Andalusia', seats: 81, term: 48 },
} as const;

// Hypothetical chamber sizes for the forecast only. These regions have no election calendar.
const SIMULATED_SEATS = { valencia: 51, aragon: 39 } as const satisfies Partial<Record<MapRegionId, number>>;
export type ForecastRegionId = RegionId | keyof typeof SIMULATED_SEATS;
export const hasElectionForecast = (id: MapRegionId): id is ForecastRegionId =>
  hasRegionalPolitics(id) || id in SIMULATED_SEATS;
export const seatsFor = (id: ForecastRegionId) =>
  hasRegionalPolitics(id) ? REGION_INFO[id].seats : SIMULATED_SEATS[id];
export const majorityFor = (id: ForecastRegionId) => Math.floor(seatsFor(id) / 2) + 1;

// Local ballot identities never add columns to the national class support matrix.
export const LOCAL_AFFILIATIONS = {
  ORGA: { home: 'galicia', parent: 'IR' },
  DRV: { home: 'valencia', parent: 'AP' },
  PURA: { home: 'valencia', parent: 'PRR' },
} as const satisfies Record<string, { home: MapRegionId; parent: Party }>;
export type AffiliatedParty = keyof typeof LOCAL_AFFILIATIONS;
export type LocalParty = Party | AffiliatedParty | 'PG' | 'PSUC';
export type LocalStrategy = 'abstain' | 'support' | 'stand';
export type LocalTotals = Partial<Record<LocalParty, number>>;
export interface DistrictResult {
  zh: string;
  en: string;
  seats: LocalTotals;
}
export interface Assembly {
  elected: number;
  strategy: LocalStrategy | 'historical';
  seats: LocalTotals;
  votes: LocalTotals;
  districts?: DistrictResult[];
  government: LocalParty[];
  majority: boolean;
  promise: boolean;
  confidence?: boolean;
  assistanceUsed?: boolean;
}
export interface RegionState {
  stage: 'draft' | 'proposal' | 'referendum' | 'approved';
  petition?: 'proposal' | 'referendum' | 'vote' | 'compromise';
  strength: number;
  partnered: boolean;
  partnerFrom?: number;
  elaShortcut?: boolean;
  pendingMonths?: number;
  declinedAtSeats?: string;
  guarantee: boolean;
  compromise: boolean;
  dispute?: 'agreement' | 'direct';
  wartimeAction: boolean;
  provisional?: boolean;
  suspended?: boolean;
  suspensionReviewed?: boolean;
  psucRelation?: number;
  assembly?: Assembly;
  nextElection?: number;
  postponed?: boolean;
  rerun?: boolean;
  offerIndex?: number;
}

export const monthIndex = ({ year, month }: Pick<GameState, 'year' | 'month'>) => year * 12 + month - 1;

// Majority and minority mandates in each 1932 constituency. Barcelona city
// voted separately from the rest of the province. The last columns describe
// historical list strengths, used for relative district swing only.
export const CATALAN_DISTRICTS = [
  { zh: '巴塞罗那市', en: 'Barcelona city', majority: 19, minority: 5, erc: 41.8, lc: 24.2, other: 10.9 },
  { zh: '巴塞罗那省其余地区', en: 'Barcelona province', majority: 15, minority: 4, erc: 55.4, lc: 31.2, other: 0 },
  { zh: '赫罗纳', en: 'Girona', majority: 11, minority: 3, erc: 52.0, lc: 27.1, other: 6.1 },
  { zh: '莱里达', en: 'Lleida', majority: 11, minority: 3, erc: 54.1, lc: 40.1, other: 0 },
  { zh: '塔拉戈纳', en: 'Tarragona', majority: 11, minority: 3, erc: 36.2, lc: 30.6, other: 29.4 },
] as const;

const historicalAssembly = (): Assembly => ({
  elected: monthIndex({ year: 1932, month: 11 }), strategy: 'historical',
  seats: { ERC: 67, LC: 17, Other: 1 }, votes: { ERC: 47.1, LC: 29, Other: 23.9 },
  government: ['ERC'], majority: true, promise: false,
  districts: CATALAN_DISTRICTS.map(({ zh, en, majority, minority }, i) => ({
    zh, en, seats: i === 4 ? { ERC: majority, LC: 2, Other: 1 } : { ERC: majority, LC: minority },
  })),
});

export function createRegions(scenario: GameState['scenario']): Record<RegionId, RegionState> {
  const region = (strength: number, stage: RegionState['stage'] = 'draft'): RegionState => ({
    stage, strength, partnered: false, guarantee: false, compromise: false, wartimeAction: false,
  });
  const catalonia = region(3);
  if (scenario !== '1931') {
    catalonia.stage = 'approved';
    catalonia.assembly = historicalAssembly();
    catalonia.nextElection = catalonia.assembly.elected + REGION_INFO.catalonia.term;
  }
  return {
    catalonia, basque: region(1, scenario === '1931' ? 'draft' : 'referendum'),
    galicia: region(1, scenario === '1936' ? 'referendum' : scenario === '1933' ? 'proposal' : 'draft'),
    andalusia: region(2),
  };
}
