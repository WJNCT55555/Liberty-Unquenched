import type { Card, GameState } from '../types';
import { hasAssemblyAccess } from './cards';
import type { RegionId } from './model';

/** A local union can cover one national entry fee per legislative term. */
export function regionalSponsors(state: GameState, card: Card): RegionId[] {
  if (card.type !== 'Action' || card.resourceCost !== 1) return [];
  const candidates: RegionId[] = card.id === 'strike' ? ['catalonia', 'basque']
    : card.id === 'land_and_freedom' ? ['galicia', 'andalusia'] : [];
  return candidates.filter(id => {
    const region = state.regions?.[id];
    return !!region?.dispute && !region.assembly?.assistanceUsed && hasAssemblyAccess(state, id);
  });
}

export function useRegionalAssistance(state: GameState, id: RegionId): GameState['regions'] {
  const region = state.regions[id];
  if (!region.assembly) return state.regions;
  return {
    ...state.regions,
    [id]: { ...region, assembly: { ...region.assembly, assistanceUsed: true } },
  };
}
