import type { GameEvent } from '../../types';
import { settleWartimeEconomy } from '../../rules/wartimeEconomy';

export const economyWartimeRouteDebate: GameEvent = {
  id: 'economy_wartime_route_debate',
  meta: { category: 'war', flow: 'inline.root', series: ['economy', 'civil_war'], tags: ['journal'] },
  condition: () => false,
  title: 'Two Seals, One Signature',
  titleZh: '两枚公章，一处落款',
  description: 'Two delegates lay their reports on the National Committee’s table. Both have met their targets this month. Both have brought a decree for us to sign.\n\nThe bakers’ delegate opens a ration book. “Yesterday a woman queued outside my shop for three hours. I could tell her exactly how much bread she was owed. I couldn’t tell her when the flour would arrive. Give the unions the final say over deliveries.”\n\nA delegate from the production boards unfolds a timetable. “And yesterday three committees laid claim to the same train. Which two do I turn away? Give us one plan that every workshop can count on.”\n\nThe secretary sets down her pen. “I can send out one order tonight. Whose seal goes on it?”',
  descriptionZh: '两份报告摆上了全国委员会的长桌。两边都在这个月兑现了承诺，也都带来了一份等着签字的决议。\n\n面包工会的代表翻开一本口粮簿。“昨天，有位妇女在我店门口排了三个钟头。我能告诉她，她家该领多少面包。可她问面粉什么时候到，我答不上来。物资先送到哪里，得由工会说了算。”\n\n生产委员会的代表摊开一张时刻表。“也是昨天，三个委员会都说同一列火车归他们用。你让我回绝哪两家？各地的工厂得有一份都能作数的计划。”\n\n书记员搁下钢笔。“今晚只能发出一道命令。同志们，盖谁的章？”',
  options: [
    {
      text: 'Give the unions the final say. Adopt Wartime Coordination.',
      textZh: '盖工会的章。由战时统筹委员会决定分配次序。',
      subtitle: 'Wartime Coordination wins. Republican authority +6, CNT support among the petty bourgeoisie −3. Decide next whether to give the committees statutory powers.',
      subtitleZh: '战时统筹胜出，革命军事化结束。共和国权威 +6，小资产阶级对 CNT 的支持 −3。接下来决定是否将委员会的权力写入法律。',
      effect: state => settleWartimeEconomy(state, 'coordination', 'vote'),
    },
    {
      text: 'Give the production boards the final say. Adopt Revolutionary Militarization.',
      textZh: '盖生产委员会的章。按革命军事化路线统一排定生产。',
      subtitle: 'Revolutionary Militarization wins. Republican authority −5, FAI influence +6. Decide next who will direct the factories.',
      subtitleZh: '革命军事化胜出，战时统筹结束。共和国权威 −5，FAI 影响力 +6。接下来决定由谁直接管理工厂。',
      effect: state => settleWartimeEconomy(state, 'conversion', 'vote'),
    },
  ],
};
