import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DomesticPolicyModal } from '../src/components/DomesticPolicyModal';
import { WomensRightsPanel } from '../src/components/WomensRightsPanel';
import { evaluateAchievements } from '../src/game/achievementConditions';
import { getOptionEffectPreview } from '../src/game/effectPreview';
import { divorceLaw1932 } from '../src/game/events/divorce_law_1932';
import { healthReform } from '../src/game/government_affairs/health_reform';
import { LAW_LEVEL_LIMITS, getPartyLawSatisfaction } from '../src/game/lawStances';
import { calculateMonthlyEconomy } from '../src/game/rules/economy';
import { calculateMonthlyPolicyEffects } from '../src/game/rules/policy';
import { getWomensSuffrage } from '../src/game/rules/womensRights';
import { deserializeGameState, serializeGameState } from '../src/game/saveGame';
import { migrateWomensRights } from '../src/game/saveMigrations';
import { createScenarioState } from '../src/game/scenarios';
import type { GameState } from '../src/game/types';

const base = createScenarioState('1931', 'normal', 'zh');
const policy = base.domesticPolicy;
assert.equal(LAW_LEVEL_LIMITS.abortion_rights, 1);
assert.equal(LAW_LEVEL_LIMITS.divorce_rights, 1);
assert.equal('womens_rights' in LAW_LEVEL_LIMITS, false);

for (const political_rights of [0, 1, 2, 3]) {
  for (const abortion_rights of [0, 1]) {
    for (const divorce_rights of [0, 1]) {
      const domesticPolicy = { ...policy, political_rights, abortion_rights, divorce_rights, education_institutions: 3 };
      const state: GameState = {
        ...base, domesticPolicy, ateneos_established: 5,
        organizations: { ...base.organizations, ML: { ...base.organizations.ML, established: true, status: 'active' } },
      };
      assert.equal(getWomensSuffrage(domesticPolicy), ['none', 'none', 'limited', 'universal'][political_rights]);
      const expected = political_rights === 3 && abortion_rights === 1 && divorce_rights === 1;
      const unlocked = evaluateAchievements(state);
      for (const id of ['A_MUJERES', 'A_CULTURAL_REV']) assert.equal(unlocked.includes(id), expected, id);
      const spent = calculateMonthlyEconomy(state).expenditure.womensRights;
      assert.equal(spent, (abortion_rights * 5 + divorce_rights * 10) / 100);
      const baseline = calculateMonthlyPolicyEffects({
        ...state, domesticPolicy: { ...domesticPolicy, abortion_rights: 0, divorce_rights: 0 },
      }).stats.republicanAuthority;
      const result = calculateMonthlyPolicyEffects(state).stats.republicanAuthority;
      assert.ok(Math.abs(result - baseline - (divorce_rights * 0.3 - abortion_rights * 0.5)) < 1e-6);
    }
  }
}

const scores = getPartyLawSatisfaction(base, 'CNT_FAI');
const weighted = Object.entries(scores.contributions).reduce((sum, [id, score]) =>
  sum + score * (id === 'abortion_rights' || id === 'divorce_rights' ? 0.5 : 1), 0);
assert.equal(scores.overall, Math.round(weighted / 14));
const health = healthReform.effect(base).currentEvent!;
assert.ok(getOptionEffectPreview(base, health.options[0]).some(line => line.textZh === '承认堕胎权'));
assert.ok(getOptionEffectPreview(base, divorceLaw1932.options[0]).some(line => line.textZh === '承认离婚权'));

const legacy = (level: number) => {
  const { abortion_rights, divorce_rights, ...other } = policy;
  return { ...base, domesticPolicy: { ...other, womens_rights: level } } as unknown as GameState;
};
for (const level of [0, 1, 2, 3, 4]) {
  const migrated = migrateWomensRights(legacy(level));
  assert.equal(migrated.domesticPolicy.abortion_rights, Number(level >= 3));
  assert.equal(migrated.domesticPolicy.divorce_rights, Number(level >= 2));
  assert.equal(migrated.domesticPolicy.political_rights, 1);
  assert.ok(!('womens_rights' in migrated.domesticPolicy));
  assert.deepEqual(migrateWomensRights(migrated), migrated);
}
const missed = legacy(1);
missed.eventHistory = { triggered: [divorceLaw1932.id], resolved: [divorceLaw1932.id] };
assert.equal(migrateWomensRights(missed).domesticPolicy.divorce_rights, 1);
const mixed = legacy(4);
mixed.domesticPolicy.abortion_rights = 0;
assert.equal(migrateWomensRights(mixed).domesticPolicy.abortion_rights, 0);

// Load an old choice in progress, a queued law, and the nested undo snapshot.
const runtime = { cards: [healthReform], advisors: [], events: [divorceLaw1932] };
const savedState: GameState = {
  ...legacy(1), hand: [], actionDeck: [], governmentDeck: [], militaryDeck: [], discard: [],
  advisorPool: [], activeAdvisors: [null, null, null], pendingEvents: [divorceLaw1932],
  currentEvent: { ...health, options: health.options.map(o => ({ ...o, subtitleZh: '女性权利 +1' })) },
};
savedState.easyUndoState = { ...savedState, currentEvent: null, domesticPolicy: legacy(3).domesticPolicy };
const restored = deserializeGameState(serializeGameState(savedState), runtime);
assert.equal(restored.easyUndoState!.domesticPolicy.abortion_rights, 1);
assert.equal(restored.domesticPolicy.abortion_rights, 0);
const restoredOption = restored.currentEvent!.options[0];
assert.match(String(restoredOption.subtitleZh), /承认堕胎权/);
assert.equal(restoredOption.condition!(restored), true);
const abortionFirst = { ...restored, ...restoredOption.effect(restored) };
const roundTrip = deserializeGameState(serializeGameState(abortionFirst), runtime);
assert.equal(roundTrip.domesticPolicy.divorce_rights, 0);
assert.equal(roundTrip.domesticPolicy.abortion_rights, 1);
assert.equal(roundTrip.currentEvent!.options[0].condition!(roundTrip), false);
assert.equal(roundTrip.pendingEvents[0].options[0].effect(roundTrip).domesticPolicy!.divorce_rights, 1);

for (const isZh of [true, false]) {
  const overview = renderToStaticMarkup(React.createElement(DomesticPolicyModal, { isOpen: true, state: base, isZh, onClose: () => {} }));
  const sections = overview.match(/<section\b[^>]*>[\s\S]*?<\/section>/g) ?? [];
  assert.equal(sections.length, 4);
  const headings = isZh
    ? ['社会经济', '社会权利', '社会安全', '女性权利']
    : ['Socioeconomics', 'Social Rights', 'Social Security', 'Women’s Rights'];
  sections.forEach((section, index) => assert.ok(section.includes(headings[index])));
  assert.match(sections[3], /col-span-full/);
  assert.equal(sections[3].split('<dt ').length - 1, 3);
  for (const label of isZh ? ['堕胎权', '离婚权', '女性选举权'] : ['Abortion rights', 'Divorce rights', 'Women’s suffrage']) {
    assert.ok(sections[3].includes(label));
    assert.ok(!sections[1].includes(label));
  }
  assert.doesNotMatch(overview, /(?:abortion|divorce)_rights_\d.png/);
  for (const political_rights of [0, 1, 2, 3]) {
    const detail = renderToStaticMarkup(React.createElement(WomensRightsPanel, {
      policy: { ...policy, political_rights }, isZh, expanded: true, onOpen: () => {},
    }));
    assert.equal(detail.split('<article').length - 1, 3);
    const labels = isZh ? ['堕胎权', '离婚权', '女性选举权', '查看政治权利'] : ['Abortion rights', 'Divorce rights', 'Women’s suffrage', 'View Political Rights'];
    for (const label of labels) assert.ok(detail.includes(label), label);
    const statuses = isZh ? ['未获选举权', '未获选举权', '有限选举权', '完全普选'] : ['No vote', 'No vote', 'Limited', 'Universal'];
    assert.ok(detail.includes(statuses[political_rights]));
  }
}
console.log('Women’s rights combinations, achievements, monthly effects, previews, legacy saves and bilingual panels passed.');
