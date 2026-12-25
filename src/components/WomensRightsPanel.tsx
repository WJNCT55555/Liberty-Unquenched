import React from 'react';
import { ArrowRight, HeartPulse, Scale, Venus, Vote } from 'lucide-react';
import type { GameState } from '../game/types';
import { LAW_DEFINITION_BY_ID } from '../game/rules/policyDefinitions';
import { getWomensSuffrage, WOMENS_RIGHTS_LAWS } from '../game/rules/womensRights';

interface Props {
  policy: GameState['domesticPolicy'];
  isZh: boolean;
  expanded: boolean;
  onOpen: () => void;
}

const suffrageLabels = {
  none: { zh: '未获选举权', en: 'No vote' },
  limited: { zh: '有限选举权', en: 'Limited' },
  universal: { zh: '完全普选', en: 'Universal' },
};

export const WomensRightsPanel = ({ policy, isZh, expanded, onOpen }: Props) => {
  const lang = isZh ? 'zh' : 'en';
  const suffrage = getWomensSuffrage(policy);
  const votingLaw = LAW_DEFINITION_BY_ID.political_rights;
  const votingLevel = votingLaw.levels[policy.political_rights] ?? votingLaw.levels[0];
  const entries = [
    ...WOMENS_RIGHTS_LAWS.map(id => {
      const law = LAW_DEFINITION_BY_ID[id];
      const granted = policy[id] === 1;
      return {
        id,
        title: law.name[lang],
        Icon: id === 'abortion_rights' ? HeartPulse : Scale,
        granted,
        status: granted ? (isZh ? '已合法化' : 'Legal') : (isZh ? '未合法化' : 'Prohibited'),
        description: law.levels[granted ? 1 : 0].description[lang],
        effect: law.levels[1].effect[lang],
        source: id === 'abortion_rights'
          ? (isZh ? '卫生部 · 公共卫生' : 'Health Ministry · Public Health')
          : (isZh ? '制宪议会 · 离婚法' : 'Constituent Cortes · Divorce Law'),
        enactment: id === 'abortion_rights'
          ? (isZh ? 'CNT 参政并掌管卫生部后，可在「公共卫生」中选择「推动堕胎合法化」。'
            : 'With the CNT in government and heading the Health Ministry, choose to legalize abortion on the Public Health card.')
          : (isZh ? '1932 年 2 月起由《离婚法》事件确立。1933 和 1936 剧本开局时已生效。'
            : 'The Divorce Law event grants this right from February 1932. It is in force at the start of the 1933 and 1936 scenarios.'),
      };
    }),
    {
      id: votingLaw.id,
      title: isZh ? '女性选举权' : 'Women’s suffrage',
      Icon: Vote,
      granted: suffrage !== 'none',
      status: suffrageLabels[suffrage][lang],
      description: votingLevel.description[lang],
      effect: isZh ? '月度效果计入政治权利。' : 'Monthly effects are counted under Political Rights.',
      source: votingLaw.name[lang] + ' · ' + votingLevel.name[lang],
      enactment: isZh ? '政治权利法案决定女性的选举资格。法案扩大或限制选举权时，此处同步更新。'
        : 'Political Rights determines whether women can vote. Changes to that law appear here automatically.',
    },
  ];

  if (!expanded) return (
    <section className="relative col-span-full min-w-0 border border-[#524c44] bg-[#f7f2e7] hover:bg-[#fdfaf3]">
      <header className="flex items-center justify-between border-b border-[#524c44] border-t-2 border-t-[#51335c] bg-[#e6decb] px-3 py-1.5">
        <h3 className="flex items-center gap-2.5 font-serif text-[16px] font-bold leading-none text-[#211f1c]">
          <span className="law-page__icon h-7 w-7"><Venus className="h-4 w-4" aria-hidden /></span>
          {isZh ? '女性权利' : 'Women’s Rights'}
        </h3>
        <button type="button" onClick={onOpen}
          aria-label={isZh ? '查看女性权利详情' : 'View women’s rights details'}
          className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#51335c] after:absolute after:inset-0 focus-visible:outline-2">
          {isZh ? '查看详情' : 'View details'} <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </header>
      <dl className="grid grid-cols-3 divide-x divide-[#c7bca8] py-2.5">
        {entries.map(({ id, Icon, title, granted, status }) => (
          <div key={id} className="flex min-w-0 flex-col items-center justify-between gap-1.5 px-1 text-center md:flex-row md:px-3 lg:px-5">
            <dt className="flex items-center gap-2 font-serif text-sm font-bold leading-tight text-[#211f1c] md:text-left">
              <Icon className="hidden h-5 w-5 shrink-0 text-[#51335c] md:block" aria-hidden />
              {title}
            </dt>
            <dd className={`shrink-0 border px-1.5 py-0.5 text-xs font-semibold ${granted ? 'border-[#7d2226] text-[#7d2226]' : 'border-[#8a8175] text-[#5d574e]'}`}>
              {status}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );

  return (
    <div className="grid gap-3 md:grid-cols-3">
      {entries.map(({ id, title, Icon, granted, status, description, effect, source, enactment }) => (
        <article key={id} className="law-page__card gap-3 p-4">
          <div className="flex items-center gap-2 text-[#51335c]">
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <h3 className="font-serif text-lg font-bold">{title}</h3>
          </div>
          <div>
            <span className={`inline-block border px-2 py-1 text-xs font-bold ${granted ? 'border-[#7d2226] text-[#7d2226]' : 'border-[#8a8175] text-[#5d574e]'}`}>
              {status}
            </span>
            <p className="mt-2 text-[13px] leading-relaxed text-[#211f1c]">{description}</p>
          </div>
          <div className="border-t border-[#c7bca8] pt-3 text-xs leading-relaxed text-[#3c3832]">
            <p className="font-semibold">{source}</p>
            <p className="mt-1">{enactment}</p>
            {id === 'political_rights' && (
              <button type="button" onClick={onOpen} className="mt-3 flex items-center gap-1 font-bold text-[#51335c] underline underline-offset-4">
                {isZh ? '查看政治权利' : 'View Political Rights'} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </div>
          <div className="mt-auto border-t border-[#c7bca8] pt-3 text-xs leading-relaxed text-[#3c3832]">
            <p className="font-semibold text-[#685e50]">
              {id !== 'political_rights' && !granted
                ? (isZh ? '通过后的月度效果' : 'Monthly effect if enacted')
                : (isZh ? '月度效果' : 'Monthly effect')}
            </p>
            <p className="mt-1">{effect}</p>
          </div>
        </article>
      ))}
    </div>
  );
};
