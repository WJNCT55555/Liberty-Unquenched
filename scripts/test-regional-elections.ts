import assert from 'node:assert/strict';
import { createScenarioState } from '../src/game/scenarios';
import { gameReducer } from '../src/game/reducers/gameReducer';
import { setOrganizationEstablished } from '../src/game/organizations';
import { grantAutonomy, partnershipReady } from '../src/game/regional/autonomy';
import { hasAssemblyAccess, regionalOptions } from '../src/game/regional/cards';
import { regionalElection, regionalPoll, catalanSeats, localCandidate, localCoalitions, localPartyRelation } from '../src/game/regional/elections';
import { advanceRegionalElections, afterRegionalChange, partyLabel, seatLine } from '../src/game/regional/electionEvents';
import { localPartyName } from '../src/game/regional/localParties';
import { hasElectionForecast, majorityFor, monthIndex, seatsFor, MAP_REGION_IDS, REGION_IDS, REGION_INFO, type Assembly } from '../src/game/regional/model';
import { updatePartySupport } from '../src/game/parties';
import { CARD_REGISTRY } from '../src/game/registries/cardRegistry';
import { RESTORABLE_EVENT_REGISTRY } from '../src/game/registries/restorableEventRegistry';
import { INITIAL_ADVISORS } from '../src/game/advisors';
import { deserializeGameState, serializeGameState } from '../src/game/saveGame';
import type { GameState } from '../src/game/types';

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected);
const sum = (obj: object) => Object.values(obj).reduce((x, y) => x + y, 0);
const reload = (s: GameState) => deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(s))), {
  cards: CARD_REGISTRY, advisors: INITIAL_ADVISORS, events: RESTORABLE_EVENT_REGISTRY,
});
const resolve = (s: GameState, n: number) => {
  const option = s.currentEvent?.options[n];
  assert.ok(option && (!option.condition || option.condition(s)), 'Missing option ' + n + ' for ' + s.currentEvent?.id);
  return gameReducer(s, { type: 'RESOLVE_EVENT', payload: option.effect });
};
const select = (s: GameState, id: string) => gameReducer(s, { type: 'SELECT_EVENT', payload: { eventId: id } });
const state = createScenarioState('1931', 'normal', 'zh');
let base: GameState = {
  ...state, ...setOrganizationEstablished(state, 'AP'), phase: 'event', year: 1932, month: 9,
  pendingEvents: [], currentEvent: null, cntVotingRate: 15, regionalCooldown: 5, superEvent: null,
};
base = { ...base, ...grantAutonomy(base, 'catalonia') };
assert.equal(base.regions.catalonia.nextElection, monthIndex(base) + 2);
const poll = regionalPoll(base, 'catalonia');
close(poll.base.ERC, 15.075);
close(poll.source.IR, 10.65);
close(poll.source.LC, 1.8);
close(poll.support.ERC, 100 * 45.97875 / 164.25375);
assert.ok(poll.support.PRR > 0 && poll.support.PSOE > 0 && poll.support.PCE > 0);
assert.equal(poll.base.IR, undefined);
const result = regionalElection(base, 'catalonia', 'abstain');
close(result.votes.ERC, 47.073804374);
close(result.votes.LC, 29.025198684);
assert.deepEqual(result.seats, { ERC: 67, LC: 17, Other: 1 });
assert.deepEqual(result.districts.map(d => sum(d.seats)), [24,19,14,14,14]);
const swung = catalanSeats({ LC: 52, ERC: 30, PSUC: 18 });
assert.ok(swung.seats.LC >= 67 && sum(swung.seats) === 85);
assert.equal(catalanSeats({ PRRevS: 100 }).seats.PRRevS, 85);
assert.deepEqual(catalanSeats({}).seats, {});
const forecastRegions = MAP_REGION_IDS.filter(hasElectionForecast);
assert.deepEqual(new Set(forecastRegions), new Set([...REGION_IDS, 'valencia', 'aragon']));
for (const [id, seats, majority] of [['valencia', 51, 26], ['aragon', 39, 20]] as const) {
  assert.equal(seatsFor(id), seats);
  assert.equal(majorityFor(id), majority);
  assert.equal(base.regionalStatuses[id], 'direct');
  assert.ok(!(id in base.regions));
  assert.ok(!RESTORABLE_EVENT_REGISTRY.some(e => e.id === 'regional_election_' + id));
}
for (const id of forecastRegions) {
  for (const strategy of ['abstain','support','stand'] as const) {
    const s = strategy === 'stand' ? { ...base, ...setOrganizationEstablished(base, 'PRRevS') } : base;
    const before = serializeGameState(s);
    const { votes, seats, poll, eligible } = regionalElection(s, id, strategy);
    assert.deepEqual(serializeGameState(s), before, 'Forecast mutated the save: ' + id + ' ' + strategy);
    assert.ok(eligible, id + ' ' + strategy);
    close(sum(poll.support), 100);
    close(sum(votes), 100);
    if (id === 'valencia' || id === 'aragon') {
      assert.equal(sum(seats), seatsFor(id));
      for (const table of [votes, seats]) {
        for (const p of ['ERC','LC','PSUC','PNV','ORGA','PG'] as const) assert.ok(!(p in table));
        if (id === 'valencia') {
          assert.ok(table.DRV > 0 && table.PURA > 0);
          assert.ok(!('AP' in table) && !('PRR' in table));
        } else {
          assert.ok(table.AP > 0 && table.PRR > 0);
          assert.ok(!('DRV' in table) && !('PURA' in table));
        }
      }
      continue;
    }
    assert.equal(sum(seats), REGION_INFO[id].seats);
    if (id === 'catalonia') {
      const erc = { abstain:47.073804374, support:49.141620345, stand:45.234640169 };
      close(votes.ERC, erc[strategy]);
      assert.deepEqual(seats, { ERC:67, LC:17, Other:1 });
    }
    if (id === 'catalonia') for (const p of ['IR','PRR','PCE','PSOE','PNV','PSUC'] as const) {
      assert.equal(votes[p], undefined);
      assert.equal(seats[p], undefined);
    }
    else {
      assert.equal(votes.LC, undefined);
      assert.ok(votes.PRR > 0);
      if (id === 'galicia') {
        assert.equal(votes.IR, undefined);
        assert.ok(votes.ORGA > 0 && votes.PG > 0 && votes.Other > 0);
        assert.ok(seats.ORGA > 0 && seats.PG > 0);
      } else assert.ok(votes.IR > 0);
    }
  }
}
assert.ok(!advanceRegionalElections({ ...base, month: 10 }).pendingEvents.length);
const due = { ...base, month: 11 };
const electionId = 'regional_election_catalonia';
let voting = advanceRegionalElections(due);
assert.deepEqual(voting.pendingEvents.map(e => e.id), [electionId]);
assert.equal(advanceRegionalElections(voting).pendingEvents.length, 1);
voting = select(reload(voting), electionId);
assert.equal(voting.currentEvent?.id, electionId);
assert.equal(gameReducer(voting, {type:'NEXT_PHASE'}), voting);
const talks = resolve(voting, 1);
assert.equal(talks.currentEvent?.id, 'regional_talks_catalonia_support');
const signed = resolve(reload(talks), 0);
assert.ok(signed.regions.catalonia.assembly.promise);
assert.equal(signed.cntStanceAlwaysOpposed, false);
assert.equal(signed.regionalCooldown, 5);
const concluded = resolve(reload(signed), 0);
assert.equal(concluded.phase, 'action');
assert.equal(concluded.regions.catalonia.nextElection, monthIndex(due) + 60);
assert.deepEqual(concluded.generalElectionSchedule, state.generalElectionSchedule);
assert.deepEqual(concluded.cortes, state.cortes);
assert.equal(concluded.pendingEvents.length, 0);
const closeSeats = {ERC:40,UR:2,PRRevS:3,LC:40};
assert.equal(localCoalitions(due,'catalonia',closeSeats).offers.length, 0);
const withPR = { ...due, ...setOrganizationEstablished(due,'PRRevS') };
assert.ok(localCoalitions(withPR,'catalonia',closeSeats).offers.some(group => group.includes('ERC')));
const multi = { ...due, ...grantAutonomy(base,'galicia'), month:11 };
assert.equal(advanceRegionalElections(multi).pendingEvents.length, 2);
const national = RESTORABLE_EVENT_REGISTRY.find(e => e.id === 'general_election_results')!;
const waiting = advanceRegionalElections({ ...due, pendingEvents:[national] });
assert.deepEqual(waiting.pendingEvents, [national]);
assert.equal(afterRegionalChange(waiting, { ...waiting, pendingEvents:[] }).pendingEvents[0].id, electionId);
const crossing = advanceRegionalElections({ ...due, earlyElectionInProgress:true, pendingEvents:[national] });
const resumed = afterRegionalChange(crossing, { ...crossing, earlyElectionInProgress:false, pendingEvents:[] });
assert.equal(resumed.pendingEvents[0].id, electionId);
const elected = resolve(resolve(select(resumed, electionId), 0), 0);
const followingMonth = advanceRegionalElections({ ...elected, month:12 });
assert.equal(followingMonth.regions.catalonia.nextElection, monthIndex(due)+60);
const war = advanceRegionalElections({ ...due, civilWarStatus:'ongoing' });
assert.ok(war.regions.catalonia.postponed && !war.pendingEvents.length);
const peace = advanceRegionalElections({ ...war, civilWarStatus:'won', month:12 });
assert.equal(peace.regions.catalonia.nextElection, monthIndex(peace)+1);
assert.equal(advanceRegionalElections({...peace, year:1933, month:1}).pendingEvents[0].id, electionId);
for (const scenario of ['1933','1936'] as const) {
  const init = createScenarioState(scenario, 'normal', 'zh');
  assert.deepEqual(init.regions.catalonia.assembly.seats,{ERC:67, LC:17, Other:1});
}
const july = createScenarioState('1936','normal','zh');
const november33 = createScenarioState('1933','normal','zh');
const localLists = ['ORGA', 'PG', 'DRV', 'PURA'] as const;
for (const start of [state, november33, july]) {
  const nationalBefore = updatePartySupport(start);
  const pgFormed = start !== state;
  assert.deepEqual(Object.keys(start.regionalStatuses).sort(), [...MAP_REGION_IDS].sort());
  assert.deepEqual(Object.keys(start.regions).sort(), [...REGION_IDS].sort());
  // These three polls must differ even at the two decimals shown in Regional Affairs.
  const displayedPoll = (id: 'valencia' | 'murcia' | 'balearic') => Object.fromEntries(
    Object.entries(regionalPoll(start, id).support).map(([party, value]) => [party, value.toFixed(2)]),
  );
  const valencia = displayedPoll('valencia');
  const murcia = displayedPoll('murcia');
  const balearic = displayedPoll('balearic');
  assert.notDeepEqual(valencia, murcia);
  assert.notDeepEqual(valencia, balearic);
  assert.notDeepEqual(murcia, balearic);
  for (const id of MAP_REGION_IDS) {
    const { weights, source, base, support } = regionalPoll(start, id);
    for (const p of localLists) assert.ok(!(p in source));
    close(sum(base), sum(source));
    for (const values of [base, support]) {
      assert.equal('ORGA' in values, id === 'galicia' && !start.ir_formed, id + ' ORGA');
      assert.equal('PG' in values, id === 'galicia' && pgFormed, id + ' PG');
      assert.equal('DRV' in values, id === 'valencia', id + ' DRV');
      assert.equal('PURA' in values, id === 'valencia', id + ' PURA');
      assert.equal('AP' in values, id !== 'valencia');
      assert.equal('PRR' in values, id !== 'valencia');
    }
    if (id === 'valencia') {
      close(base.DRV, source.AP);
      close(base.PURA, source.PRR);
      // PSOE has factor 1 here. A ratio cancels the common normalisation.
      close(support.DRV / support.PSOE, 1.2 * source.AP / source.PSOE);
      close(support.PURA / support.PSOE, 1.2 * source.PRR / source.PSOE);
      assert.ok(!localCandidate(start, id, 'AP') && !localCandidate(start, id, 'PRR'));
    } else {
      assert.ok(!localCandidate(start, id, 'DRV') && !localCandidate(start, id, 'PURA'));
    }
    if (id === 'galicia') {
      assert.equal('IR' in base, start.ir_formed);
      assert.equal('IR' in support, start.ir_formed);
      close(base[start.ir_formed ? 'IR' : 'ORGA'], source.IR);
      close(base.Other, source.Other * (pgFormed ? .4 : 1));
      if (pgFormed) {
        close(base.PG, .6 * source.Other);
        close(support.PG / support.Other, 1.5);
      }
      assert.equal(localCandidate(start, id, 'PG'), pgFormed);
      assert.equal(localCandidate(start, id, 'ORGA'), !start.ir_formed);
      assert.equal(localCandidate(start, id, 'IR'), start.ir_formed);
    } else {
      assert.ok(!localCandidate(start, id, 'PG') && !localCandidate(start, id, 'ORGA'));
    }
    for (const values of [source, base, support]) {
      assert.equal('ERC' in values, id === 'catalonia', id + ' ERC');
      assert.equal('LC' in values, id === 'catalonia', id + ' LC');
      assert.equal('PNV' in values, id === 'basque', id + ' PNV');
      if (id !== 'catalonia') assert.ok(!('PSUC' in values));
    }
    close(sum(weights), 1);
    close(sum(support), 100);
    assert.ok(Object.values(support).every(n => Number.isFinite(n) && n >= 0));
  }
  assert.deepEqual(updatePartySupport(start), nationalBefore);
  for (const p of localLists) {
    for (const table of [nationalBefore, start.partyRelations, start.partySupport, start.cortes ?? {}, start.organizations]) {
      assert.ok(!(p in table), p + ' must remain local');
    }
    for (const group of Object.values(start.classes)) assert.ok(!(p in group.support));
  }
}

// Local names follow the calendar and the national merger flags, even on alternate paths.
for (const zh of [true, false]) {
  assert.equal(partyLabel(state, 'ORGA', zh), 'ORGA');
  assert.equal(partyLabel(base, 'ORGA', zh), 'ORGA');
  assert.equal(partyLabel({ ...base, month: 10 }, 'ORGA', zh), 'PRG');
  assert.equal(partyLabel(november33, 'ORGA', zh), 'PRG');
  assert.equal(partyLabel(july, 'IR', zh), 'IR');
  assert.doesNotMatch(localPartyName(base, 'DRV', zh), /CEDA/);
  assert.match(localPartyName(november33, 'DRV', zh), /CEDA/);
  assert.match(localPartyName(november33, 'PURA', zh), /PRR/);
}
const beforePG = { ...state, month: 11 };
const foundedPG = { ...state, month: 12 };
assert.ok(!localCandidate(beforePG,'galicia','PG') && localCandidate(foundedPG,'galicia','PG'));
assert.equal(regionalPoll(beforePG,'galicia').support.PG, undefined);
assert.ok(regionalPoll(foundedPG,'galicia').support.PG > 0);
assert.ok(!localCandidate(state,'valencia','DRV') && localCandidate(base,'valencia','DRV'));
assert.ok(localCandidate(july,'valencia','PURA'));
assert.equal(localPartyRelation(base,'DRV'), base.partyRelations.AP);
assert.equal(localPartyRelation(base,'PURA'), base.partyRelations.PRR);
assert.equal(localPartyRelation(base,'ORGA'), base.partyRelations.IR);
assert.equal(localPartyRelation(base,'PG'), 0);
const excluded: GameState = { ...november33, republicanPartyStatus: { AP:'excluded', PRR:'withdrawn', IR:'excluded' } };
assert.ok(!localCandidate(excluded,'valencia','DRV') && !localCandidate(excluded,'valencia','PURA'));
assert.ok(!localCandidate(excluded,'galicia','ORGA'));
assert.deepEqual(regionalPoll(excluded,'valencia').support, regionalPoll(november33,'valencia').support);
const excludedForecast = regionalElection(excluded,'valencia','abstain');
for (const table of [excludedForecast.votes, excludedForecast.seats]) {
  assert.ok(!('DRV' in table) && !('PURA' in table) && !('AP' in table) && !('PRR' in table));
}
assert.equal(regionalElection(excluded,'galicia','abstain').votes.ORGA, undefined);

// PG supplies the last two seats of a 26-seat majority, both before and after the IR merger.
for (const [s, republican] of [[november33,'ORGA'], [july,'IR']] as const) {
  const seats = { [republican]: 14, PSOE: 10, PG: 2, Other: 25 };
  const cabinet = localCoalitions(s, 'galicia', seats);
  assert.ok(cabinet.majority);
  assert.deepEqual(new Set(cabinet.government), new Set([republican, 'PSOE', 'PG']));
  const split = { ...seats, PG: 1, PRRevS: 1 };
  const withConfidence = { ...s, ...setOrganizationEstablished(s, 'PRRevS') };
  const minority = localCoalitions(withConfidence, 'galicia', split);
  assert.ok(!minority.majority);
  assert.ok(minority.offers.some(group => group.includes('PG') && group.includes(republican) && group.includes('PSOE')));
}
const galicia = { ...base, ...grantAutonomy(base,'galicia'), regionalCooldown: 0, resources: 5 };
const galiciaVote = regionalElection(galicia, 'galicia', 'abstain');
assert.match(seatLine(galicia, galiciaVote.seats, true), /PG \d+/);
assert.match(seatLine({ ...galicia, month: 10 }, galiciaVote.seats, true), /PRG \d+/);
// Run an actual Galician election and the national merger through the reducer, including a mid-event save.
const galicianBallot = select(reload(advanceRegionalElections({ ...galicia, month: 11 })), 'regional_election_galicia');
assert.equal(galicianBallot.currentEvent?.id, 'regional_election_galicia');
const seated = reload(resolve(galicianBallot, 0));
assert.deepEqual(seated.regions.galicia.assembly.seats, galiciaVote.seats);
assert.deepEqual(seated.cortes, galicia.cortes);
const merger = RESTORABLE_EVENT_REGISTRY.find(e => e.id === 'formation_of_izquierda_republicana')!;
assert.ok(merger);
const mergedState = resolve(reload({ ...seated, year: 1934, month: 4, currentEvent: merger, pendingEvents: [] }), 0);
assert.ok(mergedState.ir_formed);
const mergedSeats = mergedState.regions.galicia.assembly.seats;
assert.equal(mergedSeats.ORGA, undefined);
assert.equal(mergedSeats.IR, galiciaVote.seats.ORGA);
assert.equal(mergedSeats.PG, galiciaVote.seats.PG);
assert.equal(mergedSeats.Other, galiciaVote.seats.Other);
assert.equal(sum(mergedSeats), 51);
assert.deepEqual(mergedState.cortes, seated.cortes);
const galiciaAssembly = (s: GameState, assembly: Assembly): GameState => ({
  ...s, regions: { ...s.regions, galicia: { ...s.regions.galicia, assembly, nextElection: monthIndex(s) + 30 } },
});
const pgCabinet = galiciaAssembly(galicia, {
  elected:monthIndex(galicia), strategy:'abstain', seats:{PG:26, Other:25}, votes:{PG:51, Other:49},
  government:['PG'], majority:true, promise:false,
});
assert.ok(!hasAssemblyAccess(pgCabinet,'galicia'));
const signPG = regionalOptions(pgCabinet,'galicia').find(o => String(o.textZh).includes('PG'));
assert.ok(signPG && signPG.condition(pgCabinet));
const signedPG = reload({ ...pgCabinet, ...signPG.effect(pgCabinet) });
assert.ok(!partnershipReady(signedPG,'galicia'));
assert.ok(!hasAssemblyAccess(signedPG,'galicia'));
const effectivePG = { ...signedPG, month: signedPG.month + 1 };
assert.ok(hasAssemblyAccess(effectivePG,'galicia'));
const sponsoredPG = regionalElection(effectivePG,'galicia','support');
assert.ok(sponsoredPG.friends.includes('ORGA') && !sponsoredPG.friends.includes('PG'));
assert.deepEqual(sponsoredPG.votes, regionalElection(pgCabinet,'galicia','support').votes);
assert.deepEqual(signedPG.partyRelations, pgCabinet.partyRelations);
assert.deepEqual(signedPG.regions.galicia.assembly, pgCabinet.regions.galicia.assembly);

// Old saves used IR before the merger. In a live campaign PRG must also merge without a new ballot.
for (const [merged, previous, current] of [[false,'IR','ORGA'], [true,'ORGA','IR']] as const) {
  const legislature: Assembly = {
    elected:monthIndex(galicia), strategy:'support', seats:{[previous]:22, PG:4, Other:25},
    votes:{[previous]:43, PG:8, Other:49}, government:[previous,'PG'], majority:true, promise:true, assistanceUsed:true,
  };
  const outdated = galiciaAssembly({ ...galicia, ir_formed:merged }, legislature);
  for (const migrated of [reload(outdated), advanceRegionalElections(outdated)]) {
    const updated = migrated.regions.galicia.assembly;
    assert.deepEqual(updated.seats, { [current]:22, PG:4, Other:25 });
    assert.deepEqual(updated.votes, { [current]:43, PG:8, Other:49 });
    assert.deepEqual(updated.government, [current,'PG']);
    assert.ok(updated.majority && updated.promise && updated.assistanceUsed);
    assert.equal(updated.elected, legislature.elected);
    assert.equal(migrated.regions.galicia.nextElection, outdated.regions.galicia.nextElection);
    assert.deepEqual(reload(migrated).regions.galicia.assembly, updated);
  }
}
const formed = advanceRegionalElections({...july, superEvent:null, currentEvent:null, pendingEvents:[]});
assert.equal(formed.regions.catalonia.psucRelation, formed.partyRelations.PCE);
const post = regionalElection(formed,'catalonia','abstain');
close(post.poll.base.PSUC,27.63);
for (const id of MAP_REGION_IDS) {
  const poll = regionalPoll(formed, id);
  for (const values of [poll.base, poll.support]) {
    assert.equal('PSUC' in values, id === 'catalonia', id + ' PSUC');
  }
}
assert.ok(post.votes.PSUC > 0 && !post.votes.PCE && !post.votes.PSOE);
assert.ok(!post.votes.IR && !post.votes.PRR);
assert.equal(formed.regions.catalonia.assembly.strategy,'historical');
assert.equal(regionalElection(formed,'galicia','abstain').votes.PSUC,undefined);
console.log('Regional ballots passed: three scenarios, 13 polls, six forecasts, four electoral regions, five districts, 18 strategies, negotiations and saves.');
