import type { GameState } from '../types';

/** Tension pauses during either war. Only the Spanish civil war ends the coup permanently. */
export const isAnyWarOngoing = (
  state: Pick<GameState, 'activeWar' | 'civilWarStatus'>,
): boolean => Boolean(state.activeWar) || state.civilWarStatus === 'ongoing';

/** 危机机制停摆 ⇔ 当下处于战争状态。 */
export const isRepublicCrisisSuspended = isAnyWarOngoing;

const isOpening = (id?: string) => id === 'civil_war_setup' || id?.startsWith('cw_step') === true;

// The 1936 scenario begins in "ongoing" before its opening choices are made.
export const canBeginCivilWar = (state: GameState): boolean =>
  !state.civilWarSetupCompletedAt && (state.civilWarStatus === 'not_started'
    || (state.scenario === '1936' && state.civilWarStatus === 'ongoing'));

export const hasCoupEnded = (state: GameState): boolean =>
  Boolean(state.civilWarStatus && state.civilWarStatus !== 'not_started') || Boolean(state.civilWarSetupCompletedAt)
  || state.superEvent === 'spanish_civil_war' || isOpening(state.currentEvent?.id);

/** Also discard obsolete opening prompts in saves made after the war ended. */
export function normalizeCoupState(state: GameState): GameState {
  if (!hasCoupEnded(state)) return state;
  const stale = !canBeginCivilWar(state);
  const closePrompt = stale && state.superEvent === 'spanish_civil_war';
  const closeEvent = stale && isOpening(state.currentEvent?.id);
  const clearQueue = stale && state.pendingEvents.some(event => isOpening(event.id));
  if (!state.coupSystemActive && state.coupProgress === 0 && !closePrompt && !closeEvent && !clearQueue) return state;
  return {
    ...state,
    coupSystemActive: false,
    coupProgress: 0,
    ...(closePrompt && { superEvent: null }),
    ...(closeEvent && { currentEvent: null }),
    ...(clearQueue && { pendingEvents: state.pendingEvents.filter(event => !isOpening(event.id)) }),
  };
}
