import type { Card, CardType, GameState } from '../types';
import { randomPick } from './rng';

export const DECK_KEYS = {
  Action: 'actionDeck',
  Government: 'governmentDeck',
  Military: 'militaryDeck',
  Regional: 'regionalDeck',
} as const satisfies Record<CardType, keyof GameState>;

export const handLimit = (state: Pick<GameState, 'difficulty'>) => state.difficulty === 'hard' ? 3 : 4;

export const isRegionalActionPhase = (state: GameState) =>
  state.screen === 'game' && !state.isGameOver && state.phase === 'action'
  && !state.currentEvent && !state.superEvent && !state.pendingEvents.length;

/** Card conditions check the region's payable options, independently of AP or hand size. */
export const isRegionalCardAvailable = (state: GameState, card: Card) =>
  card.type === 'Regional' && state.regionalCooldown === 0
  && state.resources >= (card.resourceCost ?? 0) && state.armaments >= (card.armamentCost ?? 0)
  && (!card.condition || card.condition(state));

export const canPlayRegionalCard = (state: GameState, card: Card) =>
  isRegionalActionPhase(state) && state.actionsLeft >= card.cost
  && state.hand.some(held => held.id === card.id) && isRegionalCardAvailable(state, card);

export const canDiscardRegionalCard = (state: GameState, card: Card) =>
  card.type === 'Regional' && isRegionalActionPhase(state) && !isRegionalCardAvailable(state, card);

/** Filtering never consumes RNG or changes piles. Only a successful draw commits recycling. */
export function getDrawPool(state: GameState, type: CardType, specific = false) {
  const key = DECK_KEYS[type];
  const deck = state[key];
  const eligible = (card: Card) => type === 'Regional'
    ? isRegionalCardAvailable(state, card)
    : specific || !card.condition || card.condition(state);
  const cards = deck.filter(eligible);
  if (cards.length || (specific && type !== 'Regional')) {
    return { key, deck, cards, discard: state.discard };
  }
  const recycled = state.discard.filter(card => card.type === type);
  return {
    key,
    deck: [...deck, ...recycled],
    cards: recycled.filter(eligible),
    discard: state.discard.filter(card => card.type !== type),
  };
}

export function drawCard(state: GameState, type: CardType, cardId?: string): GameState {
  if (state.hand.length >= handLimit(state)) return state;
  if (type === 'Regional') {
    if (!isRegionalActionPhase(state) || state.regionalCooldown !== 0) return state;
    if (cardId !== undefined && (state.difficulty !== 'sandbox' || !state.sandboxCardChoiceEnabled)) return state;
  }
  const { key, deck, cards, discard } = getDrawPool(state, type, cardId !== undefined);
  if (!cards.length) return state;
  const card = cardId === undefined ? randomPick(cards) : cards.find(candidate => candidate.id === cardId);
  if (!card) return state;
  return {
    ...state,
    hand: [...state.hand, card],
    [key]: deck.filter(candidate => candidate.id !== card.id),
    discard,
  };
}

export const discardRegionalCards = (state: GameState, cardId?: string): Pick<GameState, 'hand' | 'discard'> => {
  const selected = (card: Card) => card.type === 'Regional' && (!cardId || card.id === cardId);
  return {
    hand: state.hand.filter(card => !selected(card)),
    discard: [...state.discard, ...state.hand.filter(selected)],
  };
};

/** A missing deck predates regional cards. Preserve exhausted decks and existing pile order. */
export function restoreRegionalPiles(
  state: Pick<GameState, 'hand' | 'discard' | 'regionalCooldown'>,
  savedDeck: Card[] | undefined,
  catalog: Card[],
) {
  const seen = new Set<string>();
  const keep = (card: Card) => {
    if (card.type !== 'Regional') return true;
    if (seen.has(card.id)) return false;
    seen.add(card.id);
    return true;
  };
  const hand = state.hand.filter(keep);
  const discard = state.discard.filter(keep);
  const regionalDeck = (savedDeck ?? catalog).filter(card => card.type === 'Regional' && keep(card));
  // Four-card saves can have all four in hand or discard when Levante is introduced.
  if (savedDeck && !seen.has('regional_levant')) {
    const levant = catalog.find(card => card.type === 'Regional' && card.id === 'regional_levant');
    if (levant) regionalDeck.push(levant);
  }
  return {
    hand, discard, regionalDeck,
    regionalCooldown: Number.isFinite(state.regionalCooldown) ? Math.max(0, Math.floor(state.regionalCooldown)) : 0,
  };
}
