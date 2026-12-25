// Run with node --import tsx scripts/test-political-transitions.ts
import assert from 'node:assert/strict';
import type { GameState } from '../src/game/types';
import { createScenarioState, PRE_START_STATE } from '../src/game/scenarios';
import { MapFaction } from '../src/map/types_map';
import { gameReducer } from '../src/game/reducers/gameReducer';
import { advancePhase } from '../src/game/rules/phaseOrchestrator';
import { calculateMonthlyPolicyEffects } from '../src/game/rules/policy';
import { activateCivilWarOrganizations } from '../src/game/organizations';
import { SPANISH_MILITIA_POOL_ENTITY_IDS } from '../src/game/rules/armyPools';
import { getOptionEffectPreview } from '../src/game/effectPreview';
import { postwarParties } from '../src/game/events/postwar_settlement';
import { manifestoOfThirty } from '../src/game/events/manifesto_thirty';
import { formationOfPRRevS } from '../src/game/events/formation_of_prrevs';
import { prrevsJournal } from '../src/game/journal/prrevs';
import { selectAdvisorPanelViewModel } from '../src/game/selectors';
import { presidentialDissolutionOfCortes } from '../src/game/events/presidential_dissolution';
import { presidentialElectionDecision } from '../src/game/events/presidential_election_chain';
import { impeachPresident } from '../src/game/government_affairs/impeach_president';
import { checkCoalitionDissolve, enterCaretakerAfterFailedElection, formCoalition,
  formRulingCoalitionFromElection } from '../src/game/utils/coalition';
import { RESTORABLE_EVENT_REGISTRY as events } from '../src/game/registries/restorableEventRegistry';
import { CARD_REGISTRY as cards } from '../src/game/registries/cardRegistry';
import { INITIAL_ADVISORS as advisors } from '../src/game/advisors';
import { deserializeGameState, serializeGameState } from '../src/game/saveGame';

const saveLoad = (s: GameState) => deserializeGameState(serializeGameState(s), { events, cards, advisors });
const apply = (s: GameState, patch: Partial<GameState>) =>
  gameReducer(s, { type: 'RESOLVE_EVENT', payload: () => patch });
const resolve = (s: GameState, index: number) => {
  const option = s.currentEvent?.options[index];
  assert.ok(option && (!option.condition || option.condition(s)), s.currentEvent?.id);
  return gameReducer(s, { type: 'RESOLVE_EVENT', payload: option.effect });
};
const start = (scenario: '1933' | '1936'): GameState => {
  const s = createScenarioState(scenario, 'normal', 'zh');
  return { ...s, pendingEvents: [], phase: 'action', actionsLeft: 2 };
};

const peace = start('1933');
// Play the 1936 opening, return through the real menu, then start a fresh 1931 game.
const noWars = { spanish_civil_war: 'not_started', asturias_war: 'not_started' };
for (const difficulty of ['easy', 'normal', 'hard', 'historical', 'sandbox'] as const) {
  const previous = createScenarioState('1931', difficulty, 'zh');
  const july = gameReducer(previous, { type: 'START_GAME', payload: { scenario: '1936', difficulty } });
  assert.equal(july.wars?.spanish_civil_war, 'ongoing');
  const started = resolve(gameReducer(july, { type: 'DISMISS_SUPER_EVENT' }), 0);
  for (const old of [july, started]) {
    const menu = gameReducer(old, { type: 'RETURN_TO_START' });
    const fresh = gameReducer(menu, { type: 'START_GAME', payload: { scenario: '1931', difficulty } });
    assert.notEqual(fresh.wars, previous.wars);
    assert.notEqual(fresh.wars, PRE_START_STATE.wars);
    assert.deepEqual(fresh.wars, noWars);
    assert.deepEqual(previous.wars, noWars);
    assert.deepEqual(PRE_START_STATE.wars, noWars);
    assert.equal(old.wars?.spanish_civil_war, 'ongoing');
    assert.equal(fresh.civilWarStatus, 'not_started');
    assert.equal(fresh.activeWar, null);
    assert.equal(fresh.civilWarSetupCompletedAt, undefined);
    assert.notEqual(fresh.superEvent, 'spanish_civil_war');
    assert.equal(fresh.armies.length, 0);
    assert.ok(!Object.values(fresh.provinces).some(p => p.owner === MapFaction.NATIONALIST));
  }
}

// Pestaña is unavailable after expulsion even in a save with a stale advisor and founding prompt.
const pestana = advisors.find(a => a.id === 'Ángel Pestaña')!;
const prepare = pestana.actions.find(a => a.id === 'prepare_the_party')!;
const appoint = (s: GameState) => gameReducer(s, { type: 'ADD_ADVISOR', payload: { advisor: pestana, slotIndex: 0 } });
const absent = (s: GameState) => {
  assert.ok(![...s.advisorPool, ...s.activeAdvisors].some(a => a?.id === pestana.id));
  assert.equal(appoint(s), s);
  assert.equal(prepare.condition(s), false);
  assert.deepEqual(prepare.effect(s), {});
  assert.equal(formationOfPRRevS.condition?.(s), false);
  assert.notEqual(s.currentEvent?.id, formationOfPRRevS.id);
  assert.ok(!s.pendingEvents.some(e => e.id === formationOfPRRevS.id));
};
for (const scenario of ['1933', '1936'] as const) {
  const opening = createScenarioState(scenario, 'normal', 'zh');
  absent(opening);
  assert.equal(opening.activeWar, scenario === '1936' ? 'spanish_civil_war' : null);
  assert.equal(opening.wars?.spanish_civil_war, opening.civilWarStatus);
}
const original = createScenarioState('1931', 'normal', 'zh');
const manifesto: GameState = appoint({ ...original, month: 8, actionsLeft: 2, phase: 'action',
  currentEvent: manifestoOfThirty, pendingEvents: [], factions: { ...original.factions,
    Faistas: { ...original.factions.Faistas, influence: 80 } } });
absent(resolve({ ...manifesto, pendingEvents: [formationOfPRRevS] }, 1));
const retained = resolve(manifesto, 0);
assert.ok(prepare.condition(retained));
assert.equal(prepare.effect(retained).prrevsConstructionLevel, 1);
const ready: GameState = { ...retained, cntStance: 'govern', prrevsConstructionLevel: 4,
  stats: { ...retained.stats, bureaucratization: 55 }, factions: { ...retained.factions,
    Treintistas: { ...retained.factions.Treintistas, influence: 65 } }, currentEvent: formationOfPRRevS };
assert.ok(formationOfPRRevS.condition?.(ready));
const staleSave = { ...ready, treintistasLeft: true, advisorPool: [...ready.advisorPool, pestana] };
assert.equal(formationOfPRRevS.condition?.(staleSave), false);
assert.deepEqual(formationOfPRRevS.options[0].effect(staleSave), {});
absent(saveLoad(staleSave));
absent(gameReducer(original, { type: 'LOAD_STATE', payload: staleSave }));
const abandoned = saveLoad(resolve(ready, 2));
assert.equal(abandoned.activeAdvisors[0]?.id, pestana.id);
assert.equal(prrevsJournal.getProgress?.(abandoned, abandoned.journal[prrevsJournal.id]), 0);
assert.equal(prrevsJournal.checkStatus?.(abandoned, abandoned.journal[prrevsJournal.id]), 'failed');
assert.equal(formationOfPRRevS.condition?.(abandoned), false);
assert.deepEqual(prepare.effect(abandoned), {});
const disabled = selectAdvisorPanelViewModel(abandoned, pestana.id).selectedActions.find(a => a.action.id === prepare.id);
assert.equal(disabled?.isAvailable, false);
assert.match(disabled?.unavailableReason ?? '', /已关闭/);
const deferred = saveLoad(resolve(ready, 1));
assert.equal(formationOfPRRevS.condition?.({ ...deferred, month: 10 }), false);
assert.equal(formationOfPRRevS.condition?.({ ...deferred, month: 11 }), true);
const founded = resolve(ready, 0);
assert.equal(founded.organizations.PRRevS?.established, true);
assert.equal(prepare.condition(founded), false);
const noCoup = (s: GameState) => {
  assert.equal(s.coupProgress, 0);
  assert.equal(s.coupSystemActive, false);
  assert.notEqual(s.superEvent, 'spanish_civil_war');
};

// A regional war pauses the timer. Both actual civil war entry points end it.
assert.ok(calculateMonthlyPolicyEffects(peace).coupProgress > 0);
assert.equal(calculateMonthlyPolicyEffects({ ...peace, activeWar: 'asturias_war', coupProgress: 32 }).coupProgress, 32);
const outbreak = apply(peace, { coupProgress: 100 });
assert.equal(outbreak.superEvent, 'spanish_civil_war');
assert.equal(outbreak.coupProgress, 0);
assert.equal(outbreak.coupSystemActive, false);
const historical = advancePhase({ ...peace, year: 1936, month: 6, difficulty: 'historical', coupProgress: 45 });
for (const s of [outbreak, historical, start('1936')]) {
  assert.equal(s.superEvent, 'spanish_civil_war');
  assert.equal(s.coupSystemActive, false);
  const prompt = gameReducer(saveLoad(s), { type: 'DISMISS_SUPER_EVENT' });
  assert.equal(prompt.currentEvent?.id, 'civil_war_setup');
  const quick = resolve(prompt, 0);
  noCoup(quick);
  assert.equal(quick.civilWarStatus, 'ongoing');
  noCoup(apply(quick, { coupSystemActive: true, coupProgress: 100 }));
  const detailed = saveLoad(resolve(prompt, 1));
  assert.ok(detailed.currentEvent?.id.startsWith('cw_step'));
  noCoup(detailed);
}
const war = start('1936');
for (const civilWarStatus of ['won', 'lost'] as const) {
  const stale: GameState = { ...war, activeWar: null, civilWarStatus, coupProgress: 100, coupSystemActive: true,
    coupTriggered100: false, superEvent: 'spanish_civil_war', currentEvent: events.find(e => e.id === 'civil_war_setup')! };
  assert.equal(calculateMonthlyPolicyEffects(stale).coupProgress, 0);
  for (const s of [saveLoad(stale), gameReducer(peace, { type: 'LOAD_STATE', payload: stale })]) {
    noCoup(s);
    assert.notEqual(s.currentEvent?.id, 'civil_war_setup');
    const after = apply(s, { coupProgress: 100, coupSystemActive: true });
    noCoup(after);
    assert.equal(after.civilWarStatus, civilWarStatus);
    assert.equal(after.coupTriggered100, false);
    const preview = getOptionEffectPreview(after, { text: 'test', effect: () => ({ coupProgress: 2 }) });
    assert.ok(!preview.some(line => line.labelZh === '政变进度'));
  }
}

// Simulate the party decision after victory, including the five offices from the audit.
const settlement: GameState = { ...war, civilWarStatus: 'won', activeWar: null, superEvent: null,
  phase: 'event', currentEvent: postwarParties, postwarSettlement: {
    startedAt: { year: 1936, month: 7 }, regime: 'parliamentary_republic', economy: 'mixed_economy' },
  ministers: { ...war.ministers, labor: 'ERC', health: 'ERC', education: 'ERC', justice: 'IR', publicWorks: 'IR',
    agriculture: 'PSOE', interior: 'CNT' } };
const offices = ['labor', 'health', 'education', 'justice', 'publicWorks'] as const;
const excluded = resolve(settlement, 2);
assert.equal(excluded.republicanPartyStatus?.ERC, 'excluded');
for (const office of offices) assert.equal(excluded.ministers[office], 'Other');
assert.equal(excluded.ministers.agriculture, 'PSOE');
assert.equal(excluded.ministers.interior, 'CNT');
assert.equal(settlement.ministers.labor, 'ERC');
const finished = resolve(excluded, 0);
assert.equal(finished.postwarSettlement?.military, 'reserve_army');
assert.deepEqual(activateCivilWarOrganizations(finished), {});
const organizations = ['PSOE_MILITIA', 'FIFTH_REGIMENT', 'POUM_MILITIA', 'MAOC', 'DC'] as const;
const assertSettled = (s: GameState) => {
  noCoup(s);
  for (const office of offices) assert.equal(s.ministers[office], 'Other');
  for (const id of organizations) assert.equal(s.organizations[id]?.status, 'dissolved', id);
  for (const id of SPANISH_MILITIA_POOL_ENTITY_IDS) assert.equal(s.armedForces.entityPools[id].status, 'integrated', id);
};
assertSettled(finished);
assertSettled(saveLoad(finished));
assertSettled(advancePhase({ ...finished, phase: 'action' }));
const corrupted = saveLoad({ ...finished, ministers: settlement.ministers,
  organizations: { ...finished.organizations, MAOC: { established: true, status: 'integrated' },
    EUZKO_GUDAROSTEA: { established: true, status: 'active' },
    PSOE_MILITIA: { established: true, status: 'active' } },
  armedForces: { ...finished.armedForces, entityPools: { ...finished.armedForces.entityPools,
    fifth_regiment: { ...finished.armedForces.entityPools.fifth_regiment, status: 'active' } } } });
assertSettled(corrupted);
assert.equal(corrupted.organizations.EUZKO_GUDAROSTEA?.status, 'dissolved');
assert.deepEqual(saveLoad(corrupted).armedForces.entityPools, corrupted.armedForces.entityPools);
assert.equal(corrupted.armedForces.entityPools.republican_state.manpower,
  finished.armedForces.entityPools.republican_state.manpower);
const ongoing = { ...war, ...activateCivilWarOrganizations({ ...war, organizations: {
  ...war.organizations, PSOE_MILITIA: { established: true, status: 'dissolved' } } }) };
assert.equal(ongoing.organizations.PSOE_MILITIA?.status, 'dissolved');

// The second decree, election campaign and failed investiture cannot authorize impeachment.
const crisis = checkCoalitionDissolve({ ...peace, year: 1935, month: 11,
  activeCoalitions: peace.activeCoalitions.map(c => ({ ...c, cohesion: 0 })) });
// Start at the action phase, after acknowledging the coalition dissolution notice.
const dissolved: GameState = { ...crisis, ...presidentialDissolutionOfCortes.options[0].effect(crisis), pendingEvents: [] };
assert.equal(dissolved.dissolutionCount, 2);
assert.equal(dissolved.impeachPresidentAvailable, false);
const old = { ...dissolved, impeachPresidentAvailable: true };
const feb = { ...dissolved, year: 1936, month: 2 };
const caretaker = enterCaretakerAfterFailedElection(feb);
const playImpeachment = (s: GameState) => gameReducer(s, { type: 'PLAY_CARD', payload: impeachPresident });
for (const s of [old, saveLoad(old), feb, caretaker]) {
  assert.equal(impeachPresident.condition?.(s), false);
  assert.equal(playImpeachment(s).actionsLeft, s.actionsLeft);
  assert.ok(!impeachPresident.effect(s).currentEvent);
  assert.equal(presidentialElectionDecision.condition?.({ ...s, isPresidentImpeached: true }), false);
}
for (const s of [feb, { ...caretaker, month: 3 }]) {
  const seated = formRulingCoalitionFromElection(formCoalition(s, 'popular_front'), 'popular_front');
  assert.equal(impeachPresident.condition?.(seated), true);
  const vote = saveLoad(playImpeachment(seated));
  assert.equal(vote.currentEvent?.id, 'impeach_president_event');
  const approved = resolve(vote, 0);
  assert.equal(approved.currentEvent?.id, 'presidential_election_decision');
  assert.equal(presidentialElectionDecision.condition?.(approved), true);
  assert.equal(impeachPresident.condition?.(resolve(vote, 1)), false);
  assert.equal(saveLoad({ ...old, currentEvent: vote.currentEvent }).currentEvent, null);

  // Legacy saves after an early removal retain the interim president and the exact ballot step.
  const ballot = resolve(approved, 0);
  const delayed = saveLoad({ ...ballot, earlyElectionInProgress: true,
    generalElectionSchedule: s.generalElectionSchedule, phase: 'event' });
  assert.equal(delayed.currentEvent, null);
  assert.equal(delayed.deferredPresidentialElectionId, 'presidential_election_auto_resolve');
  const elected = formRulingCoalitionFromElection(formCoalition(saveLoad(delayed), 'popular_front'), 'popular_front');
  const resumed = apply(delayed, elected);
  assert.equal(resumed.deferredPresidentialElectionId, undefined);
  const pending = saveLoad(resumed).pendingEvents.filter(event => event.id.startsWith('presidential_election_'));
  assert.deepEqual(pending.map(event => event.id), ['presidential_election_auto_resolve']);
  assert.equal(resumed.government.president, 'Diego Martínez Barrio');
  const selected = gameReducer(resumed, { type: 'SELECT_EVENT', payload: { eventId: pending[0].id } });
  assert.equal(resolve(selected, 0).currentEvent, null);
}

// Test the card and both advisor entry points, with a save in the middle of the cooldown.
const card = cards.find(c => c.id === 'arms_acquisition')!;
const options = advisors.flatMap(a => a.actions).filter(a => a.id.endsWith('_clandestine_network'));
assert.equal(options.length, 2);
for (const source of [card, ...options]) {
  const state = { ...peace, resources: 50 };
  let s: GameState = { ...state, ...source.effect(state), currentEvent: null };
  for (let months = 6; months >= 0; months--) {
    if (months === 3) s = saveLoad(s);
    assert.equal(s.arms_acquisition_timer, months);
    assert.equal(card.condition?.(s), months === 0);
    s = advancePhase({ ...s, phase: 'action', pendingEvents: [] });
  }
  assert.equal(s.arms_acquisition_timer, 0);
}
console.log('Political transitions, postwar settlements, save repair and six-month cooldowns passed.');
