import type { GameState } from '../types';
import { economyWarEffortJournal as coordination } from '../journal/economy_war_effort';
import { economyRevolutionaryWarJournal as conversion } from '../journal/economy_revolutionary_war';
import { economyWarEffortVictory } from '../events/economy/war_effort_victory';
import { economyRevolutionaryWarVictory } from '../events/economy/revolutionary_war_victory';
import { economyWarEffortConceded, economyRevolutionaryWarConceded } from '../events/economy/wartime_conceded';
import { queueJournalOutcomeEvent } from './journalEvents';
import { monthIndex, WARTIME_COALITION_ID } from './wartimeCoalition';

/**
 * 战时经济路线的编排层判定（docs/经济改造方案.md §4.3②）。
 *
 * 两条战时经济日志共用一个开始事件，因此"到期"这件事必须跨日志判断：只要两条都还没激活、
 * 战时权力安排已经落定一个月，就应该把抉择事件推到玩家面前。
 *
 * 与 `isMilitarizationCrossroadsDue` 同构，包括它的三个守卫：
 *  - 战时人民阵线必须真的成立（`rulingCoalition`），否则玩家选的那条路没有落地；
 *  - 五月危机若已分裂出第三阵营（`iberianDefense`），CNT 已脱离共和国，不该再问战时经济；
 *  - 事件一次性（`eventHistory.resolved`）。
 */
export const isWartimeEconomyRouteDue = (state: GameState): boolean => Boolean(
  state.wartimePowerArrangement
  && state.rulingCoalition === WARTIME_COALITION_ID
  && monthIndex(state) > monthIndex(state.wartimePowerArrangement.formedAt)
  && !state.iberianDefense
  && !state.eventHistory?.resolved.includes('economy_wartime_route_choice'),
);

type Route = 'coordination' | 'conversion';

export const isWartimeEconomyJournal = (id: string) => id === coordination.id || id === conversion.id;

/** Both claims must be assessed against the same month, before either journal pays out. */
export function getWartimeEconomyVerdict(state: GameState): Route | 'debate' | null {
  const first = state.journal?.[coordination.id];
  const second = state.journal?.[conversion.id];
  if (first?.status !== 'active' || second?.status !== 'active') return null;
  const firstReady = coordination.checkStatus?.(state, first) === 'completed';
  const secondReady = conversion.checkStatus?.(state, second) === 'completed';
  if (firstReady && secondReady) return 'debate';
  if (firstReady) return 'coordination';
  if (secondReady) return 'conversion';
  return null;
}

/** A vote opens the winner's existing policy scene immediately. A sole winner goes on the monthly board. */
export function settleWartimeEconomy(state: GameState, route: Route, source: 'month' | 'vote'): Partial<GameState> {
  const voted = source === 'vote';
  if (getWartimeEconomyVerdict(state) !== (voted ? 'debate' : route)) return {};

  const unions = route === 'coordination';
  const winner = unions ? coordination : conversion;
  const loser = unions ? conversion : coordination;
  const victory = unions ? economyWarEffortVictory : economyRevolutionaryWarVictory;
  const concession = unions ? economyRevolutionaryWarConceded : economyWarEffortConceded;
  const journal: GameState['journal'] = {
    ...state.journal,
    [winner.id]: { ...state.journal[winner.id], status: 'completed' },
    [loser.id]: { ...state.journal[loser.id], status: 'failed' },
  };
  const settled = { ...state, journal };
  const reward = winner.onComplete?.(settled) ?? {};
  const loss = loser.onFail?.({ ...settled, ...reward }) ?? {};
  const pendingEvents = queueJournalOutcomeEvent(state, concession) ?? state.pendingEvents;
  return {
    ...reward,
    ...loss,
    journal,
    ...(voted ? { currentEvent: victory } : {}),
    pendingEvents: voted ? pendingEvents
      : queueJournalOutcomeEvent({ ...state, pendingEvents }, victory) ?? pendingEvents,
  };
}
