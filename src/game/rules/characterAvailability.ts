import type { GameEvent, GameState } from '../types';

const ZAMORA = 'Niceto Alcalá-Zamora';

export const canFrancoLead = (state: GameState) =>
  state.francoStatus !== 'dead' && state.francoStatus !== 'republic';

export const canServeAsAdvisor = (state: GameState, id: string) => {
  if (id === 'Ángel Pestaña') return !state.treintistasLeft;
  if (id === 'Buenaventura Durruti') return state.durrutiAlive !== false;
  // Orobón died on 28 June. July is the first full month without him.
  if (id === 'orobon_fernandez') return state.year < 1936 || (state.year === 1936 && state.month < 7);
  return true;
};

export function removeUnavailableAdvisors(state: GameState): GameState {
  const available = (advisor: GameState['activeAdvisors'][number]) =>
    !advisor || canServeAsAdvisor(state, advisor.id);
  if (state.activeAdvisors.every(available) && state.advisorPool.every(available)) return state;
  return {
    ...state,
    activeAdvisors: state.activeAdvisors.map(advisor => available(advisor) ? advisor : null),
    advisorPool: state.advisorPool.filter(available),
  };
}

// In the provisional government the same person may hold both offices.
export function governmentAfterZamora(government: GameState['government']): GameState['government'] {
  return {
    ...government,
    ...(government.president === ZAMORA && {
      president: 'Diego Martínez Barrio', presidentZh: '迭戈·马丁内斯·巴里奥',
    }),
    ...(government.primeMinister === ZAMORA && {
      primeMinister: 'Acting cabinet coordinator', primeMinisterZh: '代理内阁协调员',
    }),
  };
}

// Old snapshots include display strings and can resume in the middle of a
// personal scene. Preserve the choices and map already settled in that save.
export function restoreCharacterContinuity(state: GameState, events: readonly GameEvent[]): GameState {
  const history = new Set([...(state.eventHistory?.triggered ?? []), ...(state.eventHistory?.resolved ?? [])]);
  const restored = { ...state };
  // In older versions the Seville and Burgos choices could overwrite these deaths.
  if (history.has('deed_success_queipo')) restored.queipoStatus = 'dead';
  if (history.has('deed_success_sanjurjo')) restored.sanjurjoStatus = 'dead';
  if (history.has('deed_success_franco')) restored.francoStatus = 'dead';
  if (history.has('deed_success_zamora')) restored.zamoraStatus = 'dead';
  if (state.scenario === '1936') restored.calvoSoteloStatus = 'dead';
  if (restored.queipoStatus === 'dead') restored.queipoRamonRecruited = false;
  if (restored.zamoraStatus === 'dead') {
    restored.government = governmentAfterZamora(state.government);
    restored.isPresidentImpeached = true;
  }
  if (state.eventHistory?.resolved?.includes('durruti_death')) restored.durrutiAlive = false;
  const noFranco = !canFrancoLead(restored);
  if (noFranco) restored.francoAfricaControl = false;

  const restore = (event: GameEvent) => {
    let id = event.id;
    if (id === 'cw_step1_sevilla_trick' && restored.queipoStatus === 'dead') {
      restored.civilWarChoices = { ...restored.civilWarChoices, step1: 'quiet' };
      id = 'cw_step2_sevilla_result';
    }
    const sanjurjoAlreadyDead = restored.sanjurjoStatus === 'dead' && (
      id === 'cw_step25_sanjurjo' || (id === 'cw_step26_sanjurjo_result'
        && (history.has('deed_success_sanjurjo') || state.civilWarChoices?.step13 !== 'A'))
    );
    if (sanjurjoAlreadyDead) id = 'cw_step27_franco_africa';
    if (noFranco && (id === 'cw_step27_franco_africa' || id === 'cw_step28_franco_result')) {
      id = 'cw_step29_navy';
    }
    if (id !== event.id || UPDATED_SCENES.has(id)) {
      return events.find(definition => definition.id === id) ?? event;
    }
    return event;
  };
  restored.currentEvent = state.currentEvent ? restore(state.currentEvent) : null;
  restored.pendingEvents = state.pendingEvents.map(restore);
  return removeUnavailableAdvisors(restored);
}

const UPDATED_SCENES = new Set([
  'la_sanjurjada', 'elections_1933', 'elections_1936', 'general_election_campaign',
  'nombela_scandal', 'birth_of_fe_de_las_jons',
  'jabali', 'presidential_election_primary',
  'cw_step1_sevilla_trick', 'cw_step2_sevilla_result', 'cw_step26_sanjurjo_result',
  'cw_step27_franco_africa', 'nationalist_franco_alignment',
  'postwar_party_fates', 'postwar_veterans_return', 'iberian_final_reckoning',
]);
