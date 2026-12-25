import type { Card, GameEvent, GameState } from '../types';
import { adjustClassSupport, adjustFactionDissent, isAtOrAfter } from '../utils';
import { isRepublicanPartyPresent } from '../politicalEligibility';
import { isSpanishCivilWarOngoing } from '../rules/wartimeCoalition';
import { addLaborPressure, canUseLaborPressure, getLaborPressureCampaign } from '../rules/laborPressure';
import { LAW_LEVEL_LIMITS } from '../lawStances';
import {
  atPeace, canReviewStatutes, getStatuteVotes, parliamentaryRepublic, partnerActive,
  partnershipReady, republicanProvinces,
} from './autonomy';
import { localCandidate } from './elections';
import { monthIndex, type LevantRegionId, type RegionId, type RegionState } from './model';

type Label = readonly [en: string, zh: string];
type RegionalCardKey = RegionId | 'levant';
type Plan = {
  key: string;
  title: Label;
  detail: Label;
  cost?: number;
  gain?: number;
  blocked?: Label;
  local?: Partial<RegionState>;
  effect?: (state: GameState) => Partial<GameState>;
};

const clamp = (value: number) => Math.max(0, Math.min(100, value));
const relations = (state: GameState, party: 'PNV' | 'ERC' | 'LC' | 'PSOE', delta: number) => ({
  ...state.partyRelations, [party]: clamp((state.partyRelations[party] ?? 0) + delta),
});
const reform = (state: GameState, delta: number) => ({
  ...state.domesticPolicy, land_reform_progress: clamp(state.domesticPolicy.land_reform_progress + delta),
});
const fervor = (state: GameState) => ({ ...state.stats, revolutionaryFervor: clamp(state.stats.revolutionaryFervor + 3) });

const organizing: Record<RegionId, { recruit: Label; partnership: Label; benefit: Label }> = {
  catalonia: {
    recruit: ['Register tenants village by village', '逐村登记葡萄园佃农'],
    partnership: ['Collect signatures with the Rabassaires', '与拉巴塞尔联盟联办签名登记'],
    benefit: ['ERC relations +3. Open a channel for tenancy petitions.', 'ERC 关系 +3。开通租约递件渠道。'],
  },
  basque: {
    recruit: ['Meet the metalworkers after the shift', '换班后召集金属工人'],
    partnership: ['Register workplace injuries with ELA', '与 ELA 联办工伤登记'],
    benefit: ['PNV relations +4. ELA can sponsor the petition and coordinate wartime dispatch.', 'PNV 关系 +4。可由 ELA 协助提案和战时调度。'],
  },
  galicia: {
    recruit: ['Bring the dockers, cannery workers and drivers together', '联络码头工人、鱼罐头厂工人和司机'],
    partnership: ['Establish an inland route with PG and the cooperatives', '与 PG 和合作社开辟内陆线路'],
    benefit: ['Distribute ballots through the villages and assist displaced members without a fee.', '可沿内陆线路分发公报，战时免费接应流亡会员。'],
  },
  andalusia: {
    recruit: ['List the jobless outside the estates', '在庄园外登记待工雇农'],
    partnership: ['Run a joint hiring board with FNTT', '与 FNTT 联办招工登记'],
    benefit: ['PSOE relations +3. Open talks on a provincial petition.', 'PSOE 关系 +3。可争取各省共同提案。'],
  },
};

function organizationPlans(state: GameState, id: RegionId): Plan[] {
  const region = state.regions[id];
  const late = !!region.assembly && (region.nextElection ?? Infinity) > monthIndex(state) + 2;
  const { recruit, partnership, benefit } = organizing[id];
  return [
    {
      key: 'recruit', title: recruit, cost: 1, detail: ['Local strength +1.', '当地组织力 +1。'],
      blocked: region.strength >= 4 ? ['Local strength has reached 4.', '组织力已达上限 4。'] : undefined,
      local: { strength: region.strength + 1 },
    },
    {
      key: 'partner', title: partnership, cost: late ? 1 : 0,
      detail: late ? [benefit[0] + ' Effective next month.', benefit[1] + '选后补签，次月生效。'] : benefit,
      blocked: region.partnered ? ['Already agreed.', '已签署联办协议。']
        : partnerActive(state, id) ? undefined
        : id === 'galicia' ? ['PG forms in December 1931.', 'PG 于 1931 年 12 月成立。']
        : ['The partner must be active and eligible.', '合作方须仍可合法活动。'],
      local: { partnered: true, partnerFrom: monthIndex(state) + Number(late) },
      effect: s => id === 'galicia' ? {} : {
        partyRelations: id === 'basque' ? relations(s, 'PNV', 4)
          : relations(s, id === 'catalonia' ? 'ERC' : 'PSOE', 3),
      },
    },
  ];
}

const partnershipNeeded: Label = ['Requires a valid local partnership.', '须有生效中的本地联办协议。'];
const strengthNeeded = (n: number): Label => [`Requires local strength ${n}.`, `需要当地组织力 ${n}。 `];

function statutePlans(state: GameState, id: RegionId): Plan[] {
  const region = state.regions[id];
  if (state.regionalStatuses[id] !== 'direct' || region.petition || region.suspended
    || region.stage === 'approved' || !parliamentaryRepublic(state)) return [];
  if (region.stage === 'referendum') {
    if (id === 'catalonia' && !isAtOrAfter(state, 1932, 10)) return [];
    const { regular, compromise, required } = getStatuteVotes(state, id);
    const cannotVote = (count: number): Label | undefined => !canReviewStatutes(state)
      ? ['The Cortes must be in session.', '须有正常履职的国会。']
      : count < required ? [`Short by ${required - count} seats.`, `还缺 ${required - count} 席。 `] : undefined;
    return [
      {
        key: 'vote', title: ['Submit the original statute', '争取国会按原案审议'],
        detail: [`${regular}/${required} votes. Review starts next month.`, `赞成 ${regular} 席，需 ${required} 席。次月开始审议。`],
        blocked: cannotVote(regular), local: { petition: 'vote' },
      },
      {
        key: 'compromise', title: ['Let Madrid retain policing', '接受中央保留治安权'],
        detail: [`${compromise}/${required} votes. If needed next month, Purist dissent +3 and an assembly settlement costs 1 extra resource.`,
          `赞成 ${compromise} 席，需 ${required} 席。次月若须妥协，纯粹派异议 +3，议会办理争议多花 1 资源。`],
        blocked: regular >= required ? ['The original bill already has a majority.', '原案已有足够赞成票。'] : cannotVote(compromise),
        local: { petition: 'compromise' },
      },
    ];
  }
  const joint = partnershipReady(state, id);
  const proposal = { stage: 'proposal', petition: 'referendum' } as const;
  const strength = region.strength;
  if (id === 'basque' && isAtOrAfter(state, 1932, 7)) return [
    {
      key: 'propose', title: ['Collect signatures in all three provinces', '独立征集巴斯克三省签名'],
      detail: ['Keep independent nominations. Referendum next month.', '工厂代表独立提名。下月复核条件并公决。'],
      blocked: strength < 3 ? strengthNeeded(3) : undefined, local: proposal,
    },
    {
      key: 'joint', title: ['Let ELA sponsor the proposal', '借 ELA 联办提前提案'],
      detail: ['Referendum next month. ELA takes the joint seat. An inspection agreement costs 1 extra resource.',
        '下月复核条件并公决。联合代表席留给 ELA，议会巡检协议多花 1 资源。'],
      blocked: joint ? undefined : partnershipNeeded, local: { ...proposal, elaShortcut: true },
    },
  ];
  if (id === 'galicia' && region.stage === 'proposal') return [
    {
      key: 'propose', title: ['Print referendum leaflets at the port', '由港口工会印送公决宣传单'], cost: 1,
      detail: ['Bring the referendum forward. Support is checked next month.', '提前启动公决。次月复核动员条件。'],
      blocked: strength < 3 ? strengthNeeded(3) : undefined, local: proposal,
    },
    {
      key: 'joint', title: ['Use the inland route to distribute notices', '沿内陆线路分发公报'],
      detail: ['Hold an early referendum with PG next month.', '由 PG 协助，次月复核条件并提前公决。'],
      blocked: !joint ? partnershipNeeded : strength < 1 ? strengthNeeded(1) : undefined, local: proposal,
    },
  ];
  if (id === 'andalusia' && isAtOrAfter(state, 1933, 1)) return [
    {
      key: 'propose', title: ['Write rotating work into the Córdoba proposal', '把雇农轮工写进科尔多瓦共同提案'], cost: 1,
      detail: ['Referendum next month. Once enacted, any majority government must hear the claim.',
        '下月复核条件并公决。章程获批后，任何多数政府都须受理轮工要求。'],
      blocked: strength < 4 ? strengthNeeded(4) : undefined, local: { ...proposal, guarantee: true },
    },
    {
      key: 'joint', title: ['Back a procedural agreement with FNTT', '与 FNTT 就自治程序达成协议'], cost: 1,
      detail: ['Referendum next month. No guaranteed hiring rotation.', '下月复核条件并公决。章程不保障轮工。'],
      blocked: !joint ? partnershipNeeded : strength < 2 ? strengthNeeded(2) : undefined, local: proposal,
    },
  ];
  return [];
}

/** A local pledge is valid only while the elected signatories still have a working majority. */
export function hasAssemblyAccess(state: GameState, id: RegionId): boolean {
  const region = state.regions[id];
  const assembly = region.assembly;
  if (!atPeace(state) || !parliamentaryRepublic(state) || state.domesticPolicy.political_rights < 1
    || state.regionalStatuses[id] !== 'autonomy' || region.suspended || region.provisional
    || !assembly?.majority || !assembly.government.length
    || !assembly.government.every(p => localCandidate(state, id, p))
    || (assembly.confidence && !localCandidate(state, id, 'PRRevS'))) return false;
  if (id === 'catalonia' && assembly.government[0] === 'LC') {
    return partnershipReady(state, id) && state.partyRelations.LC >= 25;
  }
  if (assembly.promise || (id === 'andalusia' && region.guarantee)) return true;
  if (!partnershipReady(state, id)) return false;
  switch (id) {
    case 'catalonia': return assembly.government.includes('ERC');
    case 'basque': return assembly.government.includes('PNV');
    case 'galicia': return assembly.government.some(p => ['ORGA', 'IR', 'UR', 'PG'].includes(p));
    case 'andalusia': return assembly.government.includes('PSOE');
  }
}

function disputePlans(state: GameState, id: RegionId): Plan[] {
  const region = state.regions[id];
  if (region.dispute) return [];
  const lc = id === 'catalonia' && region.assembly?.majority && region.assembly.government[0] === 'LC';
  const official = {
    key: 'agreement', cost: Number(region.compromise) + Number(!!region.elaShortcut) + Number(!!lc),
    local: { dispute: 'agreement' as const },
    blocked: hasAssemblyAccess(state, id) ? undefined : lc
      ? ['Requires an active majority, the Rabassaires agreement and LC relations of 25.', '须有运作中的多数政府、拉巴塞尔联盟联办及至少 25 点 LC 关系。'] as Label
      : ['Requires a majority government and a partner in office, a statutory guarantee or a pledge.', '须有运作中的多数政府，并满足联办方执政、章程保障或执政承诺之一。'] as Label,
  };
  const direct = {
    key: 'direct', local: { dispute: 'direct' as const, strength: region.strength - 1 },
    blocked: region.strength < 3 ? strengthNeeded(3) : undefined,
  };
  if (id === 'catalonia') return [
    {
      ...official, title: lc ? ['Stay evictions for one season', '暂缓逐客一季'] : ['Set up tenancy arbitration', '设立租约仲裁'],
      detail: lc ? ['Land reform +2. LC relations +3. Keep the arbitration register.', '土改进度 +2，LC 关系 +3。留下仲裁名册。']
        : ['Land reform +5. ERC relations +4. Keep the arbitration register.', '土改进度 +5，ERC 关系 +4。留下仲裁名册。'],
      effect: s => ({ domesticPolicy: reform(s, lc ? 2 : 5), partyRelations: lc ? relations(s, 'LC', 3) : relations(s, 'ERC', 4) }),
    },
    {
      ...direct, title: ['Form village tenant defence teams', '组织各村共同护佃'],
      detail: [`Strength −1. CNT support among smallholders +2. ${lc ? 'LC' : 'ERC'} relations −5.`,
        `组织力 −1，自耕农中 CNT 支持 +2，${lc ? 'LC' : 'ERC'} 关系 −5。留下护佃队。`],
      effect: s => ({ classes: adjustClassSupport(s.classes, 'Labradores', 'CNT_FAI', 2), partyRelations: relations(s, lc ? 'LC' : 'ERC', -5) }),
    },
  ];
  if (id === 'basque') {
    const pressure = canUseLaborPressure(state) && state.domesticPolicy.workplace_safety < LAW_LEVEL_LIMITS.workplace_safety;
    const previous = getLaborPressureCampaign(state);
    const replace = pressure && previous && previous.lawId !== 'workplace_safety';
    return [
      {
        ...official, title: ['Sign the joint shipyard inspection book', '签署船厂联合巡检协议'],
        detail: [
          (pressure ? 'Safety pressure +2.' : 'CNT support among industrial workers +1.') + ' PNV relations +5. Keep the inspection book.' + (replace ? ' Replaces the current labor demand.' : ''),
          (pressure ? '工作安全压力 +2。' : '产业工人中 CNT 支持 +1。') + 'PNV 关系 +5。留下联合巡检簿。' + (replace ? '将替换当前劳动诉求。' : ''),
        ],
        effect: s => ({
          ...(pressure ? addLaborPressure(s, 'workplace_safety', 2) : { classes: adjustClassSupport(s.classes, 'Obreros', 'CNT_FAI', 1) }),
          partyRelations: relations(s, 'PNV', 5),
        }),
      },
      {
        ...direct, title: ['Elect independent night-shift delegates', '成立独立夜班委员会'],
        detail: ['Strength −1. CNT support among industrial workers +2. PNV relations −5.', '组织力 −1，产业工人中 CNT 支持 +2，PNV 关系 −5。留下夜班代表。'],
        effect: s => ({ classes: adjustClassSupport(s.classes, 'Obreros', 'CNT_FAI', 2), partyRelations: relations(s, 'PNV', -5) }),
      },
    ];
  }
  if (id === 'galicia') return [
    {
      ...official, title: ['Set rates for fish and return loads of grain', '订立农渔双向运价协议'],
      detail: ['CNT support among smallholders +2. Set up inland grain depots.', '自耕农中 CNT 支持 +2。留下内陆粮站。'],
      effect: s => ({ classes: adjustClassSupport(s.classes, 'Labradores', 'CNT_FAI', 2) }),
    },
    {
      ...direct, title: ['Charter a fleet of trucks at the docks', '组织码头工会包车互助'],
      detail: ['Strength −1. Gain 2 resources and keep the port fleet.', '组织力 −1，资源 +2。留下港口车队。'], gain: 2,
    },
  ];
  return [
    {
      ...official, title: ['Publish the municipal hiring rotation', '由乡镇公布轮工顺序'],
      detail: ['Land reform +6. PSOE relations +4. Keep the public roster.', '土改进度 +6，PSOE 关系 +4。留下公示名册。'],
      effect: s => ({ domesticPolicy: reform(s, 6), partyRelations: relations(s, 'PSOE', 4) }),
    },
    {
      ...direct, title: ['Let farmhands assign shifts in the villages', '雇农工会自行轮派工作'],
      detail: ['Strength −1. CNT support among farmhands +3. Authority −2. Keep the village roster.', '组织力 −1，雇农中 CNT 支持 +3，共和国权威 −2。留下村社名册。'],
      effect: s => ({
        classes: adjustClassSupport(s.classes, 'Braceros', 'CNT_FAI', 3),
        stats: { ...s.stats, republicanAuthority: clamp(s.stats.republicanAuthority - 2) },
      }),
    },
  ];
}

function wartimePlans(state: GameState, id: RegionId): Plan[] {
  const region = state.regions[id];
  if (!state.civilWarSetupCompletedAt || region.wartimeAction) return [];
  const held = republicanProvinces(state, id);
  const ally = !state.iberianDefense && isRepublicanPartyPresent(state, 'CNT_FAI');
  const agreement = region.dispute === 'agreement';
  const direct = region.dispute === 'direct';
  if (id === 'catalonia') {
    const barcelona = held.includes('barcelona');
    const erc = isRepublicanPartyPresent(state, 'ERC');
    const plans: Plan[] = [{
      key: 'warehouse', title: ['Share the relief warehouse with the city', '与市政人员共管救济仓'],
      detail: ['ERC relations +5. The arbitration register waives the resettlement fee.', 'ERC 关系 +5。持仲裁名册免安置费。'],
      cost: agreement ? 0 : 1,
      blocked: ally && barcelona && erc && !region.suspended ? undefined
        : ['Requires Republican Barcelona and cooperation with ERC.', '须由共和国控制巴塞罗那，且 ERC 仍可合作。'],
      effect: s => ({ partyRelations: relations(s, 'ERC', 5) }),
    }];
    if (region.psucRelation !== undefined) plans.push({
      key: 'ration', title: ['Share ration books with PSUC', '与 PSUC 共用配给簿'],
      detail: ['No fee. PSUC relations +5. Local strength −1.', '免安置费。PSUC 地方关系 +5，组织力 −1。'],
      blocked: !ally || !barcelona || !localCandidate(state, id, 'PSUC')
        ? ['Requires Republican Barcelona and an active PSUC.', '须由共和国控制巴塞罗那，且 PSUC 仍可合作。']
        : region.strength < 1 ? strengthNeeded(1) : undefined,
      local: { strength: region.strength - 1, psucRelation: clamp(region.psucRelation + 5) },
    });
    plans.push({
      key: 'canteen', title: barcelona ? ['Open a union canteen', '工会独立开设食堂'] : ['Receive evacuated families in the rear', '在后方接应撤离家庭'],
      detail: [
        'Revolutionary fervor +3.' + (erc ? ' ERC relations −3.' : '') + (direct ? ' Tenant teams bring 1 resource.' : ''),
        '革命热情 +3。' + (erc ? 'ERC 关系 −3。' : '') + (direct ? '护佃队带来 1 资源。' : ''),
      ],
      gain: Number(direct),
      effect: s => ({ stats: fervor(s), ...(erc ? { partyRelations: relations(s, 'ERC', -3) } : {}) }),
    });
    return plans;
  }
  if (id === 'basque') {
    if (!isAtOrAfter(state, 1936, 10) && !region.provisional && !region.assembly) return [];
    const setup = state.civilWarChoices?.step5_basque;
    const refund = agreement || partnershipReady(state, id) || setup === 'A';
    const delegates = direct || setup === 'C';
    const pnv = isRepublicanPartyPresent(state, 'PNV') && (region.provisional || region.assembly?.government.includes('PNV'));
    return [
      {
        key: 'dispatch', title: ['Accept joint dispatch from Guernica', '承认联合调度'],
        detail: ['PNV relations +6.' + (refund ? ' Recover 1 resource.' : ''), 'PNV 关系 +6。' + (refund ? '经费结余返还 1 资源。' : '')],
        gain: Number(refund),
        blocked: ally && pnv && !region.suspended && held.includes('vizcaya') && state.regionalStatuses[id] === 'autonomy'
          ? undefined : ['Requires Republican Vizcaya and PNV in the Basque government.', '须由共和国控制比斯开，且 PNV 参与自治政府。'],
        effect: s => ({ partyRelations: relations(s, 'PNV', 6) }),
      },
      {
        key: 'families', title: held.length ? ['Receive workers’ families at the union halls', '工会接应工人家属'] : ['Open reception posts in the rear', '在后方设立家属接待站'],
        detail: [
          'Revolutionary fervor +3.' + (delegates ? ' CNT support among industrial workers +1.' : '') + (setup === 'B' ? ' Purist dissent −2.' : ''),
          '革命热情 +3。' + (delegates ? '产业工人中 CNT 支持 +1。' : '') + (setup === 'B' ? '纯粹派异议 −2。' : ''),
        ],
        effect: s => ({
          stats: fervor(s),
          ...(delegates ? { classes: adjustClassSupport(s.classes, 'Obreros', 'CNT_FAI', 1) } : {}),
          ...(setup === 'B' ? { factions: adjustFactionDissent(s.factions, 'Puristas', -2) } : {}),
        }),
      },
    ];
  }
  if (id === 'galicia') {
    const port = ally && (held.includes('coruna') || held.includes('pontevedra'));
    const cost = direct || partnershipReady(state, id) ? 0 : 1;
    const plans: Plan[] = [
      {
        key: 'shipping', title: ['Protect the last shipping route', '保住最后一条海运线'],
        detail: agreement ? ['Inland depots bring the return to 2 resources.', '凭内陆粮站获得 2 资源。'] : ['Gain 1 resource.', '获得 1 资源。'],
        gain: agreement ? 2 : 1,
        blocked: port ? undefined : ['Requires Republican cooperation and A Coruña or Pontevedra.', '须与共和国合作，且共和国控制拉科鲁尼亚或蓬特韦德拉。'],
      },
      {
        key: 'exiles', title: ['Receive exiled members', '接应流亡会员'],
        detail: ['Purist dissent −4. Port trucks or the inland route waive the cost.', '纯粹派异议 −4。港口车队或内陆线路免除费用。'],
        cost, effect: s => ({ factions: adjustFactionDissent(s.factions, 'Puristas', -4) }),
      },
    ];
    if (!port && state.resources < cost) plans.push({
      key: 'missing', title: ['Register the missing', '登记失联者'], detail: ['Purist dissent −1.', '纯粹派异议 −1。'],
      effect: s => ({ factions: adjustFactionDissent(s.factions, 'Puristas', -1) }),
    });
    return plans;
  }
  return [
    {
      key: 'harvest', title: ['Have the municipalities collect grain', '组织市镇收粮'],
      detail: ['Authority +3.' + (agreement ? ' The public roster saves 1 resource.' : ''), '共和国权威 +3。' + (agreement ? '凭公示名册获得 1 资源。' : '')],
      gain: Number(agreement),
      blocked: ally && held.length ? undefined : ['Requires cooperation and at least one Republican province.', '须与共和国合作，且共和国控制当地至少一省。'],
      effect: s => ({ stats: { ...s.stats, republicanAuthority: clamp(s.stats.republicanAuthority + 3) } }),
    },
    {
      key: 'resettle', title: held.length ? ['Resettle displaced farmhands', '安置流离失所的雇农'] : ['Receive farmhands in the rear', '在后方接应雇农'],
      detail: ['CNT support among farmhands +1.' + (direct ? ' Revolutionary fervor +3.' : ''), '雇农中 CNT 支持 +1。' + (direct ? '凭村社名册使革命热情 +3。' : '')],
      effect: s => ({ classes: adjustClassSupport(s.classes, 'Braceros', 'CNT_FAI', 1), ...(direct ? { stats: fervor(s) } : {}) }),
    },
  ];
}

// Levante groups three unions' requests on one card. It has no common statute or assembly.
const levantPlans: (Plan & { key: LevantRegionId })[] = [
  {
    key: 'valencia',
    title: ['Fund the citrus packers’ strike kitchen', '资助柑橘包装工人的罢工食堂'],
    detail: ['CNT support among industrial workers +2.', '产业工人中 CNT 支持 +2。'],
    cost: 1,
    effect: state => ({ classes: adjustClassSupport(state.classes, 'Obreros', 'CNT_FAI', 2) }),
  },
  {
    key: 'murcia',
    title: ['Back the farmhands’ boycott of hiring agents', '支持果园雇农抵制招工中介'],
    detail: ['CNT support among farmhands +2. Defying the municipal hiring board costs 2 Republican authority.',
      '雇农中 CNT 支持 +2。绕过市镇招工委员会，共和国权威 −2。'],
    effect: state => ({
      classes: adjustClassSupport(state.classes, 'Braceros', 'CNT_FAI', 2),
      stats: { ...state.stats, republicanAuthority: clamp(state.stats.republicanAuthority - 2) },
    }),
  },
  {
    key: 'balearic',
    title: ['Borrow from the sailors’ mutual aid fund', '向海员工会互助金借款'],
    detail: ['Gain 1 resource. Drawing on family relief money raises Purist dissent by 2.',
      '资源 +1。动用家属救济款，纯粹派异议 +2。'],
    gain: 1,
    effect: state => ({ factions: adjustFactionDissent(state.factions, 'Puristas', 2) }),
  },
];

function plansFor(state: GameState, id: RegionalCardKey): Plan[] {
  if (state.isGameOver) return [];
  if (id === 'levant') {
    return atPeace(state) || (isSpanishCivilWarOngoing(state) && state.civilWarSetupCompletedAt) ? levantPlans : [];
  }
  if (!state.regions?.[id]) return [];
  if (isSpanishCivilWarOngoing(state)) return wartimePlans(state, id);
  if (!atPeace(state)) return [];
  return [...organizationPlans(state, id), ...statutePlans(state, id), ...disputePlans(state, id)];
}

function blocked(state: GameState, plan: Plan | undefined): Label | undefined {
  if (!plan) return ['This option is no longer available.', '局势已变，此方案不再适用。'];
  if (state.regionalCooldown > 0) return ['Regional affairs are on cooldown.', '地区事务仍在冷却中。'];
  if (plan.blocked) return plan.blocked;
  if (state.resources < (plan.cost ?? 0)) return [`Requires ${plan.cost} resources.`, `共需 ${plan.cost} 资源。`];
}

const canUse = (state: GameState, id: RegionalCardKey) => plansFor(state, id).some(plan => !blocked(state, plan));

function group(key: string): Label {
  if (key === 'valencia') return ['Valencia', '瓦伦西亚'];
  if (key === 'murcia') return ['Murcia', '穆尔西亚'];
  if (key === 'balearic') return ['Balearic Islands', '巴利阿里群岛'];
  if (['recruit', 'partner'].includes(key)) return ['Organize', '组织'];
  if (['propose', 'joint', 'vote', 'compromise'].includes(key)) return ['Statute', '章程'];
  if (['agreement', 'direct'].includes(key)) return ['Dispute', '争议'];
  return ['Relief', '战时'];
}

/** Rebuild the selected plan against live state, including changing fees and wartime control. */
export function regionalOptions(state: GameState, id: RegionalCardKey, territory?: LevantRegionId): GameEvent['options'] {
  const plans = plansFor(state, id);
  return (territory ? plans.filter(plan => plan.key === territory) : plans).map(plan => {
    const current = (s: GameState) => plansFor(s, id).find(choice => choice.key === plan.key);
    const reason = (s: GameState) => blocked(s, current(s));
    const heading = group(plan.key);
    return {
      text: heading[0] + ' · ' + plan.title[0],
      textZh: heading[1] + ' · ' + plan.title[1],
      subtitle: (plan.cost ? `Cost: ${plan.cost} resource(s). ` : '') + plan.detail[0],
      subtitleZh: (plan.cost ? `共花费 ${plan.cost} 资源。` : '') + plan.detail[1],
      condition: s => !reason(s),
      unavailableSubtitle: s => reason(s)?.[0] ?? '',
      unavailableSubtitleZh: s => reason(s)?.[1] ?? '',
      effect: (s: GameState): Partial<GameState> => {
        const chosen = current(s);
        if (!chosen || blocked(s, chosen)) return {};
        const result: Partial<GameState> = {
          resources: s.resources - (chosen.cost ?? 0) + (chosen.gain ?? 0),
          regionalCooldown: 5,
          ...chosen.effect?.(s),
          currentEvent: null,
        };
        if (id !== 'levant') {
          const region = { ...s.regions[id], ...chosen.local };
          if (isSpanishCivilWarOngoing(s)) region.wartimeAction = true;
          result.regions = { ...s.regions, [id]: region };
        }
        return result;
      },
    };
  });
}

const warTitles: Record<RegionId, Label> = {
  catalonia: ['The second key to Barcelona', '巴塞罗那的第二把钥匙'],
  basque: ['A call from Guernica', '格尔尼卡来电'],
  galicia: ['The last ship out', '最后一班出港的船'],
  andalusia: ['Who takes the next harvest?', '谁来接收下一季的粮食？'],
};

function openCard(state: GameState, id: RegionalCardKey, card: Card): Partial<GameState> {
  const region = id === 'levant' ? undefined : state.regions[id];
  const war = id !== 'levant' && isSpanishCivilWarOngoing(state);
  const summary: Label = !region ? ['', '']
    : war ? ['Only one wartime operation is possible here.', '当地战时事务只能办理一次。']
    : region.stage === 'approved' ? ['The statute is in force.', '章程已生效。']
    : region.petition ? ['The petition is under review.', '章程已进入审议程序。']
    : region.stage === 'referendum' ? ['The referendum has passed.', '公决已通过，等待国会批准。']
    : region.stage === 'proposal' ? ['The municipalities have agreed.', '市镇提案已成立。']
    : ['The statute is still being drafted.', '章程仍在起草中。'];
  return {
    currentEvent: {
      id: card.id + '_event',
      meta: { category: 'cnt', flow: 'solo', series: ['regional_affairs'], tags: ['external', 'repeatable'] },
      date: { year: state.year, month: state.month },
      title: war ? warTitles[id][0] : card.title,
      titleZh: war ? warTitles[id][1] : card.titleZh,
      description: (war ? '' : card.description + '\n\n') + summary[0]
        + (region ? ` Strength ${region.strength}/4. ` : '') + 'Choose one action. All regional cards then rest for 5 months.',
      descriptionZh: (war ? '' : card.descriptionZh + '\n\n') + summary[1]
        + (region ? `组织力 ${region.strength}/4。` : '') + '本次可办一项，确认后所有地区牌共同冷却 5 个月。',
      options: regionalOptions(state, id),
    },
  };
}

export const cataloniaCard: Card = {
  id: 'regional_catalonia',
  title: 'Catalonia',
  titleZh: '加泰罗尼亚',
  type: 'Regional',
  description: 'Catalonia is the stronghold of Iberian anarcho-syndicalism. Barcelona’s factories, printing presses and union halls answer to the CNT-FAI. Yet we must also reckon with the demands of the Republican Left of Catalonia (ERC), our Marxist rivals and the Rabassaires tenant farmers.',
  descriptionZh: '加泰罗尼亚是伊比利亚无政府工团主义的核心堡垒，巴塞罗那的工厂、印刷所与工会大厅听命于 CNT-FAI 的号令。但我们也必须处理加泰罗尼亚共和左翼（ERC）、马克思主义对手以及拉巴萨雷斯佃农的诉求。',
  cost: 1,
  condition: state => canUse(state, 'catalonia'),
  effect: state => openCard(state, 'catalonia', cataloniaCard),
};

export const basqueCard: Card = {
  id: 'regional_basque',
  title: 'Basque Country',
  titleZh: '巴斯克',
  type: 'Regional',
  description: 'The Basque provinces are known for their Catholic piety, the heavy industry of Biscay and a deeply rooted Basque nationalism. For anarcho-syndicalism to take root among Bilbao’s workers, we must navigate relations with the Basque Nationalist Party (PNV) and the Catholic unions.',
  descriptionZh: '巴斯克各省以天主教虔诚、比斯开的重工业以及根深蒂固的巴斯克民族主义著称。无政府工团主义在此必须与巴斯克民族主义党（PNV）及天主教工会周旋，才能扎根于毕尔巴鄂的工人群体。',
  cost: 1,
  condition: state => canUse(state, 'basque'),
  effect: state => openCard(state, 'basque', basqueCard),
};

export const galiciaCard: Card = {
  id: 'regional_galicia',
  title: 'Galicia',
  titleZh: '加利西亚',
  type: 'Regional',
  description: 'Galicia is home to smallholders, tenant farmers and fishing syndicates along the coast. Local bosses (caciques) and the Catholic Church still cast a long shadow. The CNT has taken root among cannery and maritime workers in Vigo and A Coruña, and among rural labourers eager to abolish the foro system of land rents.',
  descriptionZh: '加利西亚遍布小农、佃农与沿海渔业工团，地方豪强（Caciques）与天主教会的阴影仍未散去。CNT 在此扎根于维戈、拉科鲁尼亚的罐头厂与海洋工人，以及渴望废除“福罗”佃租制的乡村无产者。',
  cost: 1,
  condition: state => canUse(state, 'galicia'),
  effect: state => openCard(state, 'galicia', galiciaCard),
};

export const andalusiaCard: Card = {
  id: 'regional_andalusia',
  title: 'Andalusia',
  titleZh: '安达卢西亚',
  type: 'Regional',
  description: 'Andalusia’s vast aristocratic estates (latifundios) and tens of thousands of landless labourers (braceros) make it the fiercest battleground of rural class struggle in Spain. Harsh seasonal unemployment and social conflict have given anarchism a fervent rural following, but the CNT also faces a challenge from the UGT’s agricultural federation, the FNTT.',
  descriptionZh: '安达卢西亚坐拥广袤的贵族大庄园（Latifundios）与数以万计的无地雇农（Braceros），这是西班牙农村阶级斗争最激烈的战场。伴随着残酷的季节性失业与社会冲突，无政府主义在此拥有狂热的乡村根基，但 CNT 也必须面对 UGT 旗下 FNTT 农业工会的冲击。',
  cost: 1,
  condition: state => canUse(state, 'andalusia'),
  effect: state => openCard(state, 'andalusia', andalusiaCard),
};

export const levantCard: Card = {
  id: 'regional_levant',
  title: 'Levante',
  titleZh: '莱万特',
  type: 'Regional',
  description: 'Three letters reach the national committee. Citrus packers in Valencia need food, farmhands in Murcia call for a boycott, and sailors in the Balearic Islands offer a loan from their relief fund.',
  descriptionZh: '全国委员会收到三封信。瓦伦西亚的柑橘包装工人缺粮，穆尔西亚的果园雇农想抵制招工中介，巴利阿里群岛的海员愿意从互助金里借出一笔钱。',
  cost: 1,
  condition: state => canUse(state, 'levant'),
  effect: state => openCard(state, 'levant', levantCard),
};

export const REGIONAL_CARDS: Card[] = [cataloniaCard, basqueCard, galiciaCard, andalusiaCard, levantCard];
