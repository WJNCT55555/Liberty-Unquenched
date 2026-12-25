import type { GameState } from '../types';

type Policy = GameState['domesticPolicy'];

// Only these two statutes have their own costs and party stances in this group.
export const WOMENS_RIGHTS_LAWS = ['abortion_rights', 'divorce_rights'] as const;
export const isWomensRightsLaw = (key: string): key is typeof WOMENS_RIGHTS_LAWS[number] =>
  WOMENS_RIGHTS_LAWS.some(id => id === key);

/** The suffrage entry is a view of political rights, including any later rollbacks. */
export const getWomensSuffrage = (policy: Policy) =>
  policy.political_rights >= 3 ? 'universal' : policy.political_rights === 2 ? 'limited' : 'none';

export const hasFullWomensRights = (policy: Policy) =>
  WOMENS_RIGHTS_LAWS.every(id => policy[id] === 1) && getWomensSuffrage(policy) === 'universal';
