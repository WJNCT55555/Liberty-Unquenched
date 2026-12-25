import { PARTY_COLORS } from '../parties';
import { getPartyName } from '../partyNames';
import type { GameState, Party } from '../types';
import { isAtOrAfter, type YearMonth } from '../utils/eventTrigger';
import {
  LOCAL_AFFILIATIONS, type AffiliatedParty, type LocalParty, type LocalTotals, type MapRegionId,
} from './model';

// Split the existing Other vote before applying multipliers. This is a balance setting.
export const PG_SHARE = 0.60;
export const hasGalicianParty = (date: YearMonth) => isAtOrAfter(date, 1931, 12);
export const affiliates = Object.keys(LOCAL_AFFILIATIONS) as AffiliatedParty[];
const affiliated = (p: LocalParty): p is AffiliatedParty => p in LOCAL_AFFILIATIONS;

/** The parent supplies eligibility and relations. PG has no national parent. */
export function nationalPartyFor(p: LocalParty): Party | undefined {
  if (p === 'PG' || p === 'PSUC') return undefined;
  return affiliated(p) ? LOCAL_AFFILIATIONS[p].parent : p;
}

export function localListFor(state: GameState, id: MapRegionId, p: LocalParty): LocalParty {
  return affiliates.find(list => {
    const { home, parent } = LOCAL_AFFILIATIONS[list];
    return id === home && p === parent && !(list === 'ORGA' && state.ir_formed);
  }) ?? p;
}

export function localPartyName(state: GameState, p: LocalParty, zh: boolean, short = false): string {
  switch (p) {
    case 'ORGA':
      if (state.ir_formed) return getPartyName(state, 'IR', zh, short);
      if (isAtOrAfter(state, 1932, 10)) {
        return short ? 'PRG' : zh ? '加利西亚共和党（PRG）' : 'Galician Republican Party (PRG)';
      }
      return short ? 'ORGA' : zh ? '加利西亚自治共和组织（ORGA）' : 'Autonomous Galician Republican Organization (ORGA)';
    case 'PG':
      return short ? 'PG' : zh ? '加利西亚主义党（PG）' : 'Galicianist Party (PG)';
    case 'DRV': {
      const name = short ? 'DRV' : zh ? '瓦伦西亚地区右翼' : 'Valencian Regional Right';
      return state.ceda_formed ? name + (zh ? '（CEDA）' : ' (CEDA)') : name;
    }
    case 'PURA':
      return (short ? 'PURA' : zh ? '自治共和联盟党' : 'Autonomist Republican Union Party')
        + (zh ? '（PRR）' : ' (PRR)');
    case 'PSUC':
      return short ? 'PSUC' : zh ? '加泰罗尼亚统一社会党' : 'Unified Socialist Party of Catalonia';
    default:
      return getPartyName(state, p, zh, short);
  }
}

export function localPartyColor(p: LocalParty | 'CNT_FAI'): string {
  if (p === 'PG') return '#2589ac';
  if (p === 'PSUC') return '#a41928';
  return PARTY_COLORS[p !== 'CNT_FAI' && affiliated(p) ? LOCAL_AFFILIATIONS[p].parent : p] || '#746c5a';
}

/** A merger or legacy save may change the name on a mandate, never its holder's seat count.
 * Existing Other seats stay with their elected list until a new ballot can return PG. */
export function reconcileGalicianAssembly(state: GameState): GameState {
  const region = state.regions?.galicia;
  const a = region?.assembly;
  if (!a) return state;
  const from = state.ir_formed ? 'ORGA' : 'IR';
  const to = state.ir_formed ? 'IR' : 'ORGA';
  if (!(from in a.seats) && !(from in a.votes) && !a.government.includes(from)) return state;
  const transfer = (values: LocalTotals): LocalTotals => {
    if (!(from in values)) return values;
    const copy = { ...values, [to]: (values[to] ?? 0) + values[from] };
    delete copy[from];
    return copy;
  };
  const government = [...new Set(a.government.map(p => p === from ? to : p))];
  const assembly = { ...a, government, seats: transfer(a.seats), votes: transfer(a.votes) };
  return { ...state, regions: { ...state.regions, galicia: { ...region, assembly } } };
}
