import type { GameEvent, GameState } from '../types';
import { localPartyName, reconcileGalicianAssembly } from './localParties';
import { isRepublicanPartyPresent } from '../politicalEligibility';
import { adjustFactionDissent } from '../utils/factionEffects';
import { atPeace, parliamentaryRepublic } from './autonomy';
import { localCandidate, localCoalitions, partyKeys, regionalElection, seatCount } from './elections';
import {
  REGION_IDS, REGION_INFO, majorityFor, monthIndex, type Assembly, type LocalParty, type LocalStrategy,
  type LocalTotals, type RegionId, type RegionState,
} from './model';

const localMeta = { category: 'politics', series: ['regional_parliaments'], tags: ['external', 'election'] } as const;
const meta = (flow: 'inline.root' | 'inline.node' | 'inline.leaf' | 'solo') =>
  ({ ...localMeta, flow, series: [...localMeta.series], tags: [...localMeta.tags] });

export const isRegionalEvent = (event: GameEvent | null) =>
  event?.meta?.series?.includes('regional_parliaments') ?? false;
const update = (state: GameState, id: RegionId, patch: Partial<RegionState>) => ({
  regions: { ...state.regions, [id]: { ...state.regions[id], ...patch } },
});
export const partyLabel = (state: GameState, party: LocalParty, zh: boolean) =>
  localPartyName(state, party, zh, true);

export function seatLine(state: GameState, seats: LocalTotals, zh: boolean) {
  return partyKeys(seats).sort((a, b) => seats[b] - seats[a])
    .map(p => partyLabel(state, p, zh) + ' ' + seats[p]).join(' · ');
}

const electionsEnabled = (state: GameState, id: RegionId) => atPeace(state)
  && parliamentaryRepublic(state) && state.domesticPolicy.political_rights >= 1
  && state.regionalStatuses[id] === 'autonomy' && !state.regions[id].suspended;

export const canVote = (state: GameState, id: RegionId) => electionsEnabled(state, id)
  && !state.governmentCrisis && !state.earlyElectionInProgress;

const ballotDue = (state: GameState, id: RegionId) => canVote(state, id)
  && !state.regions[id].postponed && state.regions[id].nextElection <= monthIndex(state);

const strategies: LocalStrategy[] = ['abstain', 'support', 'stand'];
const names = {
  abstain: ['坚持弃权', 'Abstain'],
  support: ['动员会员支持友好左翼', 'Campaign for the friendly left'],
  stand: ['由 PRRevS 独立参选', 'Run a PRRevS list'],
};
const issues: Record<RegionId, [string, string]> = {
  catalonia: ['佃农租约仲裁', 'arbitration for tenant farmers'],
  basque: ['工厂代表权', 'factory representation'],
  galicia: ['农渔联运', 'a joint freight tariff'],
  andalusia: ['雇农轮工', 'a fair hiring rota'],
};
const summary = (state: GameState, id: RegionId, strategy: LocalStrategy, zh: boolean) => {
  const result = regionalElection(state, id, strategy);
  const name = names[strategy][zh ? 0 : 1];
  if (!result.eligible) return name;
  const projection = seatLine(state, result.seats, zh);
  return name + ' · ' + projection;
};

function createElectionEvents(id: RegionId) {
  const info = REGION_INFO[id];
  const label = (zh: boolean) => zh ? info.zh : info.en;
  const request = (s: GameState, zh: boolean) => s.regions[id].dispute
    ? (zh ? '本届地方协助' : 'local assistance this term') : issues[id][zh ? 0 : 1];
  const resultText = (s: GameState, zh: boolean) => {
    const a = s.regions[id].assembly;
    if (!a) return zh ? '本届议会尚未就任。' : 'No assembly is seated.';
    const coalition = a.government.map(p => partyLabel(s, p, zh)).join(' + ');
    const count = seatCount(a.seats, a.government) + (a.confidence ? a.seats.PRRevS : 0);
    const status = a.majority
      ? (zh ? '组成多数政府。' : ' form a majority government.')
      : (zh ? '组成少数政府。' : ' form a minority government.');
    const pledge = a.promise ? (zh ? '工会取得书面承诺，可在地区事务中办理' + request(s, zh) + '。'
      : ' The unions secured ' + request(s, zh) + ' in writing.') : '';
    const retry = s.regions[id].rerun ? (zh ? '六个月后重新投票。' : ' A fresh ballot follows in six months.') : '';
    return seatLine(s, a.seats, zh) + (zh ? '。' : '. ') + coalition
      + (a.confidence ? (zh ? '获 PRRevS 信任票' : ' with PRRevS confidence votes') : '')
      + (zh ? '以 ' + count + ' 席' : ' (' + count + ' seats)') + status + pledge + retry;
  };
  const result: GameEvent = {
    id: 'regional_result_' + id, meta: meta('inline.leaf'), repeatable: true,
    title: label(false) + ' · The assembly meets', titleZh: label(true) + ' · 新议会开幕',
    description: s => resultText(s, false), descriptionZh: s => resultText(s, true),
    options: [{ text: 'Record the returns', textZh: '将选举结果记入档案', effect: () => ({}) }],
  };

  const decide = (s: GameState, strategy: LocalStrategy, accept = false): Partial<GameState> => {
    if (!ballotDue(s, id)) return {};
    const { votes, seats, districts, eligible, friends } = regionalElection(s, id, strategy);
    if (!eligible) return {};
    const region = s.regions[id];
    const coalitions = localCoalitions(s, id, seats);
    const index = region.offerIndex ?? 0;
    const offer = accept && strategy === 'stand' ? coalitions.offers[index] : undefined;
    const government = offer ?? coalitions.government;
    const majority = !!offer || coalitions.majority;
    const promise = majority && (!!offer || government[0] === 'PRRevS'
      || (strategy === 'support' && accept && government.includes(friends[index])));
    const rerun = !majority && !region.rerun;
    const now = monthIndex(s);
    const assembly: Assembly = {
      elected: now, seats, votes, districts, strategy, government, majority, promise, confidence: !!offer,
      assistanceUsed: region.rerun && region.assembly?.assistanceUsed,
    };
    const abstain = strategy === 'abstain';
    const dissent = abstain ? (region.strength >= 4 ? -2 : 0) : strategy === 'support' ? 4 : 6;
    return {
      ...update(s, id, {
        assembly, rerun, postponed: false, nextElection: now + (rerun ? 6 : info.term), offerIndex: undefined,
        strength: abstain ? Math.min(4, region.strength + 1) : region.strength, provisional: false,
      }),
      ...(!abstain ? { cntStanceAlwaysOpposed: false } : {}),
      factions: adjustFactionDissent(s.factions, 'Puristas', dissent),
      currentEvent: result,
    };
  };

  function talks(strategy: 'support' | 'stand') {
    const offers = (s: GameState) => {
      const poll = regionalElection(s, id, strategy);
      return strategy === 'support' ? poll.friends.map(p => [p]) : localCoalitions(s, id, poll.seats).offers;
    };
    const text = (s: GameState, zh: boolean) => {
      const choices = offers(s);
      const idx = s.regions[id].offerIndex ?? 0;
      const names = (choices[idx] ?? []).map(p => partyLabel(s, p, zh)).join(' + ');
      const ask = request(s, zh);
      const condition = strategy === 'support'
        ? (zh ? '只有签约方进入多数政府，承诺才会生效。助选分票仍按关系决定。'
          : 'The pledge only takes effect if the signatory joins the majority. Campaign votes still follow relations.')
        : (zh ? '我们的信任票足以让对方过半。' : 'Our votes can give them a majority.');
      return (idx + 1) + '/' + choices.length + ' · ' + names + (zh ? ' 愿意签下「' + ask + '」的承诺。'
        : ' will sign a pledge for ' + ask + '. ') + condition;
    };
    const negotiation: GameEvent = {
      id: 'regional_talks_' + id + '_' + strategy, meta: meta('inline.node'), repeatable: true,
      titleZh: label(true) + ' · 一纸承诺', title: label(false) + ' · A written pledge',
      description: s => text(s, false), descriptionZh: s => text(s, true),
      options: [
        { text: 'Sign the agreement', textZh: '接受这份协议', effect: s => decide(s, strategy, true) },
        {
          text: 'Hear the next offer', textZh: '听下一份提议',
          condition: s => offers(s).length > 1,
          unavailableSubtitleZh: () => '没有其他提议', unavailableSubtitle: () => 'No other offers',
          effect: s => ({
            ...update(s, id, { offerIndex: ((s.regions[id].offerIndex ?? 0) + 1) % offers(s).length }),
            currentEvent: negotiation,
          }),
        },
        { text: 'Proceed without an agreement', textZh: '不签协议，照常投票', effect: s => decide(s, strategy) },
      ],
    };
    return negotiation;
  }
  const support = talks('support');
  const stand = talks('stand');
  const forecast = (s: GameState, zh: boolean) => {
    const poll = regionalElection(s, id, 'abstain');
    const threshold = majorityFor(id);
    const rule = id === 'catalonia'
      ? (zh ? '五个选区分别选出多数和少数代表。' : 'Five districts return majority and minority representatives. ')
      : (zh ? '各名单按票数比例分席。' : 'Seats are allocated proportionally. ');
    return zh ? '议会共 ' + info.seats + ' 席，' + threshold + ' 席过半。' + rule
      + '可动员票源占当地民意的 ' + poll.mobilised.toFixed(1) + '%。下列席位为预估。'
      : info.seats + ' seats, ' + threshold + ' for a majority. ' + rule
      + 'Mobilisable support is ' + poll.mobilised.toFixed(1) + '%. Seat projections follow.';
  };
  const election: GameEvent = {
    id: 'regional_election_' + id, meta: meta('inline.root'), repeatable: true,
    title: label(false) + ' · Assembly election', titleZh: label(true) + ' · 议会选举',
    description: s => forecast(s, false), descriptionZh: s => forecast(s, true),
    options: strategies.map(strategy => ({
      text: s => summary(s, id, strategy, false), textZh: s => summary(s, id, strategy, true),
      subtitle: strategy === 'abstain' ? 'Build local organisation or ease Purist dissent.'
        : 'Ends the abstention achievement. Does not change the national election strategy.',
      subtitleZh: strategy === 'abstain' ? '组织力 +1，已达上限则纯粹派异议 −2。'
        : '中断「不要投票！」成就，全国选举策略不变。纯粹派异议 +' + (strategy === 'stand' ? 6 : 4),
      condition: s => strategy === 'abstain' || (ballotDue(s, id) && regionalElection(s, id, strategy).eligible),
      unavailableSubtitle: s => !s.cntVotingRate ? 'No members are willing to vote.' : strategy === 'stand'
        ? 'PRRevS must be formed, active and legal.' : 'Requires a friendly list and no PRRevS.',
      unavailableSubtitleZh: s => !s.cntVotingRate ? '尚无会员愿意投票。' : strategy === 'stand'
        ? 'PRRevS 须已成立、活跃且合法。' : '须有关系超过 40 的合格友党且尚未成立 PRRevS。',
      effect: s => {
        if (!ballotDue(s, id)) return {};
        const poll = regionalElection(s, id, strategy);
        if (!poll.eligible) return update(s, id, { nextElection: monthIndex(s) + 1 });
        if (strategy === 'support') return { currentEvent: support };
        if (strategy === 'stand' && localCoalitions(s, id, poll.seats).offers.length) return { currentEvent: stand };
        return decide(s, strategy);
      },
    })),
  };
  return { election, support, stand, result };
}

const catalog = Object.fromEntries(REGION_IDS.map(id => [id, createElectionEvents(id)])) as
  Record<RegionId, ReturnType<typeof createElectionEvents>>;

const suspension: GameEvent = {
  id: 'regional_catalonia_suspension', meta: meta('solo'),
  title: 'The Generalitat and Madrid', titleZh: '巴塞罗那与马德里',
  description: 'After the October confrontation, Madrid is considering suspending the Catalan assembly. Our delegates must respond.',
  descriptionZh: '十月冲突后，中央政府打算暂停加泰议会的职权。我们的代表必须表态。停权期间，议席保留，议会渠道关闭。',
  options: [
    { text: 'Accept the suspension', textZh: '接受停权，保留原有议席', effect: s => update(s, 'catalonia', { suspended: true }) },
    { text: 'Defend the assembly', textZh: '动员工会保住议会，花费 1 资源', condition: s => s.resources >= 1,
      effect: s => ({ resources: s.resources - 1 }) },
  ],
};
const restoration: GameEvent = {
  id: 'regional_catalonia_restoration', meta: meta('solo'),
  title: 'The Catalan chamber reopens', titleZh: '加泰议会复会',
  description: 'The deputies return to their former seats and resume the unfinished term.',
  descriptionZh: '议员回到原来的席位。上届议会继续履行剩余任期，工会可以重新递交申请。',
  options: [{ text: 'Resume the term', textZh: '恢复议会工作', effect: s => update(s, 'catalonia', { suspended: false }) }],
};

export const REGIONAL_ELECTION_EVENTS = [suspension, restoration,
  ...REGION_IDS.flatMap(id => Object.values(catalog[id]))];

function queue(s: GameState, event: GameEvent): GameState {
  if (s.currentEvent?.id === event.id || s.pendingEvents.some(e => e.id === event.id)) return s;
  return { ...s, phase: 'event', actionsLeft: 0,
    pendingEvents: [...s.pendingEvents, { ...event, date: { year: s.year, month: s.month } }] };
}

function withPSUC(s: GameState): GameState {
  if (monthIndex(s) < 1936 * 12 + 6 || s.regions.catalonia.psucRelation !== undefined
    || s.superEvent === 'spanish_civil_war' || s.currentEvent?.meta?.series?.includes('civil_war_setup')
    || !isRepublicanPartyPresent(s, 'PCE') || !isRepublicanPartyPresent(s, 'PSOE')) return s;
  return { ...s, ...update(s, 'catalonia', { psucRelation: s.partyRelations.PCE }) };
}

// Only open local ballots after national business is settled. Multiple
// autonomous regions can vote in the same month without replacing one another.
function queueBallots(s: GameState): GameState {
  if (s.currentEvent || s.pendingEvents.some(e => !isRegionalEvent(e)) || s.superEvent) return s;
  for (const id of REGION_IDS) {
    if (ballotDue(s, id) && regionalElection(s, id, 'abstain').eligible) s = queue(s, catalog[id].election);
  }
  return s;
}

export function advanceRegionalElections(state: GameState): GameState {
  let s = withPSUC(reconcileGalicianAssembly(state));
  const now = monthIndex(s);
  const cat = s.regions.catalonia;
  if (now === 1934 * 12 + 9 && cat.assembly?.government.includes('ERC')
    && (s.rulingCoalition === 'ceda_radical' || s.government.type === 'Radical-CEDA Coalition')) {
    s = { ...s, ...update(s, 'catalonia', { suspensionReviewed: true }) };
  }
  if (now === 1935 * 12 && cat.suspensionReviewed && s.regionalStatuses.catalonia === 'autonomy'
    && !cat.suspended && atPeace(s)) s = queue(s, suspension);
  if (cat.suspended && now >= 1936 * 12 + 1 && atPeace(s) && !s.governmentCrisis
    && (s.rulingCoalition === 'popular_front' || now > 1936 * 12 + 1)) s = queue(s, restoration);
  for (const id of REGION_IDS) {
    const r = s.regions[id];
    if (s.regionalStatuses[id] !== 'autonomy') continue;
    const patch: Partial<RegionState> = {};
    if (r.nextElection === undefined) patch.nextElection = now + 2;
    // A national election or cabinet crisis can close in this same month.
    // Only a suspension of the franchise requires a fresh campaign month.
    if (!electionsEnabled(s, id) && r.nextElection <= now) patch.postponed = true;
    if (electionsEnabled(s, id) && r.postponed) {
      patch.postponed = false;
      patch.nextElection = now + 1;
    }
    const a = r.assembly;
    if (a && canVote(s, id) && (a.government.some(p => !localCandidate(s, id, p))
      || (a.confidence && !localCandidate(s, id, 'PRRevS')))) {
      const { government, majority } = localCoalitions(s, id, a.seats);
      patch.assembly = { ...a, government, majority, promise: false, confidence: false };
    }
    if (Object.keys(patch).length) s = { ...s, ...update(s, id, patch) };
  }
  return queueBallots(s);
}

export function afterRegionalChange(before: GameState, state: GameState): GameState {
  if (before === state || state.isGameOver || !state.regions) return state;
  let s = reconcileGalicianAssembly(state);
  for (const id of REGION_IDS) {
    if (before.regionalStatuses[id] === s.regionalStatuses[id]) continue;
    const active = s.regionalStatuses[id] === 'autonomy';
    s = { ...s, ...update(s, id, active
      ? { stage: 'approved', nextElection: s.regions[id].nextElection ?? monthIndex(s) + 2 }
      : { stage: 'draft', nextElection: undefined, assembly: undefined, postponed: false }) };
  }
  if (!s.currentEvent && before.currentEvent?.meta?.series?.includes('civil_war_setup')) s = withPSUC(s);
  if (!s.currentEvent && before.phase === 'event' && !s.pendingEvents.length) return queueBallots(s);
  return s;
}
