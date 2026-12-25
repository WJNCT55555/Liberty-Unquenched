import type { GameEvent } from '../types';
import { isAtOrAfter } from '../utils';
import { isOrganizationEstablished } from '../organizations';
import { ensureLawAtLeast } from '../rules/lawChange';

const governmentCrisisMeta = {
  category: 'politics' as const,
  flow: 'solo' as const,
  series: ['government_crisis'],
};

/**
 * 桑胡尔霍事件（1932 年 8 月）。
 *
 * 两个选项都在向政府施压推进改革：土地改革法进到 L1，军官改革法至少进到 L1。这里用
 * `ensureLawAtLeast`（「至少到这一级」）而不是直接写 1——事件本身是「共和派借镇压政变
 * 之机推进立法」，如果相关法律已经走得比 1 级更远，它不该被这条新闻拉回去。
 */
export const laSanjurjada: GameEvent = {
  id: 'la_sanjurjada',
  meta: governmentCrisisMeta,
  date: { year: 1932, month: 8 },
  condition: (state) => isAtOrAfter(state, 1932, 8) && state.government.type === 'Republican-Socialist Cabinet',
  title: state => state.sanjurjoStatus === 'dead' ? 'The August Revolt' : 'La Sanjurjada',
  titleZh: state => state.sanjurjoStatus === 'dead' ? '八月政变' : '桑胡尔霍事件',
  description: state => state.sanjurjoStatus === 'dead'
    ? 'A group of officers opposed to the regional statutes has risen against the Republic. The revolt failed in Madrid. In Seville, a joint strike by the CNT and UGT and the intervention of loyal security forces brought it to an end. The Cortes now has a chance to revive the stalled reforms.'
    : 'General José Sanjurjo has led a military uprising against the Republic, citing the deterioration of public order and the government\'s regional statutes. While the coup has largely failed in big cities like Madrid, it succeeded momentarily in Seville before being crushed by the strike action of the CNT and UGT, and loyal security forces.',
  descriptionZh: state => state.sanjurjoStatus === 'dead'
    ? '一批反对地区自治法案的军官发动了政变。马德里的政变很快失败。在塞维利亚，CNT 与 UGT 联合罢工，忠于共和国的治安部队平息了叛乱。议会终于有机会重启搁置的改革。'
    : '何塞·桑胡尔霍将军领导了一场反对共和国的军事政变，理由是公共秩序恶化和政府的地区自治法案。虽然政变在马德里等大城市大体失败，但它在塞维利亚一度成功，随后被 CNT 和 UGT 的罢工行动以及忠诚的安全部队镇压。',
  image: 'sanjurjada',
  options: [
    {
      text: 'The Republic is taking root; let us accelerate our legislative reforms.',
      textZh: '共和已经深入人心，加紧共和国的立法建设。',
      effect: (state) => ({
        coupSystemActive: true,
        domesticPolicy: {
          ...state.domesticPolicy,
          land_law: ensureLawAtLeast(state, 'land_law', 1),
          land_reform_progress: Math.min(100, state.domesticPolicy.land_reform_progress + 10),
        },
        stats: {
          ...state.stats,
          armyLoyalty: Math.max(0, state.stats.armyLoyalty - 5)
        }
      })
    },
    {
      text: 'We must pressure the officials in government to forcefully implement the military reform act.',
      textZh: '我们必须照会在政府中的官员，强硬推行军官改革法案。',
      condition: (state) => isOrganizationEstablished(state, 'PRRevS') && state.cntStance === 'govern',
      unavailableSubtitle: () => 'Requires the PRRevS to be formed and the CNT in government.',
      unavailableSubtitleZh: () => '需要PRRevS成立且CNT参与执政。',
      effect: (state) => {
        return {
          coupSystemActive: true,
          domesticPolicy: {
            ...state.domesticPolicy,
            army_reform_law: ensureLawAtLeast(state, 'army_reform_law', 1)
          },
          stats: {
            ...state.stats,
            armyLoyalty: Math.max(0, state.stats.armyLoyalty - 10)
          }
        };
      }
    }
  ]
};
