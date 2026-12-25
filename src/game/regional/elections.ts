import { CLASS_INFO } from '../constants';
import { PARTY_IDS, weightedPartySupport } from '../parties';
import { isRepublicanPartyPresent } from '../politicalEligibility';
import { isOrganizationEstablished } from '../organizations';
import type { GameState, SocialClass } from '../types';
import { largestRemainder } from '../utils/apportionment';
import { affiliates, hasGalicianParty, localListFor, nationalPartyFor, PG_SHARE } from './localParties';
import {
  CATALAN_DISTRICTS, LOCAL_AFFILIATIONS, seatsFor, majorityFor, type DistrictResult, type ForecastRegionId, type LocalParty,
  type LocalStrategy, type LocalTotals, type RegionId, type MapRegionId,
} from './model';

const CLASSES: SocialClass[] = [
  'Obreros', 'Braceros', 'Labradores', 'Latifundistas',
  'PequenaBurguesia', 'Intelectuales', 'Burguesia', 'Clero',
];
const CLASS_FACTORS: Record<MapRegionId, number[]> = {
  catalonia: [1.6, .4, .75, .5, 1.25, 1.4, 1.8, .75],
  basque: [1.45, .2, 1.3, .5, 1, 1.2, 2, 1.4],
  galicia: [.65, .4, 2.7, .5, 1, 1, .8, 1.5],
  andalusia: [.6, 1.6, .8, 3, .85, .8, .8, .75],
  // Provisional balance values for regions without ballots, in CLASSES order.
  asturias: [1.85, .35, .85, .3, 1, .9, 1.15, 1],
  aragon: [.95, .85, 1.6, .9, 1, .85, .85, 1.1],
  navarra: [.55, .65, 2.2, 1.1, .95, .8, .85, 1.8],
  extremadura: [.4, 1.85, .8, 3, .65, .6, .5, .9],
  canaries: [.9, 1.25, 1.05, 1, 1.15, .75, .9, .9],
  valencia: [1.05, .95, 1.25, .65, 1.15, 1, 1.1, .8],
  murcia: [.95, 1.4, 1.05, 1.25, .9, .8, .9, 1],
  balearic: [.85, .75, 1.5, .8, 1.3, .9, 1.15, 1.25],
  center: [1, .9, 1.1, 1.05, 1.1, 1.35, 1.05, 1.15],
};

type PoliticalForce = LocalParty | 'CNT_FAI';
type Support = Partial<Record<PoliticalForce, number>>;
export const PARTY_FACTORS: Record<MapRegionId, Support> = {
  catalonia: { ERC: 3.05, LC: 15.75, PSUC: 1.10, CNT_FAI: 1.5 },
  basque: { PNV: 18 },
  galicia: { ORGA: 1.3, IR: 1.3, PG: 1, PRR: 1.15 },
  andalusia: { CNT_FAI: 1.25, PSOE: 1.1 },
  asturias: { PSOE: 1.4, PCE: 1.25 },
  aragon: { CNT_FAI: 1.35 },
  navarra: { CT: 5, AP: 1.25 },
  extremadura: { PSOE: 1.2 },
  canaries: { PRR: 1.1 },
  valencia: { CNT_FAI: 1.2, DRV: 1.2, PURA: 1.2 },
  murcia: { PSOE: 1.25, IR: 1.1 },
  balearic: { AP: 1.25, PRR: 1.05 },
  center: { AP: 1.15, IR: 1.1 },
};

// Keep a replacement list next to its parent in tie breaks and ongoing negotiations.
const PARTY_ORDER: LocalParty[] = [
  ...PARTY_IDS.flatMap<LocalParty>(p => [p, ...affiliates.filter(a => LOCAL_AFFILIATIONS[a].parent === p)]),
  'PG', 'PSUC',
];
const total = (numbers: Support) => Object.values(numbers).reduce((a, b) => a + b, 0);

// Geography applies before the poll denominator is formed. National parties
// sitting out a particular election still retain their local supporters.
const PARTY_HOME: Partial<Record<LocalParty, MapRegionId>> = {
  ERC: 'catalonia', LC: 'catalonia', PSUC: 'catalonia', PNV: 'basque', PG: 'galicia',
  ...Object.fromEntries(affiliates.map(p => [p, LOCAL_AFFILIATIONS[p].home])),
};
const presentInRegion = (id: MapRegionId, p: LocalParty) => !PARTY_HOME[p] || PARTY_HOME[p] === id;

export function localCandidate(state: GameState, id: MapRegionId, p: LocalParty): boolean {
  if (!presentInRegion(id, p)) return false;
  if (p === 'PG') return hasGalicianParty(state);
  if (p === 'PSUC') return state.regions.catalonia.psucRelation !== undefined
    && isRepublicanPartyPresent(state, 'PCE');
  if (id === 'catalonia' && ['PRR', 'IR', 'PCE', 'PSOE'].includes(p)) return false;
  const parent = nationalPartyFor(p);
  return !!parent && parent !== 'FET' && localListFor(state, id, parent) === p
    && isRepublicanPartyPresent(state, parent);
}

export function regionalPoll(state: GameState, id: MapRegionId) {
  const mass = CLASSES.map((c, i) => CLASS_INFO[c].pop * CLASS_FACTORS[id][i]);
  const sum = mass.reduce((a, b) => a + b, 0);
  const weights = Object.fromEntries(CLASSES.map((c, i) => [c, mass[i] / sum])) as Record<SocialClass, number>;
  const source: Support = { CNT_FAI: weightedPartySupport(state, 'CNT_FAI', weights) };
  const base: Support = { ...source };
  for (const p of PARTY_IDS) {
    if (p === 'PRRevS' || !presentInRegion(id, p)) continue;
    source[p] = weightedPartySupport(state, p, weights);
    base[localListFor(state, id, p)] = source[p];
  }
  if (id === 'galicia' && hasGalicianParty(state)) {
    base.PG = source.Other * PG_SHARE;
    base.Other = source.Other - base.PG;
  }
  if (id === 'catalonia') {
    base.ERC = base.ERC + base.IR;
    delete base.IR;
    if (state.regions[id].psucRelation !== undefined) {
      base.PSUC = base.PCE + base.PSOE;
      delete base.PCE;
      delete base.PSOE;
    }
  }
  const scores: Support = {};
  for (const p of Object.keys(base) as PoliticalForce[]) {
    scores[p] = Math.max(0, base[p]) * (PARTY_FACTORS[id][p] ?? 1);
  }
  const denominator = total(scores);
  const support: Support = {};
  if (denominator > 0 && Number.isFinite(denominator)) {
    for (const p of Object.keys(scores) as PoliticalForce[]) support[p] = 100 * scores[p] / denominator;
  }
  const factors = Object.fromEntries(CLASSES.map((c, i) => [c, CLASS_FACTORS[id][i]]));
  return { weights, factors, source, base, support };
}

export const partyKeys = (totals: LocalTotals) => PARTY_ORDER.filter(p => (totals[p] ?? 0) > 0);
export const seatCount = (seats: LocalTotals, members: LocalParty[]) =>
  members.reduce((sum, p) => sum + (seats[p] ?? 0), 0);

// List-level approximation of limited voting. The 1932 constituency returns
// (historiaelectoral.com/e1932.html) provide local deviations, not fixed winners.
// The residual list is a proxy for the local third list, not a national party.
export function catalanSeats(votes: LocalTotals): { seats: LocalTotals; districts: DistrictResult[] } {
  const seats: LocalTotals = {};
  const districts: DistrictResult[] = [];
  const parties = partyKeys(votes);
  if (!parties.length) return { seats, districts };
  for (const district of CATALAN_DISTRICTS) {
    const local: LocalTotals = { ...votes };
    if (local.ERC) local.ERC *= district.erc / 47.1;
    if (local.LC) local.LC *= district.lc / 29;
    // In the baseline poll Other has about 9.1% of valid votes. Keep a
    // small local presence even where the third ticket did not stand in 1932.
    if (local.Other) local.Other *= Math.max(0.25, district.other / 9.1);
    const [first, ...rest] = [...parties].sort((a, b) => local[b] - local[a]);
    const allocated: LocalTotals = { [first]: district.majority };
    if (!rest.length) allocated[first] += district.minority;
    else {
      // A close contest for minority seats can return members of several
      // lists. Use the same largest-remainder tie break as the Cortes.
      const contenders: LocalTotals = {};
      for (const p of rest) if (local[p] >= .9 * local[rest[0]]) contenders[p] = local[p];
      Object.assign(allocated, largestRemainder(contenders, district.minority));
    }
    for (const p of partyKeys(allocated)) seats[p] = (seats[p] ?? 0) + allocated[p];
    districts.push({ zh: district.zh, en: district.en, seats: allocated });
  }
  return { seats, districts };
}

export function localPartyRelation(state: GameState, p: LocalParty) {
  if (p === 'PSUC') return state.regions.catalonia.psucRelation ?? 0;
  const parent = nationalPartyFor(p);
  return parent ? state.partyRelations[parent] ?? 0 : 0;
}

export function regionalElection(state: GameState, id: ForecastRegionId, strategy: LocalStrategy) {
  const poll = regionalPoll(state, id);
  const votes: LocalTotals = {};
  const friends: LocalParty[] = [];
  const relation = (p: LocalParty) => localPartyRelation(state, p);
  const mobilised = (poll.support.CNT_FAI ?? 0) * Math.max(0, Math.min(100, state.cntVotingRate ?? 0)) / 100;
  const formed = isOrganizationEstablished(state, 'PRRevS');
  for (const p of PARTY_ORDER) {
    if (!localCandidate(state, id, p)) continue;
    votes[p] = poll.support[p] ?? 0;
    if (['PSOE', 'PCE', 'IR', 'ORGA', 'UR', 'POUM', 'PS', 'ERC', 'PSUC'].includes(p) && relation(p) > 40) {
      friends.push(p);
    }
  }
  const canSupport = !formed && mobilised > 0 && friends.length > 0;
  const canStand = formed && mobilised > 0 && localCandidate(state, id, 'PRRevS');
  if (strategy === 'support' && canSupport) {
    const sum = friends.reduce((v, p) => v + relation(p), 0);
    for (const p of friends) votes[p] += mobilised * relation(p) / sum;
  }
  if (strategy === 'stand' && canStand) votes.PRRevS = mobilised;
  const valid = total(votes);
  const eligible = valid > 0 && Number.isFinite(valid)
    && (strategy === 'abstain' || (strategy === 'support' ? canSupport : canStand));
  const result = id === 'catalonia' ? catalanSeats(votes)
    : { seats: largestRemainder(votes, seatsFor(id)), districts: undefined };
  for (const p of partyKeys(votes)) votes[p] = 100 * votes[p] / valid;
  return { ...result, votes, eligible, friends, mobilised, poll };
}

const LOCAL: Record<RegionId, LocalParty[][]> = {
  catalonia: [['ERC', 'UR'], ['LC', 'AP'], ['ERC', 'PSUC'], ['ERC', 'UR', 'PSUC'], ['PSUC', 'PS', 'POUM']],
  basque: [['PNV', 'IR', 'PSOE'], ['PNV', 'PRR', 'DLR']],
  galicia: [
    ['IR', 'UR', 'PRR'], ['IR', 'UR', 'PSOE'], ['IR', 'PSOE', 'PG'],
    ['IR', 'UR', 'PG'], ['IR', 'UR', 'PSOE', 'PG'],
  ],
  andalusia: [['PSOE', 'PCE', 'IR', 'UR'], ['PSOE', 'IR', 'UR']],
};
const COMMON: LocalParty[][] = [
  ['PSOE', 'IR', 'UR'], ['PSOE', 'PCE', 'IR'], ['PSOE', 'PCE', 'PS', 'POUM'],
  ['AP', 'PRR', 'DLR'], ['AP', 'CT', 'RE', 'FE'],
];

export function localCoalitions(state: GameState, id: RegionId, seats: LocalTotals) {
  const valid = (p: LocalParty) => seats[p] > 0 && localCandidate(state, id, p);
  const ranked = partyKeys(seats).filter(valid).sort((a, b) => seats[b] - seats[a]);
  const threshold = majorityFor(id);
  if (ranked.length && seats[ranked[0]] >= threshold) {
    return { government: [ranked[0]], majority: true, offers: [] as LocalParty[][] };
  }
  const lists = (groups: LocalParty[][]) => groups.map(group => group.map(p => localListFor(state, id, p)));
  const combos = lists([...LOCAL[id], ...COMMON]).filter(group => group.every(valid))
    .map(group => [...group].sort((a, b) => seats[b] - seats[a]));
  const majority = combos.filter(group => seatCount(seats, group) >= threshold)
    .sort((a, b) => a.length - b.length || seatCount(seats, b) - seatCount(seats, a));
  const offers: LocalParty[][] = [];
  if (valid('PRRevS')) {
    const allowed = lists([...LOCAL[id].filter(g => !g.includes('LC')), ...COMMON.slice(0, 3)]);
    const candidates = [...combos, ...ranked.map(p => [p])];
    for (const group of candidates) {
      if (!allowed.some(list => group.every(p => list.includes(p)))) continue;
      const count = seatCount(seats, group);
      if (count < threshold && count + seats.PRRevS >= threshold) offers.push(group);
    }
  }
  return { government: majority[0] ?? ranked.slice(0, 1), majority: !!majority.length, offers };
}
