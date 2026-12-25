import type { GameEvent } from '../types';
import { getDueGeneralElectionKind } from '../rules/electionSchedule';
import {
  generalElectionCampaignOptions,
  hasPopularFront,
  opposePopularFront,
} from './general_election';

const election1936Meta = {
  category: 'politics' as const,
  flow: 'inline.root' as const,
  series: ['elections', 'election_1936'],
  tags: ['election'],
};

const election1936CampaignOptions: GameEvent['options'] = [
  {
    ...generalElectionCampaignOptions[1],
    text: state => hasPopularFront(state) ? 'Amnesty first! Mobilize voters for the Popular Front.'
      : 'Amnesty first! Mobilize voters for sympathetic left-wing parties.',
    textZh: state => hasPopularFront(state) ? '特赦优先！动员工人投票支持人民阵线。'
      : '特赦优先！动员工人投票支持友好的左翼政党。',
    subtitle: 'Lift the abstention campaign. CNT voters back friendly left-wing parties without joining their lists.',
    subtitleZh: '停止弃权宣传，号召 CNT 选民支持友好的左翼政党。CNT 不加入候选名单。',
  },
  {
    ...generalElectionCampaignOptions[0],
    text: 'Absolute Abstention! "No votéis" – The ballot box is the tomb of revolution.',
    textZh: '绝对弃权！“不要投票”——选票箱是革命的坟墓。',
    subtitle: 'CNT voters abstain. Faísta influence and revolutionary fervor rise.',
    subtitleZh: 'CNT 选民弃权。无政府主义者的影响力和革命热情上升。',
  },
  ...generalElectionCampaignOptions.slice(2),
  opposePopularFront,
];

/** Historical presentation root for the second constitutional dissolution. */
export const elections1936: GameEvent = {
  id: 'elections_1936',
  meta: election1936Meta,
  date: { year: 1936, month: 2 },
  condition: (state) => state.scenario !== '1936'
    && getDueGeneralElectionKind(state) === 'historical_1936',
  title: '1936 General Elections',
  titleZh: '1936年大选',
  description: state => hasPopularFront(state)
    ? 'The Radical–CEDA cabinet has fallen. The Popular Front promises amnesty. Families of prisoners urge the unions to turn out, while militants insist that the CNT should keep its distance. What should the unions tell their members?'
    : 'The Radical–CEDA cabinet has fallen. The left enters the election without a Popular Front pact. Local unions debate whether to mobilize for amnesty. Only alliances formed before the vote can pool their seats.',
  descriptionZh: state => hasPopularFront(state)
    ? '激进党—CEDA 内阁倒台了。人民阵线承诺实行特赦，囚犯家属恳请工会动员投票，坚持反议会立场的同志却要求 CNT 与竞选联盟划清界限。各地工会该如何回应？'
    : '激进党—CEDA 内阁倒台了。左翼各党未能组成人民阵线。各地工会正在争论，要不要为了争取特赦而动员投票。只有选前已经结盟的政党才能合并计算议席。',
  options: election1936CampaignOptions,
};
