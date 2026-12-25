import type { GameState, JournalEntryDef } from '../types';
import { canReviewStatutes } from '../regional/autonomy';
import { REGION_IDS, REGION_INFO } from '../regional/model';

const stagePoints = { draft: 0, proposal: 5, referendum: 15, approved: 35 };
export const regionalProgress = (state: GameState): number => Math.min(100,
  state.domesticPolicy.regional_autonomy_progress
  + REGION_IDS.reduce((sum, id) => sum + stagePoints[state.regions[id].stage], 0));

const complete = (state: GameState) => regionalProgress(state) === 100
  && REGION_IDS.some(id => state.regionalStatuses[id] === 'autonomy');

export const regionalIssuesJournal: JournalEntryDef = {
  id: 'journal_regional_issues',
  title: 'The Regional Question',
  titleZh: '地区问题',
  description: 'Each region counts once at its highest stage. A municipal proposal is worth 5 points, a referendum 15 and an enacted statute 35. National advocacy adds points but cannot enact a statute.',
  descriptionZh: '每地按最高阶段计分。市镇提案 5 分，公决通过 15 分，章程生效 35 分。全国倡议可以加分，章程仍须经国会批准。',
  successCondition: 'Reach 100 points with at least one autonomous region.',
  successConditionZh: '至少一地获得自治，合计达到 100 分。',
  successEffectDesc: 'Pending statutes no longer erode Republican authority.',
  successEffectDescZh: '积压的章程不再削弱共和国权威。',
  failureCondition: 'Tension reaches 90.',
  failureConditionZh: '紧张度达到 90。',
  failureEffectDesc: 'Regional actions remain available.',
  failureEffectDescZh: '仍可办理地区事务。',
  hasProgress: true,
  progressMax: 100,
  getProgress: regionalProgress,
  getGoalLines: state => [
    ...REGION_IDS.map(id => {
      const region = state.regions[id];
      const pending = region.stage === 'referendum' ? region.pendingMonths ?? 0 : 0;
      return {
        text: REGION_INFO[id].en + (pending ? ` · ${pending} months pending` : ''),
        textZh: REGION_INFO[id].zh + (pending ? ` · 待批 ${pending} 个月` : ''),
        current: stagePoints[region.stage], target: 35, met: region.stage === 'approved',
      };
    }),
    {
      text: 'National advocacy', textZh: '全国倡议',
      current: state.domesticPolicy.regional_autonomy_progress, target: 100,
      met: complete(state),
    },
  ],
  checkStatus: (state, entry) => {
    if (entry.status === 'completed' || entry.status === 'failed') return null;
    if (state.scenario === '1931' && state.government.type === 'Provisional Government') return 'inactive';
    if (complete(state)) return 'completed';
    return state.stats.tension >= 90 ? 'failed' : 'active';
  },
  activeEffect: {
    description: 'The longest pending statute costs 1 authority after 6 months of parliamentary business, then every 3 months. War and dissolution pause the count.',
    descriptionZh: '按等待最久的公决案计，国会搁置满 6 个月后共和国权威 −1，此后每 3 个月再减 1。战争和国会停摆期间暂停。',
    apply: state => {
      if (!canReviewStatutes(state) || complete(state)) return {};
      const oldest = Math.max(...REGION_IDS.map(id => {
        const region = state.regions[id];
        return state.regionalStatuses[id] === 'direct' && region.stage === 'referendum'
          && !region.suspended ? region.pendingMonths ?? 0 : 0;
      }));
      if (oldest < 6 || oldest % 3 !== 0) return {};
      return { stats: { ...state.stats, republicanAuthority: Math.max(0, state.stats.republicanAuthority - 1) } };
    },
  },
};
