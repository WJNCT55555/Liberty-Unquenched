import assert from 'node:assert/strict';
import { angelPestana } from '../src/game/advisors/angel_pestana';
import { ramonFranco } from '../src/game/advisors/ramon_franco';
import { gameReducer as dispatch } from '../src/game/reducers/gameReducer';
import { createScenarioState } from '../src/game/scenarios';
import { selectAdvisorPanelViewModel as panel } from '../src/game/selectors';
import type { GameState } from '../src/game/types';

const improve = {
  type: 'USE_ADVISOR_ACTION',
  payload: { advisorId: angelPestana.id, actionId: 'improve_relations_ir' },
} as const;
const campaign = {
  type: 'USE_ADVISOR_ACTION',
  payload: { advisorId: ramonFranco.id, actionId: 'ramon_franco_campaign_president' },
} as const;
const opening = createScenarioState('1931', 'normal', 'zh');
const state: GameState = {
  ...opening,
  phase: 'action',
  currentEvent: null,
  superEvent: null,
  pendingEvents: [],
  activeAdvisors: [angelPestana, ramonFranco, null],
  advisorPool: opening.advisorPool.filter(a => a.id !== angelPestana.id && a.id !== ramonFranco.id),
};
const directive = (s: GameState) => panel(s, angelPestana.id).selectedActions.find(a => a.action.id === improve.payload.actionId);
assert.equal(directive(state)?.isAvailable, true);

const board = dispatch({ ...state, phase: 'event', pendingEvents: opening.pendingEvents }, {
  type: 'SELECT_EVENT', payload: { eventId: 'proclamation_of_the_second_republic' },
});
assert.equal(board.currentEvent?.id, 'proclamation_of_the_second_republic');
const blocked: GameState[] = [
  board,
  { ...board, phase: 'action' }, // A card or a previous directive can leave an event open here.
  { ...state, phase: 'event', pendingEvents: opening.pendingEvents },
  { ...state, superEvent: 'abdication_alfonso' },
  { ...state, phase: 'war' },
  { ...state, isGameOver: true },
  { ...state, actionsLeft: 0 },
  { ...state, advisorActionTimer: 1 },
];
for (const s of blocked) {
  assert.equal(panel(s, angelPestana.id).slots[0].isAvailable, false);
  assert.equal(directive(s)?.isAvailable, false);
  assert(directive(s)?.unavailableReason);
  // Even if the button was enabled when it was rendered, the store must reject the stale command.
  assert.strictEqual(dispatch(s, improve), s);
  assert.strictEqual(dispatch(s, campaign), s);
}
assert.equal(directive(board)?.unavailableReason, '请先处理当前事件');
assert.equal(directive({ ...board, language: 'en' })?.unavailableReason, 'Finish the current event first');

const removed = dispatch(state, { type: 'REMOVE_ADVISOR', payload: { slotIndex: 0 } });
assert.strictEqual(dispatch(removed, improve), removed);
assert.strictEqual(dispatch(state, { ...improve, payload: { ...improve.payload, actionId: campaign.payload.actionId } }), state);

const improved = dispatch(state, improve);
assert.equal(improved.actionsLeft, state.actionsLeft - 1);
assert.equal(improved.partyRelations.IR, state.partyRelations.IR + 5);
assert.equal(improved.advisorActionTimer, 6);
assert.deepEqual(improved.eventHistory, state.eventHistory);
assert.strictEqual(dispatch(improved, improve), improved);

// Starting a new event should record only its trigger. The event's own choice resolves it.
const launched = dispatch(state, campaign);
const id = 'ramon_campaign_event_1';
assert.equal(launched.currentEvent?.id, id);
assert.equal(launched.actionsLeft, state.actionsLeft - 1);
assert(launched.eventHistory.triggered.includes(id));
assert(!launched.eventHistory.resolved.includes(id));
const finished = dispatch(launched, { type: 'RESOLVE_EVENT', payload: launched.currentEvent.options[0].effect });
assert(finished.eventHistory.resolved.includes(id));
assert.equal(finished.currentEvent, null);
assert.equal(finished.phase, 'action');
assert.equal(finished.actionsLeft, launched.actionsLeft);
console.log('Advisor action guards, stale submissions, AP, cooldown and follow-up event tests passed.');
