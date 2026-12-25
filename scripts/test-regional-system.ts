import assert from 'node:assert/strict';
import { INITIAL_ADVISORS } from '../src/game/advisors';
import { CARD_REGISTRY } from '../src/game/registries/cardRegistry';
import { RESTORABLE_EVENT_REGISTRY } from '../src/game/registries/restorableEventRegistry';
import { createScenarioState } from '../src/game/scenarios';
import { deserializeGameState, serializeGameState } from '../src/game/saveGame';
import { gameReducer } from '../src/game/reducers/gameReducer';
import { advancePhase } from '../src/game/rules/phaseOrchestrator';
import { advanceAutonomy, getStatuteVotes } from '../src/game/regional/autonomy';
import { REGIONAL_CARDS, regionalOptions } from '../src/game/regional/cards';
import { regionalSponsors } from '../src/game/regional/assistance';
import { regionalProgress } from '../src/game/journal/regional_issues';
import { LEVANT_REGIONS, MAP_REGION_IDS, monthIndex, REGION_IDS } from '../src/game/regional/model';
import type { GameState } from '../src/game/types';

const runtime = { cards:CARD_REGISTRY, advisors:INITIAL_ADVISORS, events: RESTORABLE_EVENT_REGISTRY };
const roundTrip = (s: GameState) => deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(s))), runtime);
const initial = (difficulty: GameState['difficulty']): GameState => ({
  ...createScenarioState('1931',difficulty,'zh'), phase: 'action', actionsLeft: 2,
  currentEvent:null, pendingEvents:[], superEvent:null, sandboxCardChoiceEnabled:true, resources:10,
});
const draw = (s:GameState) => gameReducer(s,{type:'DRAW_CARD',payload:'Regional'});
const drawSpecific = (s:GameState, cardId:string) => gameReducer(s,{type:'DRAW_SPECIFIC_CARD',payload:{deckType:'Regional',cardId}});
const play = (s:GameState) => gameReducer(s,{type:'PLAY_CARD',payload:s.hand[0]});
const resolve = (s:GameState, index:number) => gameReducer(s,{type:'RESOLVE_EVENT',payload:s.currentEvent.options[index].effect});
assert.deepEqual(REGION_IDS,['catalonia','basque','galicia','andalusia']);
assert.deepEqual(LEVANT_REGIONS,['valencia','murcia','balearic']);
assert.equal(MAP_REGION_IDS.length,13);
const expectedCardIds = [...REGION_IDS.map(id=>'regional_'+id),'regional_levant'].sort();
assert.deepEqual(REGIONAL_CARDS.map(card=>card.id).sort(),expectedCardIds);
const verifyPiles = (s:GameState) => {
  const ids = [...s.regionalDeck,...s.hand,...s.discard].filter(c=>c.type==='Regional').map(c=>c.id);
  assert.deepEqual(ids.sort(),expectedCardIds);
};
for (const card of REGIONAL_CARDS) {
  const start = initial('sandbox');
  const drawn = drawSpecific(start,card.id);
  assert.equal(drawn.hand[0]?.id,card.id);
  const open = play(drawn);
  assert.equal(open.regionalCooldown,0);
  assert.equal(open.actionsLeft,1);
  assert.equal(gameReducer(open,{type:'NEXT_PHASE'}).month,open.month);
  const restored = roundTrip(open);
  const index = restored.currentEvent.options.findIndex(o=>!o.condition || o.condition(restored));
  assert.ok(index>=0);
  const settled = resolve(restored,index);
  assert.equal(settled.regionalCooldown,5);
  assert.equal(settled.currentEvent,null);
  assert.equal(draw(settled).hand.length,0);
  assert.equal(drawSpecific(settled,card.id==='regional_levant' ? 'regional_basque' : 'regional_levant').hand.length,0);
  verifyPiles(settled);
}
const held = roundTrip(drawSpecific(initial('sandbox'),'regional_levant'));
assert.equal(held.hand[0].id,'regional_levant');
verifyPiles(held);
const levant = roundTrip(play(draw(held)));
assert.equal(levant.currentEvent.id,'regional_levant_event');
assert.equal(levant.currentEvent.options.length,3);
for (const [index, id] of LEVANT_REGIONS.entries()) {
  const preview = regionalOptions(levant, 'levant', id);
  assert.equal(preview.length, 1);
  const option = levant.currentEvent.options[index];
  assert.equal(preview[0].textZh, option.textZh);
  assert.equal(preview[0].subtitleZh, option.subtitleZh);
  assert.equal(preview[0].text, option.text);
  assert.equal(preview[0].subtitle, option.subtitle);
}
assert.equal(levant.hand.length,1);
assert.equal(levant.regionalCooldown,0);
verifyPiles(levant);
const valencia = resolve(levant,0);
const murcia = resolve(levant,1);
const balearic = resolve(levant,2);
for (const settled of [valencia,murcia,balearic]) {
  assert.equal(settled.regionalCooldown,5);
  assert.equal(settled.currentEvent,null);
  assert.equal(settled.hand.length,0);
  assert.equal(draw(settled).hand.length,0);
  assert.deepEqual(settled.regions,levant.regions);
  assert.deepEqual(settled.regionalStatuses,levant.regionalStatuses);
  verifyPiles(roundTrip(settled));
}
assert.equal(valencia.resources,levant.resources-1);
assert.ok(Math.abs(valencia.classes.Obreros.support.CNT_FAI-levant.classes.Obreros.support.CNT_FAI-2)<0.001);
assert.equal(murcia.resources,levant.resources);
assert.equal(murcia.stats.republicanAuthority,levant.stats.republicanAuthority-2);
assert.ok(Math.abs(murcia.classes.Braceros.support.CNT_FAI-levant.classes.Braceros.support.CNT_FAI-2)<0.001);
assert.equal(balearic.resources,levant.resources+1);
assert.equal(balearic.factions.Puristas.dissent,levant.factions.Puristas.dissent+2);
const unfunded = {...levant,resources:0};
assert.equal(resolve(unfunded,0).regionalCooldown,0);
assert.equal(resolve(unfunded,2).regionalCooldown,5);
const easy = draw(initial('easy'));
const prompt = roundTrip(play(easy));
const refunded = resolve(prompt,prompt.currentEvent.options.length-1);
assert.equal(refunded.hand[0]?.id,easy.hand[0].id);
assert.equal(refunded.regionalCooldown,0);
assert.equal(refunded.actionsLeft,2);
verifyPiles(refunded);
// Start with Levante so the five monthly ticks always cover the new card.
let full:GameState = {...held,difficulty:'normal'};
for (let i=0;i<4;i++) full=draw(full);
assert.equal(full.hand.length,4);
assert.equal(roundTrip(full).regionalDeck.length,1);
const exhausted = roundTrip({...full,regionalDeck:[],discard:[...full.discard,...full.regionalDeck]});
assert.equal(exhausted.regionalDeck.length,0);
verifyPiles(exhausted);
const hard=draw(draw(draw(draw(initial('hard')))));
assert.equal(hard.hand.length,3);
const committed = play(full);
assert.equal(committed.currentEvent.id,'regional_levant_event');
let s = resolve(committed,committed.currentEvent.options.findIndex(o=>!o.condition || o.condition(committed)));
assert.equal(s.hand.length,0);
verifyPiles(s);
s = {...s,month:10};
for(let left=4;left>=0;left--) {
  s=advancePhase({...s,phase:'action',currentEvent:null,pendingEvents:[],superEvent:null});
  assert.equal(s.regionalCooldown,left);
  if(left===3) s=roundTrip(s);
  if(left>0) assert.equal(draw({...s,phase:'action',currentEvent:null,pendingEvents:[],superEvent:null}).hand.length,0);
}
assert.deepEqual([s.year,s.month],[1932,3]);
const last=draw({...s,phase:'action',currentEvent:null,pendingEvents:[],superEvent:null});
assert.equal(last.hand[0].id,full.regionalDeck[0].id);
const recycled=draw(last);
assert.equal(recycled.hand.length,2);
verifyPiles(recycled);
const old = serializeGameState(initial('normal'));
delete old.runtime.regionalDeck;
delete old.state.regions;
delete old.state.regionalCooldown;
const migrated=deserializeGameState(old,runtime);
verifyPiles(migrated);
assert.equal(migrated.regions.catalonia.stage,'draft');
assert.equal(migrated.regionalCooldown,0);
const legacy = initial('normal');
legacy.regionalStatuses = { ...legacy.regionalStatuses, basque:'autonomy' };
delete legacy.regions;
for (const restored of [roundTrip(legacy), gameReducer(migrated, { type:'LOAD_STATE', payload:legacy })]) {
  assert.equal(restored.regions.basque.stage,'approved');
  assert.equal(restored.regions.basque.nextElection,monthIndex(legacy)+2);
  assert.equal(restored.regions.basque.assembly,undefined);
}
const start33=createScenarioState('1933','normal','zh');
// The old coast status splits three ways, but only one new card joins the four existing cards.
const originalCards = start33.regionalDeck.filter(card=>card.id!=='regional_levant');
const firstBuild = {
  ...start33, regionalStatuses:{...start33.regionalStatuses,levant:'autonomy' as const},
  regionalCooldown:3, regionalDeck:originalCards,
};
for (const id of LEVANT_REGIONS) delete firstBuild.regionalStatuses[id];
const restoreBoth = (payload:GameState) => [roundTrip(payload),gameReducer(start33,{type:'LOAD_STATE',payload})];
for (const restored of restoreBoth(firstBuild)) {
  assert.deepEqual(Object.keys(restored.regionalStatuses).sort(),[...MAP_REGION_IDS].sort());
  for (const id of LEVANT_REGIONS) assert.equal(restored.regionalStatuses[id],'autonomy');
  assert.equal(restored.regionalStatuses.center,'direct');
  assert.equal(restored.regionalStatuses.catalonia,'autonomy');
  assert.deepEqual(Object.keys(restored.regions).sort(),[...REGION_IDS].sort());
  assert.deepEqual(restored.regions.catalonia.assembly.seats,{ERC:67,LC:17,Other:1});
  assert.equal(restored.regionalCooldown,3);
  assert.equal(restored.regionalDeck.length,5);
  verifyPiles(restored);
  verifyPiles(roundTrip(restored));
}
for (const restored of restoreBoth({...firstBuild,regionalDeck:[],hand:originalCards.slice(0,2),discard:originalCards.slice(2)})) {
  assert.deepEqual(restored.regionalDeck.map(card=>card.id),['regional_levant']);
  verifyPiles(restored);
}
const mixed = { ...firstBuild.regionalStatuses, murcia: 'direct' as const };
for (const restored of restoreBoth({...firstBuild,regionalStatuses:mixed})) {
  assert.equal(restored.regionalStatuses.murcia,'direct');
  assert.equal(restored.regionalStatuses.valencia,'autonomy');
  assert.equal(restored.regionalStatuses.balearic,'autonomy');
  assert.ok(!('levant' in restored.regionalStatuses));
}
for (const restored of restoreBoth({...start33,regionalDeck:[],discard:start33.regionalDeck})) {
  assert.equal(restored.regionalDeck.length,0);
  verifyPiles(restored);
}
// A damaged save with the same card in all three piles keeps the copy in hand.
for (const restored of restoreBoth({...held,regionalDeck:start33.regionalDeck,discard:held.hand})) {
  assert.equal(restored.hand[0].id,'regional_levant');
  assert.equal(restored.discard.length,0);
  verifyPiles(restored);
}
for (const restored of restoreBoth({...start33,discard:held.hand})) {
  assert.equal(restored.discard[0].id,'regional_levant');
  verifyPiles(restored);
}
const strike = CARD_REGISTRY.find(c => c.id === 'strike')!;
const partner = start33.regions.catalonia;
const sponsored:GameState = {...start33, hand:[strike], resources:0, actionsLeft:2, phase:'action',
  pendingEvents:[], currentEvent:null, superEvent:null, regions:{...start33.regions,
    catalonia:{...partner, dispute:'agreement', assembly:{...partner.assembly, promise:true}}}};
assert.deepEqual(regionalSponsors(sponsored, strike),['catalonia']);
const used = gameReducer(sponsored, {type:'PLAY_CARD', payload:strike, sponsor:'catalonia'});
assert.equal(used.currentEvent?.id, 'strike_event');
assert.equal(used.resources,0);
assert.deepEqual(regionalSponsors(roundTrip(used),strike),[]);
assert.equal(regionalProgress(start33),55);
assert.equal(regionalProgress(createScenarioState('1936','normal','zh')),65);
const waiting:GameState={...start33,pendingEvents:[],currentEvent:null,superEvent:null,month:12,
  cortes:{...start33.cortes,PSOE:300},regions:{...start33.regions,basque:{...start33.regions.basque,petition:'vote'}}};
assert.ok(getStatuteVotes(waiting,'basque').regular>=237);
const autonomous=advanceAutonomy(waiting);
assert.equal(autonomous.regionalStatuses.basque,'autonomy');
assert.equal(autonomous.regions.basque.nextElection,monthIndex(waiting)+2);
assert.equal(autonomous.regionalCooldown,0);
console.log('Regional deck and statutes passed: five cards, 13 regions, limits, cooldown, undo, saves, charter and first ballot.');
