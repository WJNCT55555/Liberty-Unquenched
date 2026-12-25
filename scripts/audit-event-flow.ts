/**
 * Read-only flow diagnostics. Run with node --import tsx scripts/audit-event-flow.ts
 * Add --strict to exit nonzero on broken invariants. Fixtures are labeled separately.
 */
import assert from 'node:assert/strict';
import { INITIAL_ADVISORS as advisors } from '../src/game/advisors';
import { JOURNAL_ENTRIES } from '../src/game/journal';
import { gameReducer as dispatch } from '../src/game/reducers/gameReducer';
import { CARD_REGISTRY as cards } from '../src/game/registries/cardRegistry';
import { RESTORABLE_EVENT_REGISTRY as events } from '../src/game/registries/restorableEventRegistry';
import { SCHEDULED_EVENT_REGISTRY } from '../src/game/registries/scheduledEventRegistry';
import { withSeed } from '../src/game/rules/rng';
import { deserializeGameState, serializeGameState } from '../src/game/saveGame';
import { PRE_START_STATE } from '../src/game/scenarios';
import { selectAdvisorPanelViewModel as panel } from '../src/game/selectors';
import type { GameState } from '../src/game/types';
import { calculatePresidentialVotes } from '../src/game/utils/election';

let issues = 0;
function check(ok: boolean, detail: string) {
  if (!ok) issues++;
  console.log(ok ? 'PASS' : 'FAIL', detail);
}

function start(scenario: '1931' | '1933' | '1936', difficulty: 'normal' | 'historical' = 'normal') {
  return dispatch({ ...PRE_START_STATE, language: 'zh' }, { type: 'START_GAME', payload: { scenario, difficulty } });
}

function open(state: GameState, eventId: string) {
  const next = dispatch(state, { type: 'SELECT_EVENT', payload: { eventId } });
  assert.equal(next.currentEvent?.id, eventId);
  return next;
}

function choose(state: GameState, index: number) {
  const option = state.currentEvent?.options[index];
  assert(option && (!option.condition || option.condition(state)), `Unavailable: ${state.currentEvent?.id}[${index}]`);
  return dispatch(state, { type: 'RESOLVE_EVENT', payload: option.effect });
}

// Follow the first available option. No state edits, cards or advisor actions in this driver.
function playUntil(s: GameState, year: number, month: number) {
  for (let i = 0; i < 500 && !s.isGameOver; i++) {
    if (s.superEvent) s = dispatch(s, { type: 'DISMISS_SUPER_EVENT' });
    else if (s.currentEvent) s = choose(s, s.currentEvent.options.findIndex(o => !o.condition || o.condition(s)));
    else if (s.phase === 'event') s = s.pendingEvents.length ? open(s, s.pendingEvents[0].id) : dispatch(s, { type: 'CHECK_EVENT' });
    else if (s.year === year && s.month === month) return s;
    else s = advance(s);
  }
  throw Error(`Could not reach ${year}-${month}, stopped at ${s.year}-${s.month} ${s.currentEvent?.id}`);
}

function advance(s: GameState) {
  let next = dispatch(s, { type: 'NEXT_PHASE' });
  if (next.phase === 'war') {
    next = dispatch(next, { type: 'END_MAP_PLAYER_TURN' });
    if (next.phase === 'war') next = dispatch(next, { type: 'NEXT_PHASE' });
  }
  return next;
}

function playCard(state: GameState, id: string, seed: number) {
  const card = cards.find(c => c.id === id);
  assert(card);
  const drawn = withSeed(seed, () => dispatch(state, { type: 'DRAW_CARD', payload: card.type }));
  const inHand = drawn.hand.find(c => c.id === id);
  assert(inHand, `Draw seed ${seed} did not produce ${id}`);
  return dispatch(drawn, { type: 'PLAY_CARD', payload: inHand });
}

// Check both the disabled button and a stale request sent directly to the reducer.
function checkInterruption(state: GameState, actionId: string) {
  const id = state.currentEvent?.id;
  assert(id);
  const pool = panel(state, null);
  const advisor = pool.advisorPool.find(a => a.actions.some(x => x.id === actionId));
  assert(advisor && pool.emptySlot >= 0);
  const assigned = dispatch(state, { type: 'ADD_ADVISOR', payload: { advisor, slotIndex: pool.emptySlot } });
  const selected = panel(assigned, advisor.id).selectedActions.find(x => x.action.id === actionId);
  assert(selected?.meetsCondition && assigned.actionsLeft > 0);
  const after = dispatch(assigned, { type: 'USE_ADVISOR_ACTION', payload: { advisorId: advisor.id, actionId } });
  const resolved = after.eventHistory.resolved.includes(id);
  check(!selected.isAvailable && after === assigned && !resolved && after.currentEvent?.id === id,
    `${id} + 顾问 ${advisor.id} → current=${after.currentEvent?.id ?? '∅'} resolved=${resolved} AP=${after.actionsLeft}`);
  return after;
}

console.log(`排程 ${SCHEDULED_EVENT_REGISTRY.length} / 可恢复 ${events.length} / 日志 ${JOURNAL_ENTRIES.length}`);
console.log('【标准流程】普通难度，种子 42，单独指定抽牌种子');
const opening = withSeed(42, () => open(dispatch(start('1931'), { type: 'DISMISS_SUPER_EVENT' }), 'proclamation_of_the_second_republic'));
checkInterruption(opening, 'improve_relations_ir');
const setup = withSeed(42, () => dispatch(start('1936'), { type: 'DISMISS_SUPER_EVENT' }));
const protectedSetup = checkInterruption(setup, 'organize_militias');
if (protectedSetup.currentEvent?.id === 'civil_war_setup') {
  const completed = choose(protectedSetup, 0);
  assert(completed.civilWarSetupCompletedAt);
  console.log('  正常选择后设置完成日期', completed.civilWarSetupCompletedAt);
}

const feb = withSeed(42, () => playUntil(start('1933'), 1936, 2));
const total = (votes: Record<string, number>) => Object.values(votes).reduce((a, b) => a + b, 0);
console.log('  1936-02 议会', total(feb.cortes), feb.government.typeZh, feb.government.primeMinister);
const decision = choose(playCard(feb, 'impeach_president', 0), 0);
assert.equal(decision.currentEvent?.id, 'presidential_election_decision');
const interrupted = checkInterruption(decision, 'organize_militias');
if (!interrupted.currentEvent) {
  const march = advance(interrupted);
  console.log('  次月', march.government.president, '选举已完成', march.presidentElectionSeen, '待办', march.pendingEvents.map(e => e.id));
}
const abstain = choose(decision, 0);
const ballot = calculatePresidentialVotes(abstain, 'azana', null);
console.log('  弃权路径首轮', ballot.votes, '合计', total(ballot.votes), '基数', ballot.total, '门槛', ballot.majorityRequired);
for (const path of [[0, 0], [1, 0, 0, 6, 1, 7, 0]]) {
  const result = path.reduce(choose, decision);
  const { president, primeMinister } = result.government;
  check(president !== primeMinister, `${path[0] ? '参选两轮' : '弃权'} → 总统 ${president} / 总理 ${primeMinister}`);
}

const historical = withSeed(42, () => playUntil(start('1933', 'historical'), 1936, 1));
for (const s of [feb, historical]) {
  console.log('  1935 年组织链', s.difficulty, 'POUM / JCI',
    ['founding_of_poum', 'jci_formation'].map(id => s.eventHistory.resolved.includes(id)));
}

console.log('【构造边界】从正常开局到达节点，再分别调整指定字段');
const sep = withSeed(42, () => playUntil(start('1936'), 1936, 9));
const first = 'journal_economy_war_effort';
const second = 'journal_economy_revolutionary_war';
assert.equal(sep.journal[first].status, 'active');
assert.equal(sep.journal[second].status, 'active');
// The cabinet assigns agriculture to PCE. Set up a month in which the two
// government cards can supply the remaining requirements with the two available AP.
const ready: GameState = {
  ...sep, ministers: { ...sep.ministers, agriculture: 'CNT' },
  private_bank_seizure: 1, wartime_requisition: 1, wartime_trade_monopoly: 2,
  foreign_capital_seizure: 3, war_industry_conversion: 2,
};
const policy = playCard(ready, 'agricultural_policy', 7);
assert.equal(policy.currentEvent?.id, 'agricultural_policy_event');
const issued = choose(policy, policy.currentEvent.options.findIndex(o => o.textZh === '推行家庭口粮本配给'));
check(issued.family_rationing === 1,
  `农业部长设为 CNT 后推行配给 → ${policy.family_rationing} → ${issued.family_rationing}，冷却 ${issued.agricultural_policy_timer}`);

const industrial = playCard(issued, 'industry_policy', 4);
assert.equal(industrial.currentEvent?.id, 'industry_policy_event');
const converted = choose(industrial, industrial.currentEvent.options.findIndex(o => o.textZh === '军工紧急转产改组'));
check(converted.war_industry_conversion === 3 && converted.industry_policy_timer === 6 && converted.actionsLeft === 0,
  `同月打出工业政策 → 转产 ${issued.war_industry_conversion} → ${converted.war_industry_conversion}，冷却 ${converted.industry_policy_timer}`);
for (const branch of [issued, converted]) {
  const outcome = withSeed(42, () => advance(branch));
  const states = [first, second].map(id => outcome.journal[id].status);
  const wins = [outcome.currentEvent, ...outcome.pendingEvents]
    .filter(e => e && ['economy_revolutionary_war_victory', 'economy_war_effort_victory'].includes(e.id));
  const simultaneous = branch === converted;
  const debates = outcome.pendingEvents.filter(e => e.id === 'economy_wartime_route_debate');
  check(simultaneous ? wins.length === 0 && states.every(s => s === 'active') && debates.length === 1
    : states[0] === 'completed' && states[1] === 'failed' && wins.length === 1,
    `${simultaneous ? '两条同月' : '仅第一条'}达标 → ${states.join(' / ')}，胜利事件 ${wins.length}，争论事件 ${debates.length}`);
  if (simultaneous && debates.length === 1) {
    for (const index of [0, 1]) {
      const decided = choose(open(outcome, debates[0].id), index);
      const pair = [first, second].map(id => decided.journal[id].status);
      const expected = index === 0 ? 'economy_war_effort_victory' : 'economy_revolutionary_war_victory';
      check(pair[index] === 'completed' && pair[1 - index] === 'failed' && decided.currentEvent?.id === expected,
        `裁决 ${index + 1} → ${pair.join(' / ')}，${decided.currentEvent?.id}`);
    }
  }
}

// Emulate a save made when these two options were displayed in the reverse order.
const snapshot = JSON.parse(JSON.stringify(serializeGameState(opening)));
snapshot.runtime.currentEvent.data.options.reverse();
const restored = deserializeGameState(snapshot, { cards, advisors, events });
const loaded = dispatch(opening, { type: 'LOAD_STATE', payload: restored });
const label = opening.currentEvent!.options[1].textZh;
const position = loaded.currentEvent!.options.findIndex(o => o.textZh === label);
const expected = choose(opening, 1).stats.revolutionaryFervor;
const actual = choose(loaded, position).stats.revolutionaryFervor;
check(expected === actual, `模拟旧档选项换序，选择「${label}」后革命热情应为 ${expected}，实际 ${actual}`);

console.log(`共 ${issues} 项未满足。票数与历史模式差异仅供设计复核，不计入失败数。`);
if (issues && process.argv.includes('--strict')) process.exitCode = 1;
