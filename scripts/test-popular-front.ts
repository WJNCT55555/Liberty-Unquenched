// Run with node --import tsx scripts/test-popular-front.ts
import assert from 'node:assert/strict';
import type { GameState } from '../src/game/types';
import { createScenarioState } from '../src/game/scenarios';
import { gameReducer } from '../src/game/reducers/gameReducer';
import { popularFrontPact as pact } from '../src/game/events/electoral_coalition_formations';
import { crossroadsUprisingAlliance as crossroads } from '../src/game/events/crossroads_uprising_alliance';
import { elections1936 } from '../src/game/events/elections_1936';
import { generalElectionCampaign, opposePopularFront } from '../src/game/events/general_election';
import { enterCaretakerAfterFailedElection, formCoalition } from '../src/game/utils/coalition';
import { calculateRawVotes } from '../src/game/utils/election';
import { RESTORABLE_EVENT_REGISTRY as events } from '../src/game/registries/restorableEventRegistry';
import { CARD_REGISTRY as cards } from '../src/game/registries/cardRegistry';
import { INITIAL_ADVISORS as advisors } from '../src/game/advisors';
import { serializeGameState, deserializeGameState } from '../src/game/saveGame';

const saveLoad = (s: GameState) => deserializeGameState(serializeGameState(s), { events, cards, advisors });
const select = (s: GameState, eventId: string) => gameReducer(s, { type: 'SELECT_EVENT', payload: { eventId } });
const choose = (s: GameState, index: number) => {
  const option = s.currentEvent?.options[index];
  assert.ok(option && (!option.condition || option.condition(s)), s.currentEvent?.id);
  return gameReducer(s, { type: 'RESOLVE_EVENT', payload: option.effect });
};
const fronts = (s: GameState) => s.activeCoalitions.filter(c => c.activeId === 'popular_front');
const pending = (s: GameState, id: string) => s.pendingEvents.filter(e => e.id === id).length;
const opening = createScenarioState('1933', 'normal', 'zh');
const december: GameState = {
  ...opening, year: 1935, month: 12, phase: 'action', pendingEvents: [], currentEvent: null,
  rulingCoalition: null, activeCoalitions: [], uhp_attempt_triggered: true, pceAcceptsComintern: true,
  partyRelations: { ...opening.partyRelations, PSOE: 50, IR: 50 },
  journal: { ...opening.journal, journal_uhp: { id: 'journal_uhp', status: 'active', progress: 50 } },
};
const advance = (s: GameState) => gameReducer(s, { type: 'NEXT_PHASE' });
assert.equal(pact.condition?.(december), false);
for (const difficulty of ['historical', 'normal', 'easy', 'hard', 'sandbox'] as const) {
  const jan = advance({ ...december, difficulty });
  assert.equal(pending(jan, pact.id), 1);
  const selected = saveLoad(select(jan, pact.id));
  assert.equal(selected.currentEvent?.id, pact.id);
  const signed = saveLoad(choose(selected, 0));
  assert.equal(fronts(signed).length, 1);
  assert.equal(signed.journal.journal_uhp.status, 'failed');
  assert.equal(signed.cntStance, jan.cntStance);
  assert.deepEqual(signed.ministers, jan.ministers);
  assert.equal(signed.rulingCoalition, jan.rulingCoalition);
  assert.equal(signed.partyRelations.PSOE, jan.partyRelations.PSOE);
  assert.equal(pending(advance({ ...signed, phase: 'action', pendingEvents: [] }), pact.id), 0);
}

// Completing UHP on the same monthly boundary gives priority to the player's choice.
const earned = advance({ ...december, partyRelations: { ...december.partyRelations, PSOE: 70 } });
assert.equal(pending(earned, crossroads.id), 1);
assert.equal(pending(earned, pact.id), 0);
const decision = saveLoad(select(earned, crossroads.id));
const negotiated = choose(decision, 1);
assert.equal(fronts(negotiated).length, 1);
assert.equal(negotiated.journal.journal_uhp.status, 'completed');
assert.equal(negotiated.crossroads_choice, 'popular_front');
assert.equal(negotiated.partyRelations.IR, decision.partyRelations.IR + 5);
assert.equal(negotiated.partyRelations.PSOE, decision.partyRelations.PSOE + 5);
assert.deepEqual(crossroads.options[1].effect(negotiated), {});
const uprising = choose(decision, 0);
assert.equal(uprising.journal.journal_alianza_obrera.status, 'active');
const jan: GameState = { ...december, month: 1, year: 1936, phase: 'event' };
for (const status of ['inactive', 'failed'] as const) {
  const alternative = { ...jan, journal: { ...jan.journal, journal_uhp: { ...jan.journal.journal_uhp, status } } };
  assert.equal(pact.condition?.(alternative), true);
}
const excluded: GameState[] = [
  negotiated, uprising, decision, formCoalition(jan, 'workers_alliance'),
  createScenarioState('1936', 'normal', 'zh'),
  { ...jan, activeWar: 'asturias_war' },
  { ...jan, civilWarStatus: 'won' },
  { ...jan, republicanPartyStatus: { PSOE: 'excluded' } },
  { ...jan, organizations: { ...jan.organizations, PCE: { established: true, status: 'dissolved' } } },
  { ...jan, coalitionHistory: [{ id: 'popular_front', from: {year: 1935, month: 8}, to: {year: 1935, month: 10} }] },
];
for (const s of excluded) {
  assert.equal(pact.condition?.(s), false);
  assert.deepEqual(pact.options[0].effect(s), {});
}

// Pre-update saves may be on the ballot itself or still waiting for a repeat poll.
const feb: GameState = { ...jan, month: 2, currentEvent: elections1936, cntVotingRate: 60 };
const restored = saveLoad(saveLoad(feb));
assert.equal(restored.currentEvent?.id, pact.id);
assert.equal(pending(restored, elections1936.id), 1);
const vote = select(choose(restored, 0), elections1936.id);
assert.equal(vote.currentEvent?.id, elections1936.id);
assert.equal(opposePopularFront.condition?.(feb), false);
const support = choose(vote, 0);
const abstain = choose(vote, 1);
const oppose = saveLoad(choose(vote, elections1936.options.indexOf(opposePopularFront)));
assert.equal(support.cntStance, 'cooperate');
assert.equal(abstain.generalElectionSchedule.participation, 'abstain');
assert.equal(oppose.generalElectionSchedule.participation, 'oppose_front');
assert.equal(oppose.partyRelations.PSOE, vote.partyRelations.PSOE - 5);
assert.equal(oppose.cntStance, 'oppose');
assert.deepEqual(calculateRawVotes(oppose), calculateRawVotes(abstain));
for (const result of [support, abstain, oppose]) {
  assert.equal(fronts(result).length, 1);
  assert.equal(pending(result, 'general_election_results'), 1);
}
const repeat = enterCaretakerAfterFailedElection({ ...feb, currentEvent: null });
const retry = select({ ...repeat, month: 3, pendingEvents: [generalElectionCampaign] }, generalElectionCampaign.id);
assert.equal(retry.currentEvent?.id, pact.id);
assert.equal(pending(retry, generalElectionCampaign.id), 1);
console.log('Both Popular Front routes, CNT campaign choices and legacy campaign saves passed.');
