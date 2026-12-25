import type { GameState } from '../types';
import type { DomainReducer } from './types';
import { hydrateAdvisors, hydrateCards, hydrateEvents } from './eventReducer';
import { finalizeLoadedState } from '../saveGame';
import { migrateLliga, migrateRegions, migrateWomensRights } from '../saveMigrations';
import { RESTORABLE_EVENT_REGISTRY } from '../registries/restorableEventRegistry';
import { CARD_REGISTRY } from '../registries/cardRegistry';
import { restoreRegionalPiles } from '../rules/cardDecks';

/** Handles save/load transitions and keeps persisted data independent of UI state. */
export const reduceSave: DomainReducer = (state, action) => {
  switch (action.type) {
    case 'RETURN_TO_START':
      return { ...state, screen: 'start' };
    case 'LOAD_STATE': {
      const payload = migrateRegions(migrateLliga(migrateWomensRights(action.payload)));
      return finalizeLoadedState({
        ...payload,
        screen: 'game',
        ...restoreRegionalPiles({
          hand: hydrateCards(payload.hand || []),
          discard: hydrateCards(payload.discard || []),
          regionalCooldown: payload.regionalCooldown,
        }, payload.regionalDeck && hydrateCards(payload.regionalDeck), CARD_REGISTRY),
        actionDeck: hydrateCards(payload.actionDeck || []),
        governmentDeck: hydrateCards(payload.governmentDeck || []),
        militaryDeck: hydrateCards(payload.militaryDeck || []),
        activeAdvisors: hydrateAdvisors(payload.activeAdvisors || [null, null, null]),
        advisorPool: hydrateAdvisors(payload.advisorPool || []) as NonNullable<GameState['advisorPool']>,
        pendingEvents: hydrateEvents(payload.pendingEvents || []),
        currentEvent: payload.currentEvent ? hydrateEvents([payload.currentEvent])[0] : null,
        eventHistory: payload.eventHistory,
      }, RESTORABLE_EVENT_REGISTRY);
    }
    default:
      return null;
  }
};
