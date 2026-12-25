// Run with node --import tsx scripts/test-character-continuity.ts
import assert from 'node:assert/strict';
import type { GameEvent, GameState } from '../src/game/types';
import { createScenarioState } from '../src/game/scenarios';
import { gameReducer } from '../src/game/reducers/gameReducer';
import { selectEventModalViewModel } from '../src/game/selectors';
import { serializeGameState, deserializeGameState } from '../src/game/saveGame';
import { RESTORABLE_EVENT_REGISTRY as events } from '../src/game/registries/restorableEventRegistry';
import { CARD_REGISTRY as cards } from '../src/game/registries/cardRegistry';
import { INITIAL_ADVISORS as advisors } from '../src/game/advisors';
import { MapFaction } from '../src/map/types_map';

const getEvent = (id: string) => {
  const event = events.find(e => e.id === id);
  assert.ok(event, id);
  return event;
};
const saveLoad = (state: GameState) =>
  deserializeGameState(serializeGameState(state), { events, cards, advisors });
const resolve = (state: GameState, index: number) => {
  const option = state.currentEvent?.options[index];
  assert.ok(option && (!option.condition || option.condition(state)), state.currentEvent?.id);
  return gameReducer(state, { type: 'RESOLVE_EVENT', payload: option.effect });
};
const text = (state: GameState, event: GameEvent) => (['en', 'zh'] as const).map(language => {
  const view = selectEventModalViewModel({ ...state, language }, event);
  return [view.title, view.description, ...view.options.map(o => o.text),
    event.renderContent?.({ ...state, language })].join(' ');
}).join(' ');

const july = createScenarioState('1936', 'historical', 'zh');
const opening = gameReducer(july, { type: 'DISMISS_SUPER_EVENT' });
assert.equal(opening.currentEvent?.id, 'civil_war_setup');
const dead: GameState = { ...opening, queipoStatus: 'dead', sanjurjoStatus: 'dead',
  francoStatus: 'dead', francoAfricaControl: false, zamoraStatus: 'dead' };
const ramon = advisors.find(a => a.id === 'Ramón Franco')!;
const orobon = advisors.find(a => a.id === 'orobon_fernandez')!;
const durruti = advisors.find(a => a.id === 'Buenaventura Durruti')!;
assert.ok(ramon && orobon && durruti);

// Play both opening modes to completion, including the cases where only one figure died.
for (const mode of [0, 1]) {
  for (const source of [opening, dead, { ...opening, francoStatus: 'dead' } as const,
    { ...opening, sanjurjoStatus: 'dead' } as const, { ...opening, queipoStatus: 'dead' } as const]) {
    let s = resolve({ ...source, activeAdvisors: [ramon, null, null] }, mode);
    const seen: string[] = [];
    while (s.currentEvent?.id.startsWith('cw_step')) {
      const e = s.currentEvent;
      assert.ok(seen.length < 32, 'setup loop');
      seen.push(e.id);
      if (source.francoStatus === 'dead' && e.id === 'cw_step26_sanjurjo_result') {
        assert.doesNotMatch(text(s, e), /Franco|佛朗哥/);
      }
      if (source.queipoStatus === 'dead' && e.id === 'cw_step2_sevilla_result') {
        assert.doesNotMatch(text(s, e), /Queipo|利亚诺/);
      }
      s = resolve(s, e.options.findIndex(o => !o.condition || o.condition(s)));
    }
    if (mode === 1) {
      assert.ok(seen.includes('cw_step31_summary'));
      assert.equal(seen.includes('cw_step1_sevilla_trick'), source.queipoStatus !== 'dead');
      assert.equal(seen.includes('cw_step25_sanjurjo'), source.sanjurjoStatus !== 'dead');
      assert.equal(seen.includes('cw_step27_franco_africa'), source.francoStatus !== 'dead');
    }
    assert.equal(s.queipoStatus, source.queipoStatus === 'dead' ? 'dead' : 'nationalist');
    assert.equal(s.provinces.sevilla.owner, source.queipoStatus === 'dead' ? MapFaction.REPUBLICAN : MapFaction.NATIONALIST);
    assert.equal(s.francoStatus, source.francoStatus === 'dead' ? 'dead' : 'nationalist');
    assert.equal(s.francoAfricaControl, source.francoStatus !== 'dead');
    assert.equal(s.sanjurjoStatus, 'dead');
    assert.ok(s.civilWarSetupCompletedAt);
  }
}

const revolt = getEvent('la_sanjurjada');
assert.doesNotMatch(text(dead, revolt), /Sanjurj|桑胡尔霍/);
assert.match(text(opening, revolt), /桑胡尔霍/);
assert.equal(revolt.options[0].effect(dead).coupSystemActive, true);
assert.doesNotMatch(text(dead, getEvent('nationalist_franco_alignment')), /Franco|Sanjurjo|佛朗哥|桑胡尔霍/);
assert.doesNotMatch(text(dead, getEvent('jabali')), /Francisco Franco commanded|弗朗西斯科·佛朗哥正在/);
assert.doesNotMatch(text({ ...dead, primoDeRiveraStatus: 'dead' }, getEvent('birth_of_fe_de_las_jons')),
  /José Antonio|何塞·安东尼奥/);
const primary = getEvent('presidential_election_primary');
assert.equal(primary.options[1].condition?.({ ...dead, ramon_franco_campaign_count: 3 }), true);
assert.match(text(dead, primary), /Ramón Franco/);
for (const id of ['elections_1933', 'nombela_scandal']) {
  assert.doesNotMatch(text(dead, getEvent(id)), /Zamora|萨莫拉/);
}
const withRamon: GameState = { ...dead, activeAdvisors: [ramon, null, null] };
assert.equal(getEvent('cw_step25_sanjurjo').options[1].condition?.(withRamon), false);
assert.equal(getEvent('cw_step25_sanjurjo').options[1].condition?.({ ...withRamon, sanjurjoStatus: 'alive' }), true);
assert.equal(ramon.actions[0].condition(withRamon), false);
assert.equal(cards.find(c => c.id === 'impeach_president')!.condition?.({
  ...dead, civilWarStatus: 'not_started', isPresidentImpeached: false, impeachPresidentAvailable: true,
}), false);

// Recover old snapshots with an overwritten death and an obsolete personal scene.
for (const [id, expected] of [
  ['cw_step1_sevilla_trick', 'cw_step2_sevilla_result'],
  ['cw_step25_sanjurjo', 'cw_step29_navy'],
  ['cw_step26_sanjurjo_result', 'cw_step29_navy'],
  ['cw_step27_franco_africa', 'cw_step29_navy'],
  ['cw_step28_franco_result', 'cw_step29_navy'],
]) {
  const stale: GameState = { ...opening, currentEvent: getEvent(id), queipoStatus: 'nationalist',
    sanjurjoStatus: 'alive', francoStatus: 'nationalist', francoAfricaControl: true,
    eventHistory: { triggered: ['deed_success_franco'], resolved: ['deed_success_queipo', 'deed_success_sanjurjo'] } };
  for (const s of [saveLoad(stale), gameReducer(july, { type: 'LOAD_STATE', payload: stale })]) {
    assert.equal(s.currentEvent?.id, expected);
    assert.equal(s.queipoStatus, 'dead');
    assert.equal(s.sanjurjoStatus, 'dead');
    assert.equal(s.francoStatus, 'dead');
    assert.equal(s.francoAfricaControl, false);
    assert.ok(resolve(s, 0).currentEvent);
  }
}
// A just-resolved historical death still has a legitimate result page.
const crash = resolve({ ...opening, currentEvent: getEvent('cw_step25_sanjurjo') }, 0);
assert.equal(saveLoad(crash).currentEvent?.id, 'cw_step26_sanjurjo_result');
const survivor = resolve({ ...opening, activeAdvisors: [ramon, null, null],
  currentEvent: getEvent('cw_step25_sanjurjo') }, 1);
assert.equal(saveLoad(survivor).sanjurjoStatus, 'alive');
assert.equal(resolve(saveLoad(survivor), 0).currentEvent?.id, 'cw_step29_navy');
const oldText = saveLoad({ ...dead, currentEvent: { ...revolt, title: 'La Sanjurjada',
  titleZh: '桑胡尔霍事件', description: 'Sanjurjo', descriptionZh: '桑胡尔霍' } });
assert.doesNotMatch(text(oldText, oldText.currentEvent!), /Sanjurj|桑胡尔霍/);

const early = createScenarioState('1931', 'normal', 'en');
const interim = saveLoad({ ...early, zamoraStatus: 'dead' });
assert.equal(interim.government.president, 'Diego Martínez Barrio');
assert.doesNotMatch(interim.government.primeMinister, /Zamora/);
const june: GameState = { ...early, year: 1936, month: 6, phase: 'action', pendingEvents: [],
  currentEvent: null, activeAdvisors: [orobon, null, null], advisorPool: early.advisorPool.filter(a => a !== orobon) };
assert.ok(early.advisorPool.some(a => a.id === orobon.id));
const next = gameReducer(june, { type: 'NEXT_PHASE' });
assert.equal(next.month, 7);
assert.equal(next.calvoSoteloStatus, 'alive');
assert.equal(july.calvoSoteloStatus, 'dead');
const legacy = saveLoad({ ...july, calvoSoteloStatus: 'alive', durrutiAlive: false,
  activeAdvisors: [orobon, durruti, null], advisorPool: [...july.advisorPool, orobon] });
assert.equal(legacy.calvoSoteloStatus, 'dead');
for (const s of [july, next, legacy]) {
  for (const advisor of s === legacy ? [orobon, durruti] : [orobon]) {
    assert.ok(![...s.activeAdvisors, ...s.advisorPool].some(a => a?.id === advisor.id));
    assert.equal(gameReducer(s, { type: 'ADD_ADVISOR', payload: { advisor, slotIndex: 0 } }), s);
  }
}
console.log('Character continuity: openings, event text, succession, advisors and saves passed.');
