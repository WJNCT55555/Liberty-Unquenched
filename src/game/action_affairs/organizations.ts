import { Card, GameState } from '../types';
import { adjustClassSupport, adjustFactionDissent, adjustFactionDissents, adjustFactionInfluence } from '../utils';
import { fijlCard } from './fijl';
import { landAndFreedom } from './land_and_freedom';
import { media } from './media';
import { mujeresLibresCard } from './mujeres_libres';
import { prrevsCampaigning } from './prrevs_campaigning';
import { isPrrevsRouteOpen } from '../rules/prrevs';
import { adjustCntMilitiaManpower, isOrganizationEstablished, setOrganizationEstablished } from '../organizations';

export const organizationsCard: Card = {
  id: 'organizations',
  title: 'Confederal Organizations',
  titleZh: '组织',
  type: 'Action',
  description: 'Anarchism is not only a distant vision; it is also a way of life, as well as a scaffold for revolution. Through our vast network of union branches, cultural centers, and mutual aid groups, we provide support to the working class where the bourgeois state fails.',
  descriptionZh: '无政府主义不仅是一种遥远的愿景；更是一种生活方式，同时也是革命的脚手架。通过我们庞大的工会分会、文化中心和互助团体网络，我们在资产阶级国家失败的地方为工人阶级提供支持。',
  cost: 1,
  condition: (state) => state.organizations_timer <= 0,
  effect: (state: GameState) => ({
    organizations_timer: 6,
    currentEvent: {
      id: 'organizations_decision',
      date: { year: state.year, month: state.month },
      title: 'Confederal Organizations',
      titleZh: '组织',
      description: 'The union is building the new society within the shell of the old. Where should we allocate our resources?',
      descriptionZh: '工会在旧社会的躯壳内建设新社会。我们应该将资源分配到哪里？',
      options: [
        {
          text: 'Fund Media & Publishers (-1 Resource)',
          textZh: '资助我们的媒体和无政府主义出版社 (-1 资源)',
          subtitle: 'Spread our ideas through the printed word and trigger Media options immediately.',
          subtitleZh: '通过印刷品传播我们的理念，直接跳转并触发媒体活动。',
          condition: (s: GameState) => s.resources >= 1,
          unavailableSubtitle: () => 'Need at least 1 resource.',
          unavailableSubtitleZh: () => '资源不足。',
          effect: (s: GameState) => {
            const mediaResult = media.effect(s);
            return {
              resources: s.resources - 1,
              // Intentionally bypasses the media cooldown so this funding action can jump directly into Media options.
              propaganda_timer: 0,
              currentEvent: mediaResult.currentEvent
            };
          }
        },
        {
          text: 'Expand Ateneos Libertarios (-1 Resource)',
          textZh: '扩展自由雅典学院 (-1 资源)',
          subtitle: 'Cultural centers to educate the workers and reduce factionalism.',
          subtitleZh: '建立文化中心以教育工人，通过文化认同减少内部派系分歧。',
          condition: (s: GameState) => s.resources >= 1,
          unavailableSubtitle: () => 'Need at least 1 resource.',
          unavailableSubtitleZh: () => '资源不足。',
          effect: (s: GameState) => {
            const newFactions = adjustFactionDissents(s.factions, { Faistas: -6, Treintistas: -6, Cenetistas: -6 });

            return {
              resources: s.resources - 1,
              factions: newFactions,
              ateneos_established: (s.ateneos_established || 0) + 1
            };
          }
        },
        {
          text: 'Arm Comités de Defensa (-1 Resource)',
          textZh: '武装防卫委员会 (-1 资源)',
          subtitle: 'Prepare our defense committees for the inevitable conflict with the state.',
          subtitleZh: '让我们的防卫委员会为与国家机器之间不可避免的冲突做好准备。',
          condition: (s: GameState) => s.resources >= 1 && isOrganizationEstablished(s, 'DC'),
          unavailableSubtitle: (s: GameState) => !isOrganizationEstablished(s, 'DC')
            ? 'Requires Comités de Defensa to be established.'
            : 'Need at least 1 resource.',
          unavailableSubtitleZh: (s: GameState) => !isOrganizationEstablished(s, 'DC')
            ? '需要先成立防御委员会组织。'
            : '资源不足。',
          effect: (s: GameState) => {
            const newFactions = adjustFactionDissent(s.factions, 'Treintistas', 6);

            return {
              resources: s.resources - 1,
              factions: newFactions,
              ...adjustCntMilitiaManpower(s, 1000),
            };
          }
        },
        ...(isOrganizationEstablished(state, 'FNA') ? [{
              text: 'Open Land and Freedom (-1 Resource)',
              textZh: '进入土地与自由（-1 资源）',
              subtitle: 'Use the FNA network to open the Land and Freedom decisions immediately.',
              subtitleZh: '借助全国农民联合会网络，直接进入土地与自由决策。',
              condition: (s: GameState) => s.resources >= 1,
              unavailableSubtitle: () => 'Need at least 1 resource.',
              unavailableSubtitleZh: () => '需要至少 1 资源。',
              effect: (s: GameState) => {
                const landResult = landAndFreedom.effect(s);
                return {
                  resources: s.resources - 1,
                  currentEvent: landResult.currentEvent
                };
              }
            }] : []),
        ...(isOrganizationEstablished(state, 'ML') ? [{
              text: 'Open Mujeres Libres',
              textZh: '进入自由女性',
              subtitle: 'Open the Mujeres Libres decisions immediately, bypassing its standalone card cooldown.',
              subtitleZh: '直接进入自由女性决策，并绕过其独立卡牌冷却。',
              effect: (s: GameState) => {
                const mujeresResult = mujeresLibresCard.effect(s);
                return {
                  mujeres_libres_timer: 0,
                  currentEvent: mujeresResult.currentEvent
                };
              }
            }] : []),
        ...(isOrganizationEstablished(state, 'FIJL') ? [{
              text: 'Open FIJL Youth',
              textZh: '进入伊青联',
              subtitle: 'Open the FIJL decisions immediately, bypassing its standalone card cooldown.',
              subtitleZh: '直接进入伊青联决策，并绕过其独立卡牌冷却。',
              effect: (s: GameState) => {
                const fijlResult = fijlCard.effect(s);
                return {
                  fijl_timer: 0,
                  currentEvent: fijlResult.currentEvent
                };
              }
            }] : []),
        ...(isPrrevsRouteOpen(state) && isOrganizationEstablished(state, 'PRRevS') ? [{
              text: 'Open PRRevS Electoral Campaign',
              textZh: '进入PRRevS选举宣传',
              subtitle: 'Open the PRRevS electoral campaign decisions immediately, bypassing its campaign cooldown.',
              subtitleZh: '直接进入PRRevS选举宣传决策，并绕过竞选冷却。',
              effect: (s: GameState) => {
                const prrevsResult = prrevsCampaigning.effect(s);
                return {
                  prrevs_campaign_timer: 0,
                  currentEvent: prrevsResult.currentEvent
                };
              }
            }] : []),
        ...(!isOrganizationEstablished(state, 'FIJL') ? [{
              text: 'Establish FIJL Youth (-2 Resources)',
              textZh: '推动伊青联（FIJL）成立 (-2 资源)',
              subtitle: 'Mobilize the next generation of anarchists. Once established, the independent FIJL action card becomes available.',
              subtitleZh: '动员下一代无政府主义者，为组织注入新鲜血液。成立后，独立的伊青联行动卡牌将可用。',
              condition: (s: GameState) => s.resources >= 2,
              unavailableSubtitle: () => 'Need at least 2 resources.',
              unavailableSubtitleZh: () => '需要至少 2 资源。',
              effect: (s: GameState) => {
                let newFactions = adjustFactionInfluence(s.factions, 'Faistas', 5);
                newFactions = adjustFactionDissent(newFactions, 'Treintistas', 3);

                return {
                  resources: s.resources - 2,
                  factions: newFactions,
                  ...setOrganizationEstablished(s, 'FIJL'),
                  ...adjustCntMilitiaManpower(s, 500),
                };
              }
            }] : []),
        ...(!isOrganizationEstablished(state, 'ML') ? [{
              text: 'Establish Mujeres Libres (-2 Resources)',
              textZh: '推动自由妇女组织(Mujeres Libres)成立 (-2 资源)',
              subtitle: 'Empower women and challenge the reactionary influence of the Church. Once established, the independent Mujeres Libres action card becomes available.',
              subtitleZh: '赋予妇女权利，挑战教会的保守影响，扩大我们的社会基础。成立后，独立的自由女性行动卡牌将可用。',
              condition: (s: GameState) => s.resources >= 2,
              unavailableSubtitle: () => 'Need at least 2 resources.',
              unavailableSubtitleZh: () => '需要至少 2 资源。',
              effect: (s: GameState) => {
                let newClasses = s.classes;

                newClasses = adjustClassSupport(newClasses, 'Braceros', 'CNT_FAI', 5);
                newClasses = adjustClassSupport(newClasses, 'Obreros', 'CNT_FAI', 3);
                newClasses = adjustClassSupport(newClasses, 'Clero', 'CNT_FAI', -5);

                return {
                  resources: s.resources - 2,
                  classes: newClasses,
                  ...setOrganizationEstablished(s, 'ML'),
                };
              }
            }] : []),
        {
          text: 'Do nothing',
          textZh: '当前不分配资金给任何项目',
          subtitle: 'Conserve our resources for now.',
          subtitleZh: '暂时保留资源，静待时机。',
          effect: (s: GameState) => ({})
        }
      ]
    }
  })
};
