import type { GameEvent, GameState, Party } from '../types';
import { getEffectiveCortes, isRepublicanPartyPresent } from '../politicalEligibility';
import { getDueGeneralElectionKind, hasSeatedCortes } from '../rules/electionSchedule';
import { changeLaws } from '../rules/lawChange';
import { isSpanishCivilWarOngoing } from '../rules/wartimeCoalition';
import { adjustFactionDissent, getCortesSeatTotal, isAtOrAfter, isEventAlreadyQueued } from '../utils';
import { isOrganizationActive } from '../organizations';
import { MapFaction } from '../../map/types_map';
import { PROVINCE_REGIONS } from '../../map/map_constants';
import { monthIndex, REGION_IDS, REGION_INFO } from './model';
import { hasGalicianParty } from './localParties';
import type { RegionId, RegionState } from './model';

export const republicanProvinces = (state: GameState, id: RegionId): string[] =>
  Object.keys(state.provinces ?? {}).filter(key =>
    PROVINCE_REGIONS[key]?.group === id && state.provinces[key]?.owner === MapFaction.REPUBLICAN);

export const parliamentaryRepublic = (state: GameState) => !state.polity
  || state.polity.type === 'parliamentary_republic' || state.polity.type === 'federal_republic';

export const atPeace = (state: GameState) => !state.activeWar && state.civilWarStatus !== 'ongoing'
  && state.superEvent !== 'spanish_civil_war' && !state.isGameOver;

export const canReviewStatutes = (state: GameState) => atPeace(state) && parliamentaryRepublic(state)
  && !!state.cortes && hasSeatedCortes(state) && !getDueGeneralElectionKind(state);

/** Vacancies do not lower the legal threshold. The Constituent Cortes still had 470 seats in early 1933. */
export function getStatuteVotes(state: GameState, id: RegionId) {
  const seats = getEffectiveCortes(state);
  const supporting: Party[] = ['ERC', 'PNV', 'IR', 'UR', 'PSOE', 'PS', 'PRRevS'];
  if (id === 'catalonia') supporting.push('LC');
  const regular = supporting.reduce((sum, party) => sum + (seats[party] ?? 0), 0);
  const chamber = getCortesSeatTotal(state.generalElectionSchedule?.lastElectionAt ?? state);
  return {
    regular,
    compromise: regular + (seats.PRR ?? 0) + (seats.DLR ?? 0),
    required: Math.floor(chamber / 2) + 1,
  };
}

export function partnerActive(state: GameState, id: RegionId): boolean {
  switch (id) {
    case 'catalonia': return isOrganizationActive(state, 'UNIO_RABASSAIRES') && isRepublicanPartyPresent(state, 'ERC');
    case 'basque': return isOrganizationActive(state, 'ELA') && isRepublicanPartyPresent(state, 'PNV');
    case 'galicia': return hasGalicianParty(state);
    case 'andalusia': return isOrganizationActive(state, 'FNTT') && isRepublicanPartyPresent(state, 'PSOE');
  }
}

export const partnershipReady = (state: GameState, id: RegionId) => {
  const region = state.regions[id];
  return region.partnered && (region.partnerFrom ?? 0) <= monthIndex(state) && partnerActive(state, id);
};

/** Historical and negotiated statutes share a single settlement, including the Catalan language reform. */
export function grantAutonomy(state: GameState, id: RegionId, compromise = false): Partial<GameState> {
  const region = state.regions[id];
  if (state.regionalStatuses[id] !== 'direct' || region.stage === 'approved') return {};
  const provisional = id === 'basque' && isSpanishCivilWarOngoing(state) && !region.assembly;
  const updated: RegionState = {
    ...region, stage: 'approved', petition: undefined, declinedAtSeats: undefined, pendingMonths: 0,
    compromise, provisional, nextElection: region.assembly ? region.nextElection : monthIndex(state) + 2,
  };
  return {
    regionalStatuses: { ...state.regionalStatuses, [id]: 'autonomy' },
    regions: { ...state.regions, [id]: updated },
    ...(compromise ? { factions: adjustFactionDissent(state.factions, 'Puristas', 3) } : {}),
    ...(id === 'catalonia' ? {
      partyRelations: { ...state.partyRelations, ERC: Math.min(100, (state.partyRelations.ERC ?? 0) + 15) },
      domesticPolicy: { ...state.domesticPolicy, ...changeLaws(state, { language_policy: 'up' }) },
    } : {}),
  };
}

const statuteMeta = { category: 'politics' as const, flow: 'solo' as const, series: ['regional_statutes'], tags: ['external', 'law'] };
const acknowledge = { text: 'Notify the local unions.', textZh: '把消息送到各地方工会。', effect: () => ({}) };

const wartimeBasqueStatute: GameEvent = {
  id: 'regional_basque_wartime_statute',
  meta: statuteMeta,
  title: 'The Basque Statute of Autonomy',
  titleZh: '巴斯克自治法生效',
  description: state => 'The Cortes has approved autonomy for Álava, Guipúzcoa and Vizcaya. ' + (
    !republicanProvinces(state, 'basque').length
      ? 'None of the three provinces is in Republican hands. The statute cannot be put into effect locally.'
      : isRepublicanPartyPresent(state, 'PNV')
        ? 'Municipal councillors in Republican territory have chosen José Antonio Aguirre to lead a provisional government. Direct elections must wait.'
        : 'Local councils have opened a liaison office. Without the PNV they cannot sign a joint industrial agreement.'),
  descriptionZh: state => '国会批准阿拉瓦、吉普斯夸和比斯开三省自治。' + (
    !republicanProvinces(state, 'basque').length
      ? '三省都已失守。章程虽已生效，政府却无法就地施政。'
      : isRepublicanPartyPresent(state, 'PNV')
        ? '共和国控制区内的市镇议员推选何塞·安东尼奥·阿吉雷领导临时政府，议会直选留待战后。'
        : '各市镇设立了临时联络处。巴斯克民族主义党已退出，联络处无权签署联合调度协议。'),
  options: [acknowledge],
};

function statuteEvents(id: RegionId) {
  const { en, zh } = REGION_INFO[id];
  const referendum: GameEvent = {
    id: `regional_${id}_referendum`,
    meta: statuteMeta,
    title: `${en} votes for autonomy`,
    titleZh: `${zh}自治公决通过`,
    description: state => state.regions[id].petition
      ? 'The municipalities have certified the vote. The petition can come before the Cortes next month. No further card is needed.'
      : 'The municipalities have certified the vote. Until the Cortes approves the statute, the central government remains in charge.',
    descriptionZh: state => state.regions[id].petition
      ? '市镇代表已核准公决结果。国会最快下月审议这份提案，无需再次出牌。'
      : '市镇代表已核准公决结果。国会批准章程之前，当地仍由中央直辖。',
    options: [acknowledge],
  };
  const approved: GameEvent = {
    id: `regional_${id}_statute`,
    meta: statuteMeta,
    title: `Autonomy for ${en}`,
    titleZh: `${zh}自治章程生效`,
    description: state => 'The Cortes has approved the statute. The first election is scheduled in two months. '
      + (state.regions[id].compromise ? 'Madrid retains policing. Purist dissent +3. The first settlement through the assembly costs 1 extra resource.' : '')
      + (id === 'catalonia' ? ' ERC relations +15. Language policy +1 level.' : ''),
    descriptionZh: state => '国会已批准章程，首届议会选举定于两个月后举行。'
      + (state.regions[id].compromise ? '中央保留治安权。纯粹派异议 +3，首次通过议会解决争议多花 1 资源。' : '')
      + (id === 'catalonia' ? 'ERC 关系 +15，语言政策提升 1 级。' : ''),
    options: [acknowledge],
  };
  const canAccept = (state: GameState) => {
    const votes = getStatuteVotes(state, id);
    return state.regionalStatuses[id] === 'direct' && state.regions[id].stage === 'referendum'
      && canReviewStatutes(state) && votes.compromise >= votes.required;
  };
  const bargain: GameEvent = {
    id: `regional_${id}_police_compromise`,
    meta: statuteMeta,
    title: `${en} · Who commands the police?`,
    titleZh: `${zh} · 谁指挥警察？`,
    description: state => {
      const votes = getStatuteVotes(state, id);
      return `The bill has ${votes.regular} of the ${votes.required} votes it needs. PRR and DLR offer to raise that to ${votes.compromise} if Madrid keeps control of policing.`;
    },
    descriptionZh: state => {
      const votes = getStatuteVotes(state, id);
      return `原案获得 ${votes.regular} 席支持，需要 ${votes.required} 席。PRR 和 DLR 愿意把赞成票增至 ${votes.compromise} 席，条件是由中央保留治安权。`;
    },
    options: [
      {
        text: 'Accept the reservation and pass the statute.',
        textZh: '接受治安保留条款，通过自治章程。',
        subtitle: 'Purist dissent +3. Settling the dispute through the assembly costs 1 extra resource.',
        subtitleZh: '纯粹派异议 +3。通过议会解决当地争议多花 1 资源。',
        condition: canAccept,
        unavailableSubtitle: () => 'The Cortes can no longer pass this bill.',
        unavailableSubtitleZh: () => '本届国会目前无法通过妥协案。',
        effect: state => canAccept(state) ? grantAutonomy(state, id, true) : {},
      },
      {
        text: 'Leave the bill on the table.',
        textZh: '保留原案，等待复议。',
        subtitle: 'Reconsider when parliamentary support changes.',
        subtitleZh: '国会支持票发生变化后重新审议。',
        effect: state => ({
          regions: { ...state.regions, [id]: { ...state.regions[id], declinedAtSeats: voteKey(state, id) } },
        }),
      },
    ],
  };
  return { referendum, approved, bargain };
}

const events = {
  catalonia: statuteEvents('catalonia'), basque: statuteEvents('basque'),
  galicia: statuteEvents('galicia'), andalusia: statuteEvents('andalusia'),
};
export const AUTONOMY_EVENTS: GameEvent[] = [wartimeBasqueStatute, ...REGION_IDS.flatMap(id => Object.values(events[id]))];

function voteKey(state: GameState, id: RegionId) {
  const { regular, compromise, required } = getStatuteVotes(state, id);
  return `${regular}/${compromise}/${required}`;
}

function queue(state: GameState, event: GameEvent): GameState {
  if (isEventAlreadyQueued(event, state.pendingEvents, state.currentEvent)) return state;
  return {
    ...state,
    pendingEvents: [...state.pendingEvents, { ...event, date: { year: state.year, month: state.month } }],
  };
}

function canMobilize(state: GameState, id: RegionId): boolean {
  const region = state.regions[id];
  switch (id) {
    case 'basque': return region.strength >= 3 || partnershipReady(state, id);
    case 'galicia': return region.strength >= 3 || (region.strength >= 1 && partnershipReady(state, id));
    case 'andalusia': return region.guarantee ? region.strength >= 4
      : region.strength >= 2 && partnershipReady(state, id);
    default: return true;
  }
}

/** One step per region per month. Historic referendums alone do not put a bill on the Cortes agenda. */
function advanceStatute(state: GameState, id: RegionId): GameState {
  const region = state.regions[id];
  if (state.regionalStatuses[id] !== 'direct' || region.suspended || region.stage === 'approved') return state;
  const patch = (change: Partial<RegionState>): GameState => ({
    ...state, regions: { ...state.regions, [id]: { ...region, ...change } },
  });
  if (id === 'basque' && isSpanishCivilWarOngoing(state) && state.civilWarSetupCompletedAt
    && isAtOrAfter(state, 1936, 10) && state.cortes && region.stage === 'referendum') {
    return queue({ ...state, ...grantAutonomy(state, id) }, wartimeBasqueStatute);
  }
  if (!atPeace(state) || state.governmentCrisis || state.earlyElectionInProgress) return state;
  if (region.stage === 'referendum') {
    if (!canReviewStatutes(state)) return state;
    const waiting = patch({ pendingMonths: (region.pendingMonths ?? 0) + 1 });
    if (!region.petition) return waiting;
    const votes = getStatuteVotes(state, id);
    const needsCompromise = votes.regular < votes.required;
    if (votes.compromise < votes.required) return waiting;
    if (needsCompromise && region.petition !== 'compromise') {
      return region.declinedAtSeats === voteKey(state, id) ? waiting : queue(waiting, events[id].bargain);
    }
    return queue({ ...state, ...grantAutonomy(state, id, needsCompromise) }, events[id].approved);
  }
  if (id === 'galicia' && region.stage === 'draft' && isAtOrAfter(state, 1932, 12)) {
    return patch({ stage: 'proposal' });
  }
  const historic = (id === 'catalonia' && isAtOrAfter(state, 1931, 8))
    || (id === 'basque' && isAtOrAfter(state, 1933, 11))
    || (id === 'galicia' && isAtOrAfter(state, 1936, 6));
  if (historic || (region.petition === 'referendum' && canMobilize(state, id))) {
    return queue(patch({ stage: 'referendum', petition: region.petition ? 'vote' : undefined, pendingMonths: 0 }), events[id].referendum);
  }
  return state;
}

export function advanceAutonomy(state: GameState): GameState {
  if (!state.regions || !parliamentaryRepublic(state) || state.isGameOver) return state;
  return REGION_IDS.reduce(advanceStatute, state);
}
