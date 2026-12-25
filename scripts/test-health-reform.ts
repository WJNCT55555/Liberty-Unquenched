/**
 * 公共卫生改革卡的回归测试。
 *
 * 覆盖：
 *  1. 触发条件（CNT 参政 + 卫生部长是 CNT + 冷却归零）；
 *  2. 独立立法、重复选择保护与原有冷却；
 *  3. 两种立法顺序、离婚法日期及女性选举权归属；
 *  4. 两条路线的进度、资源与冷却；
 *  5. 12 个部委各有对应的政府卡，另有弹劾总统和委员会方略。
 */
import assert from 'node:assert/strict';
import React from 'react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { gameReducer } from '../src/game/reducers/gameReducer';
import { PRE_START_STATE } from '../src/game/scenarios';
import type { GameState } from '../src/game/types';
import { CARD_REGISTRY } from '../src/game/registries/cardRegistry';
import { CABINET_FIELDS, CABINET_OFFICE_LABELS } from '../src/game/rules/cabinet';
import { constitution1931 } from '../src/game/events/constitution_1931';
import { healthReform } from '../src/game/government_affairs/health_reform';
import { divorceLaw1932 } from '../src/game/events/divorce_law_1932';
import { updateCoalitions } from '../src/game/utils';

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
let checks = 0;
const test = (name: string, fn: () => void) => { fn(); checks++; console.log(`PASS ${name}`); };

const seed = (scenario: GameState['scenario'] = '1936'): GameState => ({
  ...gameReducer(copy(PRE_START_STATE), { type: 'START_GAME', payload: { scenario, difficulty: 'normal' } }),
  year: 1936, month: 9, phase: 'action', actionsLeft: 2,
  superEvent: null, currentEvent: null, pendingEvents: [],
  eventHistory: { triggered: [], resolved: [] },
});

const withHealthMinister: GameState = {
  ...seed(),
  cntStance: 'govern',
  ministers: { ...seed().ministers, health: 'CNT' },
  health_timer: 0,
};

const eventOf = (state: GameState) => healthReform.effect(state).currentEvent!;
const optionState = (state: GameState, index: number): GameState => ({
  ...state,
  ...eventOf(state).options[index].effect(state),
});

test('卡已注册，触发条件与规格一致', () => {
  assert.ok(CARD_REGISTRY.some(card => card.id === 'health_reform'), '卡必须在注册表里');
  assert.equal(healthReform.type, 'Government');
  assert.equal(healthReform.cost, 1);
  assert.equal(healthReform.condition!({ ...withHealthMinister, cntStance: 'oppose' }), false);
  assert.equal(healthReform.condition!({ ...withHealthMinister, cntStance: 'cooperate' }), false);
  assert.equal(healthReform.condition!({
    ...withHealthMinister,
    ministers: { ...withHealthMinister.ministers, health: 'PSOE' },
  }), false);
  assert.equal(healthReform.condition!({ ...withHealthMinister, health_timer: 4 }), false);
  assert.equal(healthReform.condition!(withHealthMinister), true);
});

test('堕胎权独立生效，已合法化时禁用，重复结算无效果', () => {
  const option = eventOf(withHealthMinister).options[0];
  for (const divorce_rights of [0, 1]) {
    for (const political_rights of [0, 1, 2, 3]) {
      const start = {
        ...withHealthMinister,
        domesticPolicy: { ...withHealthMinister.domesticPolicy, divorce_rights, political_rights },
      };
      assert.equal(option.condition!(start), true);
      const after = optionState(start, 0);
      assert.equal(after.domesticPolicy.abortion_rights, 1);
      assert.equal(after.domesticPolicy.divorce_rights, divorce_rights);
      assert.equal(after.domesticPolicy.political_rights, political_rights);
      assert.equal(option.condition!(after), false);
      assert.ok(option.unavailableSubtitleZh!(after).includes('已合法化'));
      assert.deepEqual(option.effect(after), {});
      assert.equal(optionState(start, 1).domesticPolicy.abortion_rights, 0);
    }
  }
});

test('两条路线：堕胎合法化（进度 +3、冷却 8、不花资源）与保持现状（进度不变、冷却 6）', () => {
  const start: GameState = {
    ...withHealthMinister,
    resources: 3,
    domesticPolicy: { ...withHealthMinister.domesticPolicy, health_reform_progress: 40 },
  };
  const abortion = optionState(start, 0);
  const hold = optionState(start, 1);

  assert.equal(abortion.domesticPolicy.health_reform_progress, 43);
  assert.equal(hold.domesticPolicy.health_reform_progress, 40, '保持现状不推进进度');
  assert.equal(abortion.health_timer, 8);
  assert.equal(hold.health_timer, 6);
  // 堕胎合法化不花资源；保持现状同样不花
  assert.equal(abortion.resources, 3);
  assert.equal(hold.resources, 3);
  // 这张卡现在只有两个选项，且都不需要资源门槛
  assert.equal(eventOf(start).options.length, 2);
  for (const option of eventOf(start).options) {
    assert.equal(option.condition ? option.condition(start) : true, true);
  }
});

test('保持现状的代价：工人与知识分子支持下降、官僚化与政变进度上升', () => {
  const start: GameState = withHealthMinister;
  const hold = optionState(start, 1);
  assert.ok(hold.classes.Obreros.support.CNT_FAI < start.classes.Obreros.support.CNT_FAI,
    '工人对 CNT 的支持应下降');
  assert.ok(hold.classes.Intelectuales.support.CNT_FAI < start.classes.Intelectuales.support.CNT_FAI,
    '知识分子对 CNT 的支持应下降');
  assert.ok(hold.stats.bureaucratization > start.stats.bureaucratization, '官僚化应上升');
  assert.ok(hold.stats.revolutionaryFervor < start.stats.revolutionaryFervor, '革命热情应下降');
  assert.ok(hold.coupProgress > start.coupProgress, '政变进度应上升');
  assert.ok(hold.factions.Puristas.influence > start.factions.Puristas.influence);
  // 保持现状不动阵线承诺度
  assert.deepEqual(hold.activeCoalitions, start.activeCoalitions);
});

test('进度封顶 100，缺失字段按 0 处理（旧存档兼容）', () => {
  const nearly: GameState = {
    ...withHealthMinister,
    domesticPolicy: { ...withHealthMinister.domesticPolicy, health_reform_progress: 99 },
  };
  assert.equal(optionState(nearly, 0).domesticPolicy.health_reform_progress, 100);
  assert.equal(optionState(nearly, 1).domesticPolicy.health_reform_progress, 99, '保持现状不该越界或改动');

  const legacy = { ...withHealthMinister, domesticPolicy: { ...withHealthMinister.domesticPolicy } };
  delete (legacy.domesticPolicy as Record<string, unknown>).health_reform_progress;
  assert.equal(optionState(legacy, 0).domesticPolicy.health_reform_progress, 3);
  assert.equal(optionState(legacy, 1).domesticPolicy.health_reform_progress, 0);
});

test('堕胎合法化压低神职人员支持并推高政变进度，但不直接写阵线承诺度', () => {
  // 先给神职人员一个可被削掉的 CNT 支持基数，否则初始 0 之下订阅再减也不会动。
  const base = withHealthMinister;
  const start: GameState = {
    ...base,
    classes: {
      ...base.classes,
      Clero: {
        support: { ...base.classes.Clero.support, CNT_FAI: 5, AP: (base.classes.Clero.support.AP ?? 0) - 5 },
      },
    },
  };
  const before = start.classes.Clero.support.CNT_FAI;
  const after = optionState(start, 0);
  assert.equal(before, 5, '前置条件：神职人员对 CNT 的支持应为 5');
  assert.equal(after.classes.Clero.support.CNT_FAI, 0, '神职人员对 CNT 的支持应下降 5');
  assert.ok(after.coupProgress > start.coupProgress, '政变进度应上升');
  // 工人与知识分子的支持上升
  assert.ok(after.classes.Obreros.support.CNT_FAI > start.classes.Obreros.support.CNT_FAI);
  assert.ok(after.classes.Intelectuales.support.CNT_FAI > start.classes.Intelectuales.support.CNT_FAI);
  // 承诺度不变，因此重算后的凝聚力与使用前一致
  assert.deepEqual(after.activeCoalitions, start.activeCoalitions);
  assert.equal(
    updateCoalitions(after).find(c => c.activeId === after.rulingCoalition)!.cohesion,
    updateCoalitions(start).find(c => c.activeId === start.rulingCoalition)!.cohesion,
  );
});

test('事件内容：进度条与两条路线都能渲染，中英文都有文案', () => {
  const state = withHealthMinister;
  for (const language of ['en', 'zh'] as const) {
    const localized = { ...state, language };
    const event = eventOf(localized);
    const markup = renderToStaticMarkup(event.renderContent!(localized) as React.ReactElement);
    assert.ok(markup.includes(language === 'zh' ? '公共卫生改革进度' : 'Public health reform progress'));
    assert.equal(event.options.length, 2);
    assert.deepEqual(
      event.options.map(option => (language === 'zh' ? option.textZh : option.text)),
      language === 'zh' ? ['推动堕胎合法化', '保持现状'] : ['Legalize abortion under regulated medical care.', 'Leave public health as it is.'],
    );
    for (const option of event.options) {
      assert.ok(typeof option.text === 'string' && option.text.length > 0);
      assert.ok(typeof option.subtitle === 'string' && option.subtitle!.length > 0);
      if (language === 'zh') assert.ok(typeof option.textZh === 'string' && option.textZh!.length > 0);
    }
  }
});

test('离婚法只需到期且未立法，两种先后顺序结果一致', () => {
  const start = {
    ...withHealthMinister, year: 1932, month: 2,
    domesticPolicy: { ...withHealthMinister.domesticPolicy, divorce_rights: 0, political_rights: 1 },
  };
  assert.equal(divorceLaw1932.condition!({ ...start, month: 1 }), false);
  assert.equal(divorceLaw1932.options.length, 1);
  const enactDivorce = (state: GameState) => {
    assert.equal(divorceLaw1932.condition!(state), true);
    const patch = divorceLaw1932.options[0].effect(state);
    assert.deepEqual(patch, { domesticPolicy: { ...state.domesticPolicy, divorce_rights: 1 } });
    const enacted = { ...state, ...patch };
    assert.equal(divorceLaw1932.condition!(enacted), false);
    assert.deepEqual(divorceLaw1932.options[0].effect(enacted), patch);
    return enacted;
  };
  const firstDivorce = optionState(enactDivorce(start), 0);
  const firstAbortion = enactDivorce(optionState(start, 0));
  assert.deepEqual(firstDivorce.domesticPolicy, firstAbortion.domesticPolicy);
  assert.equal(firstDivorce.domesticPolicy.abortion_rights, 1);
  assert.equal(firstDivorce.domesticPolicy.divorce_rights, 1);
  assert.equal(firstDivorce.domesticPolicy.political_rights, 1);
});

test('两个制宪选项仅通过政治权利改变女性选举权', () => {
  const base = seed('1931');
  for (const option of constitution1931.options) {
    for (const abortion_rights of [0, 1]) {
      const state = { ...base, domesticPolicy: { ...base.domesticPolicy, abortion_rights } };
      const next = option.effect(state).domesticPolicy!;
      assert.equal(next.political_rights, 2);
      assert.equal(next.abortion_rights, abortion_rights);
      assert.equal(next.divorce_rights, 0);
    }
  }
});

test('结构断言：12 个部委各有政府卡，弹劾总统和委员会方略独立于部委', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(full)) files.push(full);
    }
  };
  walk(join(process.cwd(), 'src', 'game', 'government_affairs'));

  const uncovered: string[] = [];
  for (const field of CABINET_FIELDS) {
    const covered = files.some(file => readFileSync(file, 'utf8').includes(`ministers.${field}`));
    if (!covered) uncovered.push(`${field}（${CABINET_OFFICE_LABELS[field][1]}）`);
  }
  assert.deepEqual(uncovered, [], `仍无政府卡的部委：${uncovered.join('、')}`);

  // 弹劾总统由弹劾条件控制，委员会方略由自由公社联邦政体解锁。
  const exemptions = CARD_REGISTRY
    .filter(card => card.type === 'Government')
    .filter(card => !CABINET_FIELDS.some(field => {
      const file = files.find(f => f.endsWith(`${card.id}.ts`) || f.endsWith(`${card.id}.tsx`));
      return file ? readFileSync(file, 'utf8').includes(`ministers.${field}`) : false;
    }))
    .map(card => card.id);
  assert.deepEqual(exemptions.sort(), ['commune_strategy', 'impeach_president']);
});

console.log(`\nHealth reform: ${checks} checks passed.`);
