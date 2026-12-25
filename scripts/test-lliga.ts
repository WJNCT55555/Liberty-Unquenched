import assert from 'node:assert/strict';
import { INITIAL_ADVISORS } from '../src/game/advisors';
import { getLegalStanceActors, getBaselineLawStanceScore } from '../src/game/lawStances';
import { isOrganizationActive } from '../src/game/organizations';
import { getParliamentSeatEntries } from '../src/game/parliamentOrder';
import { getPartyName } from '../src/game/partyNames';
import { isRepublicanPartyPresent } from '../src/game/politicalEligibility';
import { CARD_REGISTRY } from '../src/game/registries/cardRegistry';
import { RESTORABLE_EVENT_REGISTRY } from '../src/game/registries/restorableEventRegistry';
import { deserializeGameState, serializeGameState } from '../src/game/saveGame';
import { createScenarioState } from '../src/game/scenarios';
import type { GameState, SocialClass } from '../src/game/types';
import { largestRemainder } from '../src/game/utils/apportionment';
import { calculateElectionResults, calculateRawVotes, summarizeGeneralElection } from '../src/game/utils/election';

const classes: SocialClass[] = ['Obreros', 'Braceros', 'Labradores', 'Latifundistas',
  'PequenaBurguesia', 'Intelectuales', 'Burguesia', 'Clero'];
const sum = (data: Record<string, number>) => Object.values(data).reduce((a, b) => a + b, 0);
const expectations = [
  ['1931', [0, 0, 2, 2, 4, 2, 8, 2], 1.44, undefined, undefined],
  ['1933', [0, 0, 5, 5, 10, 5, 20, 5], 3.60, 23, 104],
  ['1936', [0, 0, 3, 3, 6, 3, 12, 3], 2.16, 12, 57],
] as const;

for (const [id, support, popularity, deputies, other] of expectations) {
  const state = createScenarioState(id, 'normal', 'zh');
  assert.deepEqual(classes.map(c => state.classes[c].support.LC), support);
  for (const { support } of Object.values(state.classes)) {
    assert.equal(sum(support), 100);
    assert.ok(Object.values(support).every(v => v >= 0));
  }
  assert.equal(state.partySupport.LC, popularity);
  assert.equal(state.partyRelations.LC, 25);
  assert.ok(isOrganizationActive(state, 'LC') && isRepublicanPartyPresent(state, 'LC'));
  assert.ok(getLegalStanceActors(state).includes('LC'));
  assert.ok(getBaselineLawStanceScore('LC', 'language_policy', 2) > 0);
  assert.equal(state.cortes?.LC, deputies);
  assert.equal(state.cortes?.Other, other);
  if (state.cortes) {
    assert.equal(sum(state.cortes), 473);
    assert.equal(getParliamentSeatEntries(state.cortes).find(([p]) => p === 'LC')?.[1], deputies);
    assert.equal(sum(summarizeGeneralElection(state, state.cortes).blocSeats), 473);
  }
}

const start = createScenarioState('1931', 'normal', 'en');
const abstention: GameState = {
  ...start,
  generalElectionSchedule: { ...start.generalElectionSchedule, participation: 'abstain' },
};
assert.equal(start.classes.Burguesia.support.PRR, 27);
assert.match(getPartyName({ ...start, year: 1933, month: 1 }, 'LC', true), /地区联盟/);
assert.match(getPartyName({ ...start, year: 1933, month: 2 }, 'LC', false), /Lliga Catalana/);
assert.equal(calculateElectionResults(abstention).LC, 8);
assert.equal(sum(calculateElectionResults(abstention)), 470);
assert.equal(calculateRawVotes({
  ...start,
  partyRelations: { ...start.partyRelations, LC: 100 },
  generalElectionSchedule: { ...start.generalElectionSchedule, participation: 'support_left' },
}).LC, calculateRawVotes(abstention).LC);
assert.deepEqual(largestRemainder({ ERC: 1, LC: 1 }, 3), { ERC: 2, LC: 1 });
assert.deepEqual(largestRemainder({ LC: 0, Other: 0 }, 85), { LC: 0, Other: 0 });

// This save starts in 1933 but has crossed the next scenario's date. A donor
// reduced to 3 points can only transfer 3, and prior Cortes seats stay intact.
const runtime = { cards: CARD_REGISTRY, advisors: INITIAL_ADVISORS, events: RESTORABLE_EVENT_REGISTRY };
const snapshot = serializeGameState({ ...createScenarioState('1933', 'normal', 'en'), year: 1936 });
const legacy = snapshot.state as unknown as GameState;
const donors = ['Other', 'Other', 'Other', 'AP', 'PRR', 'DLR', 'PRR', 'AP'] as const;
classes.forEach((c, i) => {
  const row = legacy.classes[c].support;
  row[donors[i]] += row.LC;
  Reflect.deleteProperty(row, 'LC');
});
const owners = legacy.classes.Burguesia.support;
owners.Other += owners.PRR - 3;
owners.PRR = 3;
legacy.cortes.Other += legacy.cortes.LC;
for (const table of [legacy.partySupport, legacy.partyRelations, legacy.cortes, legacy.organizations]) {
  Reflect.deleteProperty(table, 'LC');
}
const restored = deserializeGameState(snapshot, runtime);
assert.equal(restored.classes.Burguesia.support.LC, 3);
assert.equal(restored.classes.Burguesia.support.PRR, 0);
assert.equal(restored.classes.Labradores.support.LC, 5);
assert.equal(restored.partyRelations.LC, 25);
assert.ok(isOrganizationActive(restored, 'LC'));
assert.equal(restored.cortes.LC, 0);
assert.equal(restored.cortes.Other, 127);
assert.equal(sum(restored.cortes), 473);
const reloaded = deserializeGameState(serializeGameState(restored), runtime);
assert.deepEqual(reloaded.classes, restored.classes);
assert.deepEqual(reloaded.cortes, restored.cortes);
console.log('Lliga national elections and save migration passed.');
