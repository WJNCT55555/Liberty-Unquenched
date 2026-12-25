import type { GameState } from '../types';
import { canServeAsAdvisor } from './characterAvailability';

/** An action can open a story even while the phase is still 'action'. */
export function getAdvisorActionBlock(state: GameState, advisorId: string) {
  if (state.currentEvent || state.superEvent || state.phase === 'event') return 'event';
  if (state.phase !== 'action' || state.screen !== 'game' || state.isGameOver) return 'phase';
  if (!canServeAsAdvisor(state, advisorId)) return 'advisor';
  if (state.actionsLeft <= 0) return 'points';
  return null;
}
