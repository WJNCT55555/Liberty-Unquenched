import type { GameState } from '../types';
import { isOrganizationEstablished } from '../organizations';

/** A three-month deferral leaves the project open. Expulsion and abandonment are permanent. */
export const isPrrevsRouteOpen = (state: GameState): boolean =>
  !state.treintistasLeft && !state.prrevsAbandoned
  && state.organizations?.PRRevS?.status !== 'dissolved'
  && state.republicanPartyStatus?.PRRevS !== 'excluded';

export const canPreparePrrevs = (state: GameState): boolean =>
  isPrrevsRouteOpen(state) && !isOrganizationEstablished(state, 'PRRevS');

export const hasPestana = (state: GameState): boolean =>
  !state.treintistasLeft && state.activeAdvisors.some(advisor => advisor?.id === 'Ángel Pestaña');

/** An old save or a decision made earlier in the same month can invalidate a queued event. */
export function removeClosedPrrevsEvents(state: GameState): GameState {
  if (isPrrevsRouteOpen(state)) return state;
  const obsolete = (id?: string) => id === 'formation_of_prrevs' || id === 'prrevs_campaigning_event';
  const close = obsolete(state.currentEvent?.id);
  if (!close && !state.pendingEvents.some(event => obsolete(event.id))) return state;
  return {
    ...state,
    currentEvent: close ? null : state.currentEvent,
    pendingEvents: state.pendingEvents.filter(event => !obsolete(event.id)),
  };
}
