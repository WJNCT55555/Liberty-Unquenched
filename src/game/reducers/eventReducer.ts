import type { Advisor, Card, EventHistory, GameEvent } from '../types';
import type { DomainReducer } from './types';
import { CARD_REGISTRY } from '../registries/cardRegistry';
import { RESTORABLE_EVENT_REGISTRY } from '../registries/restorableEventRegistry';
import { INITIAL_ADVISORS } from '../advisors';
import { civilWarSetup } from '../events/civil_war/civil_war_setup';
import { presentPactBeforeCampaign } from '../events/electoral_coalition_formations';
import { addEasyUndoOption, createEasyConfirmationEvent } from '../easyMode';
import { isMayDaysEvent } from '../rules/mayDays';
import { canDiscardRegionalCard, canPlayRegionalCard, discardRegionalCards, drawCard, isRegionalActionPhase } from '../rules/cardDecks';
import { regionalSponsors, useRegionalAssistance } from '../regional/assistance';
import { canServeAsAdvisor } from '../rules/characterAvailability';
import { getAdvisorActionBlock } from '../rules/advisorActions';
import { economyWartimeRouteDebate } from '../events/economy/wartime_route_debate';
import { canBeginCivilWar } from '../rules/republicCrisis';
import { reconcilePresidentialBallot } from '../rules/electionSchedule';
import { removeClosedPrrevsEvents } from '../rules/prrevs';

const createEmptyEventHistory = (): EventHistory => ({ triggered: [], resolved: [] });

export const isRegionalCardPrompt = (event: GameEvent | null) => Boolean(
  event && CARD_REGISTRY.some(card => card.type === 'Regional' && event.id === `${card.id}_event`),
);

const appendEventHistoryId = (
  history: EventHistory | undefined,
  bucket: keyof EventHistory,
  eventId?: string | null,
): EventHistory => {
  const base = history || createEmptyEventHistory();
  if (!eventId || base[bucket].includes(eventId)) return base;
  return { ...base, [bucket]: [...base[bucket], eventId] };
};

const hydrateCards = (cards: Card[]) => cards.map(card => {
  const original = CARD_REGISTRY.find(candidate => candidate.id === card.id);
  return original ? { ...card, effect: original.effect, condition: original.condition } : card;
});

const hydrateAdvisors = (advisors: (Advisor | null)[]) => advisors.map(advisor => {
  if (!advisor) return null;
  const original = INITIAL_ADVISORS.find(candidate => candidate.id === advisor.id);
  if (!original) return advisor;
  return {
    ...advisor,
    actions: original.actions,
  };
});

const hydrateEvents = (events: GameEvent[]) => events.map(event => {
  const original = RESTORABLE_EVENT_REGISTRY.find(candidate => candidate.id === event.id);
  if (!original) return event;
  return {
    ...event,
    condition: original.condition,
    options: event.options.map((option, index) => {
      const originalOption = original.options[index];
      return originalOption ? { ...option, condition: originalOption.condition, effect: originalOption.effect } : option;
    }),
  };
});

/** Handles event, card, advisor, and deck mutations. */
export const reduceEvent: DomainReducer = (state, action) => {
  switch (action.type) {
    case 'PLAY_CARD': {
      if (state.actionsLeft <= 0) return state;
      const cardPayload = action.payload;
      const registered = CARD_REGISTRY.find(candidate => candidate.id === cardPayload.id);
      const card = registered || cardPayload;
      if (card.type === 'Regional' && (!registered || !canPlayRegionalCard(state, card))) return state;
      if (action.sponsor && (!registered || !isRegionalActionPhase(state)
        || !state.hand.some(item => item.id === card.id) || !regionalSponsors(state, card).includes(action.sponsor))) return state;
      const entryFee = action.sponsor ? 0 : card.resourceCost ?? 0;
      if (typeof card.effect !== 'function') return state;
      if (state.resources < entryFee) return state;
      if (card.armamentCost !== undefined && state.armaments < card.armamentCost) return state;
      if (card.condition !== undefined && !card.condition(state)) return state;

      let newStateAfterCard = card.effect(state);
      if (state.difficulty === 'easy') {
        const easyEvent = newStateAfterCard.currentEvent
          ? addEasyUndoOption(newStateAfterCard.currentEvent)
          : createEasyConfirmationEvent(card, state);
        newStateAfterCard = { ...newStateAfterCard, currentEvent: easyEvent, easyUndoState: state };
      }
      return {
        ...state,
        ...newStateAfterCard,
        actionsLeft: state.actionsLeft - card.cost,
        resources: state.resources - entryFee,
        armaments: state.armaments - (card.armamentCost || 0),
        ...(action.sponsor && { regions: useRegionalAssistance(state, action.sponsor) }),
        hand: state.hand.filter(candidate => candidate.id !== cardPayload.id),
        discard: [...state.discard, card],
      };
    }
    case 'DISMISS_SUPER_EVENT': {
      let extra: Partial<typeof state> = {};
      let eventHistory = state.eventHistory || createEmptyEventHistory();
      if (state.superEvent === 'spanish_civil_war' && canBeginCivilWar(state)) {
        eventHistory = appendEventHistoryId(eventHistory, 'triggered', civilWarSetup.id);
        extra = { currentEvent: civilWarSetup, phase: 'event' };
      }
      return { ...state, superEvent: null, eventHistory, ...extra };
    }
    case 'SELECT_EVENT': {
      if (state.currentEvent?.id === economyWartimeRouteDebate.id) return state;
      if (isMayDaysEvent(state.currentEvent?.id)) return state;
      if (state.currentEvent?.id === 'wartime_power_arrangement' || state.currentEvent?.id === 'wartime_power_arrangement_result') return state;
      if (action.payload.eventId !== 'wartime_power_arrangement' && state.pendingEvents.some(event => event.id === 'wartime_power_arrangement')) return state;
      const mandatoryMayDays = state.pendingEvents.find(event => isMayDaysEvent(event.id));
      if (mandatoryMayDays && action.payload.eventId !== mandatoryMayDays.id) return state;
      const selectedEvent = state.pendingEvents.find(event => event.id === action.payload.eventId);
      if (!selectedEvent) return state;
      const next = presentPactBeforeCampaign({
        ...state,
        currentEvent: selectedEvent,
        pendingEvents: state.pendingEvents.filter(event => event.id !== selectedEvent.id),
      });
      return { ...next, eventHistory: appendEventHistoryId(state.eventHistory, 'triggered', next.currentEvent?.id) };
    }
    case 'RESOLVE_EVENT': {
      // A delayed vote must not dismiss the following policy scene, or vice versa.
      const voting = state.currentEvent?.id === economyWartimeRouteDebate.id;
      const castsVote = economyWartimeRouteDebate.options.some(option => option.effect === action.payload);
      if (voting !== castsVote) return state;
      const regional = isRegionalCardPrompt(state.currentEvent);
      if (regional) {
        const chosen = state.currentEvent?.options.find(option => option.effect === action.payload);
        if (!chosen || state.regionalCooldown !== 0 || (chosen.condition && !chosen.condition(state))) return state;
      }
      let newStateAfterEvent = action.payload(state);
      if (regional) {
        // A refund restores the complete pre-play snapshot, including event history.
        if (state.easyUndoState && newStateAfterEvent.regionalCooldown === 0) return state.easyUndoState;
        if (newStateAfterEvent.regionalCooldown !== 5) return state;
        newStateAfterEvent = { ...newStateAfterEvent, ...discardRegionalCards(state) };
      } else if ((newStateAfterEvent.regionalCooldown ?? 0) > state.regionalCooldown) return state;
      if (isMayDaysEvent(state.currentEvent?.id) && newStateAfterEvent === state) return state;
      const nextCurrentEvent = newStateAfterEvent.currentEvent || null;
      const currentEventId = state.currentEvent?.id;
      const nextPendingEvents = currentEventId
        ? (newStateAfterEvent.pendingEvents || state.pendingEvents || []).filter(event => event.id !== currentEventId)
        : (newStateAfterEvent.pendingEvents || state.pendingEvents || []);
      let eventHistory = appendEventHistoryId(newStateAfterEvent.eventHistory || state.eventHistory, 'resolved', currentEventId);
      if (nextCurrentEvent) eventHistory = appendEventHistoryId(eventHistory, 'triggered', nextCurrentEvent.id);

      const resolved = removeClosedPrrevsEvents({
        ...state,
        ...newStateAfterEvent,
        pendingEvents: nextPendingEvents,
        currentEvent: nextCurrentEvent,
        eventHistory,
      });
      const nextState = reconcilePresidentialBallot(resolved, RESTORABLE_EVENT_REGISTRY);
      if (!nextState.currentEvent && nextState.pendingEvents.length === 0 && nextState.phase === 'event') {
        nextState.phase = 'action';
        nextState.actionsLeft = 2;
      }
      return nextState;
    }
    case 'USE_ADVISOR_ACTION': {
      const { advisorId, actionId } = action.payload;
      if (getAdvisorActionBlock(state, advisorId)) return state;
      const advisor = state.activeAdvisors.find(candidate => candidate?.id === advisorId);
      const directive = advisor?.actions.find(candidate => candidate.id === actionId);
      if (!directive?.condition(state)) return state;

      // A directive can start its own event, but never resolves an existing one.
      const changes = directive.effect(state);
      const next = {
        ...state,
        ...changes,
        actionsLeft: state.actionsLeft - 1,
        eventHistory: appendEventHistoryId(state.eventHistory, 'triggered', changes.currentEvent?.id),
      };
      return reconcilePresidentialBallot(removeClosedPrrevsEvents(next), RESTORABLE_EVENT_REGISTRY);
    }
    case 'ADD_ADVISOR': {
      const { advisor, slotIndex } = action.payload;
      if (!canServeAsAdvisor(state, advisor.id)) return state;
      const activeAdvisors = [...state.activeAdvisors];
      const oldAdvisor = activeAdvisors[slotIndex];
      activeAdvisors[slotIndex] = advisor;
      const advisorPool = state.advisorPool.filter(candidate => candidate.id !== advisor.id);
      if (oldAdvisor) advisorPool.push(oldAdvisor);
      return { ...state, activeAdvisors, advisorPool };
    }
    case 'REMOVE_ADVISOR': {
      const { slotIndex } = action.payload;
      const activeAdvisors = [...state.activeAdvisors];
      const oldAdvisor = activeAdvisors[slotIndex];
      if (!oldAdvisor) return state;
      activeAdvisors[slotIndex] = null;
      return { ...state, activeAdvisors, advisorPool: [...state.advisorPool, oldAdvisor] };
    }
    case 'DRAW_CARD':
      return drawCard(state, action.payload);
    case 'DRAW_SPECIFIC_CARD':
      return drawCard(state, action.payload.deckType, action.payload.cardId);
    case 'DISCARD_UNAVAILABLE_REGIONAL_CARD': {
      const card = state.hand.find(candidate => candidate.id === action.payload);
      if (!card || !canDiscardRegionalCard(state, card)) return state;
      return { ...state, ...discardRegionalCards(state, card.id) };
    }
    case 'CHECK_EVENT':
      // A provider effect queued before loading a save may run after its event is restored.
      return state.currentEvent || state.pendingEvents.length > 0 ? state : { ...state, phase: 'action', actionsLeft: 2 };
    default:
      return null;
  }
};

export { hydrateCards, hydrateAdvisors, hydrateEvents };
