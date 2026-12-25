// Read-only diagnostic. Run with node --import tsx scripts/audit-game-mechanics.ts.
// The trace records observed behaviour. Assertions guard the replay inputs, not known bugs.
import assert from 'node:assert/strict';
import { gameReducer as dispatch } from '../src/game/reducers/gameReducer';
import { CARD_REGISTRY as cards } from '../src/game/registries/cardRegistry';
import { RESTORABLE_EVENT_REGISTRY as events } from '../src/game/registries/restorableEventRegistry';
import { SCHEDULED_EVENT_REGISTRY as scheduled } from '../src/game/registries/scheduledEventRegistry';
import { INITIAL_ADVISORS as advisors } from '../src/game/advisors';
import { PRE_START_STATE } from '../src/game/scenarios';
import { serializeGameState, deserializeGameState } from '../src/game/saveGame';
import { calculatePresidentialVotes, summarizeGeneralElection } from '../src/game/utils/election';
import { withSeed } from '../src/game/rules/rng';
import type { ForcedUnemploymentPledgeId } from '../src/game/rules/forcedUnemployment';
import type { GameState } from '../src/game/types';
import { MapFaction } from '../src/map/types_map';

const date = (s: GameState) => `${s.year}-${String(s.month).padStart(2, '0')}`;
const start = (scenario: '1931' | '1933' | '1936', difficulty: 'historical' | 'normal' = 'historical') =>
  dispatch(PRE_START_STATE, { type: 'START_GAME', payload: { scenario, difficulty } });
const card = (id: string) => {
  const definition = cards.find(c => c.id === id);
  assert.ok(definition, id);
  return definition;
};
const choose = (s: GameState, index: number) => {
  const option = s.currentEvent?.options[index];
  assert.ok(option && (!option.condition || option.condition(s)), `${date(s)} ${s.currentEvent?.id} [${index}]`);
  return dispatch(s, { type: 'RESOLVE_EVENT', payload: option.effect });
};
const play = (s: GameState, id: string, seed: number) => {
  const c = card(id);
  assert.ok(s.phase === 'action' && s.actionsLeft >= c.cost && !s.currentEvent);
  const drawn = withSeed(seed, () => dispatch(s, { type: 'DRAW_CARD', payload: c.type }));
  assert.ok(drawn.hand.some(item => item.id === id), `Check draw seed for ${id}`);
  return dispatch(drawn, { type: 'PLAY_CARD', payload: c });
};
const advise = (s: GameState, id: string, actionId: string) => {
  const advisor = s.activeAdvisors[0] ?? s.advisorPool.find(a => a.id === id);
  const action = advisor?.actions.find(a => a.id === actionId);
  assert.ok(advisor?.id === id && action && s.phase === 'action' && s.actionsLeft > 0);
  const appointed = s.activeAdvisors[0] ? s : dispatch(s, { type: 'ADD_ADVISOR', payload: { advisor, slotIndex: 0 } });
  assert.ok(appointed.activeAdvisors[0]?.id === id && action.condition(appointed));
  return dispatch(appointed, { type: 'USE_ADVISOR_ACTION', payload: { advisorId: id, actionId } });
};

type Watch = (s: GameState, id: string) => void;
const choices: Record<string, number> = {
  cnt_third_congress_2: 1, cnt_third_congress_4: 1, asturias_revolution: 1,
  wartime_power_arrangement: 1, postwar_party_fates: 2,
};

function resolveMonth(state: GameState, watch?: Watch, immersive = false, decisions = choices) {
  let s = state;
  for (let i = 0; i < 120; i++) {
    assert.ok(!s.isGameOver, `Unexpected ending at ${date(s)}`);
    const event = s.currentEvent;
    if (s.superEvent) {
      s = dispatch(s, { type: 'DISMISS_SUPER_EVENT' });
    } else if (event) {
      watch?.(s, event.id);
      if (event.id === 'cnt_forced_unemployment_resolution') {
        const view = event.renderContent?.(s, () => undefined) as {
          props: { onConfirm: (t: GameState, ids: ForcedUnemploymentPledgeId[]) => Partial<GameState> };
        };
        s = dispatch(s, { type: 'RESOLVE_EVENT', payload: t =>
          view.props.onConfirm(t, ['hours_1', 'unemployment_13']) });
      } else {
        const index = immersive && event.id === 'civil_war_setup' ? 1
          : decisions[event.id] ?? event.options.findIndex(o => !o.condition || o.condition(s));
        s = choose(s, index);
      }
    } else if (s.phase === 'event') {
      s = s.pendingEvents.length
        ? dispatch(s, { type: 'SELECT_EVENT', payload: { eventId: s.pendingEvents[0].id } })
        : dispatch(s, { type: 'CHECK_EVENT' });
    } else {
      assert.equal(s.phase, 'action');
      return s;
    }
  }
  throw Error(`Unresolved month ${date(s)} ${s.currentEvent?.id}`);
}

function advance(s: GameState) {
  let next = dispatch(s, { type: 'NEXT_PHASE' });
  if (next.phase === 'war') {
    next = dispatch(next, { type: 'END_MAP_PLAYER_TURN' });
    if (next.phase === 'war') next = dispatch(next, { type: 'NEXT_PHASE' });
  }
  assert.notEqual(date(s), date(next), 'Expected a month boundary');
  return next;
}

function until(state: GameState, stop: (s: GameState) => boolean, watch?: Watch, immersive = false) {
  let s = state;
  for (let i = 0; i < 90; i++) {
    if (stop(s)) return s;
    s = resolveMonth(advance(s), watch, immersive);
  }
  throw Error(`Replay timeout at ${date(s)}`);
}

function people() {
  const april = advise(resolveMonth(start('1931')), 'Juan García Oliver', 'revolutionary_justice');
  const july = until(april, t => date(t) === '1931-07');
  for (const [i, person] of [[0, 'franco'], [1, 'queipo'], [2, 'sanjurjo'], [6, 'zamora']] as const) {
    const branch = { ...july, wars: { ...july.wars } };
    const decision = choose(choose(play(branch, 'propaganda_by_deed', 4), 0), i);
    const result = withSeed(7, () => choose(decision, 2));
    assert.equal(result.currentEvent?.id, 'deed_success_' + person);
    const dead = resolveMonth(result);
    const restored = deserializeGameState(serializeGameState(dead), { events, cards, advisors });
    const field = `${person}Status` as const;
    assert.equal(restored[field], 'dead');
    const trace: string[] = [];
    const end = until(dead, s => s.civilWarStatus === 'ongoing', (t, id) => {
      if (person === 'zamora' && ['presidential_election_decision', 'constitution_1931', 'elections_1933'].includes(id)) {
        trace.push(`${date(t)} ${id} president=${t.government.president}, PM=${t.government.primeMinister}`);
      }
      if (person === 'sanjurjo' && ['la_sanjurjada', 'cw_step25_sanjurjo'].includes(id)) {
        trace.push(`${date(t)} ${id} status=${t[field]}`);
        if (id === 'cw_step25_sanjurjo') {
          // Isolated eligibility probe. This run did not unlock Ramón.
          const ramon = advisors.find(a => a.id === 'Ramón Franco');
          assert.ok(ramon);
          const fixture = { ...t, activeAdvisors: [ramon, null, null] };
          if (fixture.currentEvent?.options[1].condition?.(fixture)) {
            trace.push('fixture with Ramón -> ' + choose(fixture, 1).sanjurjoStatus);
          }
        }
      }
      if (person === 'franco' && ['cw_step27_franco_africa', 'cw_step28_franco_result'].includes(id)) trace.push(id);
      if (person === 'queipo' && id === 'cw_step1_sevilla_trick') trace.push(id + '=' + t[field]);
    }, true);
    console.log(person, date(end), dead[field], '->', end[field], trace,
      person === 'franco' ? { francoAfricaControl: end.francoAfricaControl } : '');
  }
}

function electionsAndTimers() {
  const october = until(resolveMonth(start('1933')), t => date(t) === '1935-10');
  const used = resolveMonth(play(october, 'arms_acquisition', 1));
  const april = until(used, t => date(t) === '1936-04');
  console.log('cooldown', date(used), used.arms_acquisition_timer, date(april), april.arms_acquisition_timer,
    { resources: april.resources, available: card('arms_acquisition').condition?.(april) });

  const december = until(october, t => date(t) === '1935-12');
  console.log('impeachment', date(december), december.generalElectionSchedule,
    { earlyElection: december.earlyElectionInProgress, available: card('impeach_president').condition?.(december) });
  if (card('impeach_president').condition?.(december)) {
    let ballot = play(december, 'impeach_president', 0);
    for (const index of [0, 1, 0, 2, 6, 1, 7]) ballot = choose(ballot, index);
    console.log('second ballot', calculatePresidentialVotes(ballot, 'azana', 'gil_robles').votes,
      choose(ballot, 0).government.president);
  }
}

function history(difficulty: 'historical' | 'normal') {
  const polls: string[] = [];
  const war = until(resolveMonth(start('1933', difficulty)), t => t.civilWarStatus === 'ongoing', (s, id) => {
    if (id === 'elections_1936') console.log(date(s), id, s.activeCoalitions.map(c => c.activeId),
      { uhp: s.journal?.journal_uhp?.status, relationPSOE: s.partyRelations.PSOE, crossroads: s.crossroads_choice });
    if (id === 'general_election_results' && s.year === 1936 && s.month === 2) {
      console.log(difficulty, '1936 seats', summarizeGeneralElection(s).coalitionCandidates.map(c => [c.coalitionId, c.seats]));
    }
    if (id === 'hung_parliament_formation') {
      const outcome = summarizeGeneralElection(s);
      const minority = s.currentEvent?.options[0].condition?.(s);
      polls.push(`${date(s)} ${outcome.leadingCoalitionId} ${outcome.governingSeats}/${outcome.totalSeats} minority=${minority}`);
    }
  });
  console.log(difficulty, 'hung parliaments', polls, 'war', date(war));
  const august = resolveMonth(advance(war));
  console.log('Olympiad', date(august), august.eventHistory.resolved.filter(id => id.startsWith('olimpiada')));
  if (difficulty === 'normal') return;

  const december = until(august, t => date(t) === '1936-12');
  console.log('Durruti', december.durrutiAlive, 'in pool',
    december.advisorPool.some(a => a.id === 'Buenaventura Durruti'));
  // Only this fixture changes the map to test surrender, cabinet and postwar logic.
  const victory = {
    ...december,
    provinces: Object.fromEntries(Object.entries(december.provinces).map(([key, p]) => [key,
      p.owner === MapFaction.NATIONALIST ? { ...p, owner: MapFaction.REPUBLICAN } : p])),
    armies: december.armies.filter(a => a.faction !== MapFaction.NATIONALIST),
  };
  let post = resolveMonth(advance(victory));
  assert.ok(post.postwarSettlement?.completedAt);
  const demobilized = (s: GameState) => Object.fromEntries(
    (['PSOE_MILITIA', 'MAOC', 'FIFTH_REGIMENT', 'POUM_MILITIA', 'DC'] as const)
      .map(id => [id, s.organizations[id]?.status]));
  const loaded = deserializeGameState(serializeGameState(post), { events, cards, advisors });
  console.log('demobilized', demobilized(post), 'loaded', demobilized(loaded));
  console.log('victory fixture', date(post), post.civilWarStatus, post.coupProgress, { trigger100: post.coupTriggered100 },
    'excluded ministers', Object.entries(post.ministers).filter(([, party]) =>
      Object.entries(post.republicanPartyStatus ?? {}).some(([id, status]) => id === party && status === 'excluded')));
  for (let i = 0; i < 39 && !post.isGameOver; i++) {
    post = advance(post);
    if (i === 0) console.log('next month', demobilized(post));
    if (post.superEvent === 'spanish_civil_war') {
      const restarted = resolveMonth(post);
      console.log('war restarted', date(post), post.coupProgress, post.civilWarStatus, '->',
        restarted.civilWarStatus, restarted.civilWarSetupCompletedAt, restarted.postwarSettlement?.completedAt);
      break;
    }
    if (!post.isGameOver) post = resolveMonth(post);
  }
  console.log('postwar follow-up', date(post), post.civilWarStatus, post.coupSystemActive, post.coupProgress);
}

// Compare the no-action run with a player who builds the Popular Front before polling.
function negotiatedElection() {
  const decisions = { ...choices, crossroads_uprising_alliance: 1 };
  let s = resolveMonth(start('1933', 'normal'));
  const actions: string[] = [];
  const watch: Watch = (current, id) => {
    if (id === 'crossroads_uprising_alliance') console.log('UHP', date(current), current.partyRelations.PSOE);
    if (id === 'general_election_results' && current.year === 1936) {
      console.log('alternative election', date(current), summarizeGeneralElection(current).coalitionCandidates
        .map(c => [c.coalitionId, c.seats]));
    }
  };
  while (date(s) < '1936-02' && s.civilWarStatus === 'not_started') {
    if (s.advisorActionTimer <= 0 && s.partyRelations.PSOE < 70 && !s.crossroads_choice) {
      s = advise(s, 'mariano_rodriguez', 'pragmatic_compromise');
      actions.push(date(s));
    }
    s = resolveMonth(advance(s), watch, false, decisions);
  }
  console.log('alternative cabinet', actions, date(s), s.crossroads_choice, s.rulingCoalition, s.generalElectionSchedule.reason);
}

function openings() {
  const previous = start('1931');
  const before = previous.wars.spanish_civil_war;
  const war = resolveMonth(start('1936'));
  const menu = dispatch(war, { type: 'RETURN_TO_START' });
  const fresh = dispatch(menu, { type: 'START_GAME', payload: { scenario: '1931', difficulty: 'historical' } });
  console.log('shared wars', before, previous.wars.spanish_civil_war, fresh.wars, fresh.civilWarStatus, fresh.activeWar);
  console.log('1936', { calvoSotelo: war.calvoSoteloStatus, split: war.treintistasLeft, ps: war.ps_founded,
    pestana: war.advisorPool.some(a => a.id === 'Ángel Pestaña') });
  for (const [id, action] of [['Ángel Pestaña', 'prepare_the_party'], ['orobon_fernandez', 'improve_ugt_relations']]) {
    if (!war.advisorPool.some(a => a.id === id)) continue;
    const after = advise(war, id, action);
    console.log(id, action, 'AP', war.actionsLeft, '->', after.actionsLeft, 'PRRevS', after.prrevsConstructionLevel);
  }
}

console.log('registry', { scheduled: scheduled.length, events: events.length, cards: cards.length,
  options: events.reduce((n, e) => n + e.options.length, 0), advisors: advisors.length });
for (const probe of [openings, people, electionsAndTimers, () => history('historical'), () => history('normal'), negotiatedElection]) {
  withSeed(42, probe);
}
