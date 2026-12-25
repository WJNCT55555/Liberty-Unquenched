import { getPartyName } from "./partyNames";
import { hasCoupEnded } from "./rules/republicCrisis";
import {
  EffectPreviewLine,
  Faction,
  GameEvent,
  GameState,
  Party,
  SocialClass,
  UnionShareKey
} from './types';
import { collectClassSupportAdjustments, collectFactionInfluenceAdjustments, getDissentMultiplier } from './utils';
import type { ClassPoliticalForce, ClassSupportAdjustment, FactionInfluenceAdjustment } from './utils';
import { UNION_SHARE_LABELS } from './unions';
import { MILITARIZATION_GROUP_INFO } from './rules/militarization';
import { getWorkerControlEquivalent } from './rules/controlShares';
import { isWomensRightsLaw } from './rules/womensRights';
import type { ArmyIdentity } from '../map/types_map';

type Labels = { label: string; labelZh: string };
type FieldConfig = Labels & { reverseTone?: boolean; suffix?: string; suffixZh?: string };

const TOP_LEVEL_FIELDS: Record<string, FieldConfig> = {
  actionsLeft: { label: 'AP', labelZh: '行动点' },
  resources: { label: 'Resources', labelZh: '资源' },
  armaments: { label: 'Armaments', labelZh: '军备' },
  dues: { label: 'Dues', labelZh: '会费' },
  budget: { label: 'Budget', labelZh: '预算' },
  gold_reserves: { label: 'Gold reserves', labelZh: '黄金储备' },
  foreign_exchange: { label: 'Foreign exchange', labelZh: '外汇' },
  public_debt: { label: 'Public debt', labelZh: '公共债务', reverseTone: true },
  military_spending: { label: 'Military spending', labelZh: '军事开支' },
  coalition_dissent: { label: 'Coalition dissent', labelZh: '执政联盟不满', reverseTone: true },
  coupProgress: { label: 'Coup progress', labelZh: '政变进度', reverseTone: true },
  economy_growth: { label: 'Economic growth', labelZh: '经济增长' },
  inflation_rate: { label: 'Inflation', labelZh: '通胀率', reverseTone: true },
  unemployment_rate: { label: 'Unemployment', labelZh: '失业率', reverseTone: true },
  workersAllianceProgress: { label: 'Workers Alliance progress', labelZh: '工人联盟进度' },
  cntVotingRate: { label: 'CNT voting rate', labelZh: 'CNT投票率' },
  prrevsConstructionLevel: { label: 'PRRevS construction level', labelZh: 'PRRevS建设等级' },
  prrevs_formed_months: { label: 'PRRevS formed months', labelZh: 'PRRevS成立月数' },
  ateneos_established: { label: 'Ateneos Libertarios', labelZh: '自由雅典学苑' },
  advisorActionTimer: { label: 'Advisor cooldown', labelZh: '顾问冷却', reverseTone: true },
  fundraising_timer: { label: 'Fundraising cooldown', labelZh: '筹款冷却', reverseTone: true },
  regionalCooldown: { label: 'Shared regional cooldown (months)', labelZh: '地区牌共享冷却（月）', reverseTone: true },
  propaganda_timer: { label: 'Media cooldown', labelZh: '媒体冷却', reverseTone: true },
  propaganda_by_deed_timer: { label: 'Propaganda by the Deed cooldown', labelZh: '以行动宣传冷却', reverseTone: true },
  assassination_success_base: { label: 'Assassination success base', labelZh: '暗杀成功率基准' },
  mitin_popular_timer: { label: 'Popular Assembly cooldown', labelZh: '群众集会冷却', reverseTone: true },
  prrevs_campaign_timer: { label: 'PRRevS campaign cooldown', labelZh: 'PRRevS竞选冷却', reverseTone: true },
  organizations_timer: { label: 'Organizations cooldown', labelZh: '组织事务冷却', reverseTone: true },
  fijl_timer: { label: 'FIJL cooldown', labelZh: 'FIJL冷却', reverseTone: true },
  mujeres_libres_timer: { label: 'Mujeres Libres cooldown', labelZh: '自由女性冷却', reverseTone: true },
  international_relations_timer: { label: 'International contacts cooldown', labelZh: '国际联系冷却', reverseTone: true },
  choose_enemies_timer: { label: 'Choosing enemies cooldown', labelZh: '选择敌人冷却', reverseTone: true },
  inter_party_relationships_timer: { label: 'Inter-party relations cooldown', labelZh: '党际关系冷却', reverseTone: true },
  military_policy_timer: { label: 'Military policy cooldown', labelZh: '军事政策冷却', reverseTone: true },
  police_affairs_timer: { label: 'Police affairs cooldown', labelZh: '警察事务冷却', reverseTone: true },
  agricultural_policy_timer: { label: 'Agricultural policy cooldown', labelZh: '农业政策冷却', reverseTone: true },
  labor_rights_timer: { label: 'Labor rights cooldown', labelZh: '劳工权利冷却', reverseTone: true },
  labor_affairs_timer: { label: 'Labor affairs cooldown', labelZh: '劳工事务冷却', reverseTone: true },
  education_policy_timer: { label: 'Public instruction cooldown', labelZh: '公共教育冷却', reverseTone: true },
  public_works_timer: { label: 'Public works cooldown', labelZh: '公共工程冷却', reverseTone: true },
  commerce_policy_timer: { label: 'Commerce cooldown', labelZh: '商业冷却', reverseTone: true },
  judiciary_timer: { label: 'Judiciary reform cooldown', labelZh: '司法改革冷却', reverseTone: true },
  health_timer: { label: 'Health reform cooldown', labelZh: '卫生改革冷却', reverseTone: true },
  fiscal_policy_timer: { label: 'Fiscal policy cooldown', labelZh: '财政政策冷却', reverseTone: true },
  aragon_front_timer: { label: 'Aragon cooldown', labelZh: '阿拉贡冷却', reverseTone: true },
  militia_reorg_timer: { label: 'Militia reorganization cooldown', labelZh: '民兵整编冷却', reverseTone: true },
  arms_acquisition_timer: { label: 'Arms acquisition cooldown', labelZh: '军备获取冷却', reverseTone: true },
  anarchy_tanks_timer: { label: 'Tank program cooldown', labelZh: '坦克项目冷却', reverseTone: true },
  prepare_revolution_timer: { label: 'Revolutionary preparation cooldown', labelZh: '革命准备冷却', reverseTone: true },
  paseo_timer: { label: 'Paseo cooldown', labelZh: '散步冷却', reverseTone: true },
  internationalBrigades: { label: 'International Brigades', labelZh: '国际纵队' },
  tankResearchProgress: { label: 'Tank research progress', labelZh: '坦克研发进度' },
  covert_ops_france: { label: 'Covert operations in France', labelZh: '法国秘密行动' },
  covert_ops_portugal: { label: 'Covert operations in Portugal', labelZh: '葡萄牙秘密行动' },
  radio: { label: 'Radio network', labelZh: '广播网络' },
  cinema: { label: 'Cinema network', labelZh: '电影网络' },
  commercialized_propaganda: { label: 'Commercial propaganda', labelZh: '商业化宣传' },
  campaign_propaganda: { label: 'Campaign propaganda', labelZh: '动员宣传' },
  ideological_propaganda: { label: 'Ideological propaganda', labelZh: '意识形态宣传' },
  leverage: { label: 'Leverage', labelZh: '政治筹码' },
  // ---- Economy Reform（经济改造，docs/经济改造方案.md §8.2）----
  agricultural_cooperative: { label: 'Agricultural cooperatives', labelZh: '农业合作社' },
  land_requisition: { label: 'Land requisition', labelZh: '土地征用' },
  land_redemption: { label: 'Land redemption', labelZh: '土地赎买' },
  land_voluntary_collectivization: { label: 'Voluntary collectivization', labelZh: '自愿集体化' },
  land_forced_collectivization: { label: 'Forced collectivization', labelZh: '强制集体化', reverseTone: true },
  currency_abolition: { label: 'Abolition of money', labelZh: '废除货币' },
  private_bank_seizure: { label: 'Bank deposits seized', labelZh: '私营银行没收' },
  mutual_credit_network: { label: 'Mutual credit', labelZh: '地方互助信贷' },
  credit_exchange_committee: { label: 'Credit & Exchange Committee', labelZh: '信用与兑换委员会' },
  rail_nationalization: { label: 'Railways nationalized', labelZh: '铁路国有化' },
  coal_nationalization: { label: 'Coal nationalized', labelZh: '煤炭国有化' },
  industrial_cooperative: { label: 'Industrial cooperatives', labelZh: '工业合作社' },
  foreign_capital_seizure: { label: 'Foreign capital seized', labelZh: '外资没收' },
  supply_coordination_network: { label: 'Supply coordination', labelZh: '物资调控网络' },
  wartime_requisition: { label: 'Wartime requisition', labelZh: '战时农业征发' },
  family_rationing: { label: 'Family rationing', labelZh: '家庭口粮本配给' },
  war_industry_conversion: { label: 'War industry conversion', labelZh: '军工紧急转产' },
  wartime_trade_monopoly: { label: 'Wartime trade monopoly', labelZh: '战时外贸垄断' },
  industry_policy_timer: { label: 'Industry & commerce cooldown', labelZh: '工业与商业冷却', reverseTone: true },
  trade_policy_timer: { label: 'Commerce & trade cooldown', labelZh: '商业与贸易冷却', reverseTone: true },
  fiscal_measures_timer: { label: 'Fiscal instruments cooldown', labelZh: '财政手段冷却', reverseTone: true },
  land_and_freedom_timer: { label: 'Land and freedom cooldown', labelZh: '土地与自由冷却', reverseTone: true }
};

/**
 * 所有权饼的分项标签（docs/工人控制度改造方案.md §2.1）。
 * 分项的增量以 `controlShares.land.church` 这样的嵌套路径出现在补丁里，
 * 因此这里额外提供一组"嵌套字段路径"映射供 `addUnionShareDiffs` 式的比较使用。
 */
export const OWNERSHIP_FIELD_LABELS: Record<string, Labels> = {
  'land.church': { label: 'Church land', labelZh: '教会土地' },
  'land.latifundia': { label: 'Large estates', labelZh: '大庄园所有制' },
  'land.smallholders': { label: 'Yeomen & smallholders', labelZh: '中小地主与自耕农' },
  'land.cooperative': { label: 'Agricultural cooperatives', labelZh: '农业合作社' },
  'land.collective': { label: 'Agricultural collectives', labelZh: '农业集体' },
  'land.state': { label: 'State land', labelZh: '国有土地' },
  'industry.foreign': { label: 'Foreign capital', labelZh: '外资控制' },
  'industry.bigCapital': { label: 'Large private capital', labelZh: '大资本私有制' },
  'industry.smallBusiness': { label: 'Small proprietors', labelZh: '小业主私有制' },
  'industry.cooperative': { label: 'Industrial cooperatives', labelZh: '工业合作社' },
  'industry.union': { label: 'Local union ownership', labelZh: '地方工会所有制' },
  'industry.state': { label: 'State ownership', labelZh: '国有制' }
};

const BOOLEAN_FIELDS: Record<string, Labels> = {
  ceda_formed: { label: 'CEDA formed', labelZh: 'CEDA成立' },
  ir_formed: { label: 'Izquierda Republicana formed', labelZh: '共和左翼成立' },
  ur_formed: { label: 'Unión Republicana formed', labelZh: '共和联盟成立' },
  internationalBrigadesFormed: { label: 'International Brigades formed', labelZh: '国际纵队成立' },
  tankResearchCompleted: { label: 'Tank research completed', labelZh: '坦克研发完成' },
  aragonCouncilExists: { label: 'Aragon Council exists', labelZh: '阿拉贡委员会存在' },
  hasArmoredCars: { label: 'Armored cars unlocked', labelZh: '装甲车辆解锁' },
  impeachPresidentAvailable: { label: 'Impeachment available', labelZh: '弹劾可用' },
  isPresidentImpeached: { label: 'President impeached', labelZh: '总统已被弹劾' },
  gibraltar_resolved: { label: 'Gibraltar resolved', labelZh: '直布罗陀问题已处理' },
  andorra_secured: { label: 'Andorra secured', labelZh: '安道尔通道已确保' },
  usa_total_embargo: { label: 'US total embargo', labelZh: '美国全面禁运' },
  latin_american_diaspora_mobilized: { label: 'Latin American diaspora mobilized', labelZh: '拉美侨民已动员' },
  moscowGoldTransferred: { label: 'Moscow gold transferred', labelZh: '莫斯科黄金已转移' },
  pceAcceptsComintern: { label: 'PCE accepts Comintern', labelZh: 'PCE接受共产国际' }
};

const STAT_LABELS: Record<keyof GameState['stats'], Labels & { reverseTone?: boolean }> = {
  armyLoyalty: { label: 'Army loyalty', labelZh: '军队忠诚' },
  tension: { label: 'Tension', labelZh: '紧张局势', reverseTone: true },
  anarchistMilitia: { label: 'Anarchist militia', labelZh: '无政府主义民兵' },
  republicanAuthority: { label: 'Republican authority', labelZh: '共和国权威' },
  revolutionaryFervor: { label: 'Revolutionary fervor', labelZh: '革命热情' },
  bureaucratization: { label: 'Bureaucratization', labelZh: '官僚化', reverseTone: true }
};

/** `workerControl` 已从 `stats` 删除；它只是所有权饼的派生预览行。 */
const WORKER_CONTROL_LABEL: Labels = { label: 'Control obrero', labelZh: '工人控制程度' };

const DOMESTIC_POLICY_LABELS: Record<keyof GameState['domesticPolicy'], Labels & { reverseTone?: boolean }> = {
  land_law: { label: 'Land law', labelZh: '土地法' },
  public_order_law: { label: 'Public order law', labelZh: '公共秩序法' },
  security_corps_law: { label: 'Security corps law', labelZh: '治安机关法' },
  army_reform_law: { label: 'Army reform law', labelZh: '军队改革法' },
  militia_legality_law: { label: 'Militia legality law', labelZh: '民兵合法性法' },
  land_reform_progress: { label: 'Land reform progress', labelZh: '土地改革进度' },
  regional_autonomy_progress: { label: 'Regional autonomy progress', labelZh: '区域自治进度' },
  judiciary_reform_progress: { label: 'Judiciary reform progress', labelZh: '司法改革进度' },
  health_reform_progress: { label: 'Public health reform progress', labelZh: '公共卫生改革进度' },
  max_hours_law: { label: 'Maximum-hours law', labelZh: '最高工时法' },
  min_wage: { label: 'Minimum wage', labelZh: '最低工资' },
  workplace_safety: { label: 'Workplace safety', labelZh: '工作场所安全' },
  political_rights: { label: 'Political rights', labelZh: '政治权利' },
  abortion_rights: { label: 'Abortion rights', labelZh: '堕胎权' },
  divorce_rights: { label: 'Divorce rights', labelZh: '离婚权' },
  religion_policy: { label: 'Religious policy', labelZh: '宗教政策' },
  education_institutions: { label: 'Education institutions', labelZh: '教育机构' },
  language_policy: { label: 'Language policy', labelZh: '语言政策' },
  union_status: { label: 'Union status', labelZh: '工会地位' },
  mixed_jury_cnt_opposed: { label: 'CNT opposes mixed juries', labelZh: 'CNT反对混合陪审团' }
};

const RELATION_LABELS: Record<keyof GameState['relations'], Labels> = {
  uk: { label: 'UK relations', labelZh: '英国关系' },
  usa: { label: 'USA relations', labelZh: '美国关系' },
  france: { label: 'France relations', labelZh: '法国关系' },
  germany: { label: 'Germany relations', labelZh: '德国关系' },
  italy: { label: 'Italy relations', labelZh: '意大利关系' },
  portugal: { label: 'Portugal relations', labelZh: '葡萄牙关系' },
  ussr: { label: 'USSR relations', labelZh: '苏联关系' },
  mexico: { label: 'Mexico relations', labelZh: '墨西哥关系' },
  internationalSocialists: { label: 'International socialist relations', labelZh: '国际社会主义者关系' },
  syndicalistParty: { label: 'Syndicalist Party relations', labelZh: '工团党关系' }
};

const FACTION_LABELS: Record<Faction, Labels> = {
  Treintistas: { label: 'Treintistas', labelZh: '三十人集团' },
  Cenetistas: { label: 'Cenetistas', labelZh: '工团派' },
  Faistas: { label: 'Faistas', labelZh: '无政府主义者' },
  Puristas: { label: 'Puristas', labelZh: '纯粹派' },
  Jabalistas: { label: 'Jabalistas', labelZh: '野猪议员' }
};

const CLASS_LABELS: Record<SocialClass, Labels> = {
  Obreros: { label: 'Obreros', labelZh: '产业工人' },
  Braceros: { label: 'Braceros', labelZh: '雇农' },
  Labradores: { label: 'Labradores', labelZh: '自耕农' },
  Latifundistas: { label: 'Latifundistas', labelZh: '贵族大地主' },
  PequenaBurguesia: { label: 'Pequeña Burguesía', labelZh: '小资产阶级' },
  Intelectuales: { label: 'Intelectuales', labelZh: '知识分子' },
  Burguesia: { label: 'Burguesía', labelZh: '工业资产阶级' },
  Clero: { label: 'Clero', labelZh: '天主教会' }
};

const PARTY_LABELS: Record<'CNT_FAI' | Party, Labels> = {
  CNT_FAI: { label: 'CNT-FAI', labelZh: 'CNT-FAI' },
  POUM: { label: 'POUM', labelZh: 'POUM' },
  PCE: { label: 'PCE', labelZh: 'PCE' },
  PSOE: { label: 'PSOE', labelZh: 'PSOE' },
  PS: { label: 'Syndicalist Party', labelZh: '工团党' },
  ERC: { label: 'ERC', labelZh: 'ERC' },
  LC: { label: 'Lliga', labelZh: '地区联盟 / 加泰罗尼亚联盟' },
  IR: { label: 'AR / IR', labelZh: '共和行动 / 共和左翼' },
  UR: { label: 'PRRS / UR', labelZh: '激进社会共和党 / 共和联盟' },
  PNV: { label: 'PNV', labelZh: 'PNV' },
  PRR: { label: 'PRR', labelZh: '激进共和党' },
  DLR: { label: 'DLR', labelZh: '自由共和右翼' },
  AP: { label: 'AP / CEDA', labelZh: 'AP / CEDA阶段' },
  RE: { label: 'Spanish Renovation', labelZh: '西班牙革新党' },
  CT: { label: 'Traditionalist Communion', labelZh: '传统主义联盟' },
  FE: { label: 'Falange', labelZh: '长枪党' },
  FET: { label: 'FET', labelZh: '西班牙传统主义长枪党' },
  Other: { label: 'Other parties', labelZh: '其他政党' },
  PRRevS: { label: 'PRRevS', labelZh: 'PRRevS' }
};

const CLASS_FORCES_TO_REPORT = new Set(['CNT_FAI', 'PRR', 'PCE', 'FE', 'POUM', 'PSOE', 'PS']);

export const formatSignedNumber = (value: number): string => {
  const normalized = Math.abs(value) < 0.005 ? 0 : Number(value.toFixed(2));
  const asText = normalized.toFixed(2).replace(/\.?0+$/, '');
  return normalized > 0 ? `+${asText}` : asText;
};

export const formatEffectPreviewLine = (line: EffectPreviewLine, isZh: boolean): string => {
  if (line.text || line.textZh) {
    return isZh ? line.textZh || line.text || '' : line.text || line.textZh || '';
  }

  const label = isZh ? line.labelZh || line.label || '' : line.label || line.labelZh || '';
  const suffix = isZh ? line.suffixZh || line.suffix || '' : line.suffix || line.suffixZh || '';
  const value = line.value === undefined ? '' : ` ${formatSignedNumber(line.value)}${suffix}`;
  return `${label}${value}`;
};

const toneFromValue = (value: number, reverseTone = false): EffectPreviewLine['tone'] => {
  if (Math.abs(value) < 0.005) return 'neutral';
  const positive = value > 0;
  return positive === !reverseTone ? 'positive' : 'negative';
};

export const effectLine = (
  label: string,
  labelZh: string,
  value: number,
  options: { reverseTone?: boolean; suffix?: string; suffixZh?: string } = {}
): EffectPreviewLine => ({
  label,
  labelZh,
  value,
  suffix: options.suffix,
  suffixZh: options.suffixZh,
  tone: toneFromValue(value, options.reverseTone)
});

export const textPreview = (
  text: string,
  textZh: string,
  tone: EffectPreviewLine['tone'] = 'neutral'
): EffectPreviewLine => ({
  text,
  textZh,
  tone
});

export const scaledDelta = (state: GameState, delta: number): number => delta * getDissentMultiplier(state.factions);

const resolveDelta = (state: GameState, delta: number, scaledByDissent?: boolean): number => (
  scaledByDissent ? scaledDelta(state, delta) : delta
);

export const resourcePreview = (delta: number): EffectPreviewLine => effectLine('Resources', '资源', delta);
export const armamentPreview = (delta: number): EffectPreviewLine => effectLine('Armaments', '军备', delta);

export const statPreview = (
  state: GameState,
  stat: keyof GameState['stats'],
  delta: number,
  options: { scaledByDissent?: boolean } = {}
): EffectPreviewLine => {
  const labels = STAT_LABELS[stat];
  return effectLine(labels.label, labels.labelZh, resolveDelta(state, delta, options.scaledByDissent), {
    reverseTone: labels.reverseTone
  });
};

export const factionDissentPreview = (faction: Faction, delta: number): EffectPreviewLine => {
  const labels = FACTION_LABELS[faction];
  return effectLine(`${labels.label} dissent`, `${labels.labelZh}不满`, delta, { reverseTone: true });
};

export const factionInfluencePreview = (faction: Faction, delta: number): EffectPreviewLine => {
  const labels = FACTION_LABELS[faction];
  return effectLine(`${labels.label} influence`, `${labels.labelZh}影响力`, delta);
};

export const classSupportPreview = (
  state: GameState,
  socialClass: SocialClass,
  force: ClassPoliticalForce | 'PRRevS',
  delta: number,
  options: { scaledByDissent?: boolean } = {}
): EffectPreviewLine => {
  const classLabels = CLASS_LABELS[socialClass];
  
  let partyNameEn: string = force;
  let partyNameZh: string = force;
  if (['CNT_FAI', 'POUM', 'PCE', 'PSOE', 'PS', 'ERC', 'LC', 'IR', 'UR', 'PNV', 'PRR', 'DLR', 'AP', 'RE', 'CT', 'FE', 'PRRevS', 'Other'].includes(force)) {
    partyNameEn = getPartyName(state, force as any, false, true);
    partyNameZh = getPartyName(state, force as any, true, true);
  }

  return effectLine(
    `${classLabels.label} support for ${partyNameEn}`,
    `${classLabels.labelZh}对${partyNameZh}支持率`,
    resolveDelta(state, delta, options.scaledByDissent)
  );
};
export const eventPreview = (title: string, titleZh: string): EffectPreviewLine => (
  textPreview(`Open event: ${title}`, `打开事件：${titleZh}`)
);

export const endEventPreview = (): EffectPreviewLine => textPreview('End current event', '结束当前事件');

const humanizeKey = (key: string): Labels => ({
  label: key.replace(/_/g, ' '),
  labelZh: key
});

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null
);

const clonePlain = <T>(value: T): T => {
  if (value === undefined || value === null) return value;
  return JSON.parse(JSON.stringify(value)) as T;
};

const cloneStateForPreview = (state: GameState): GameState => ({
  ...state,
  stats: { ...state.stats },
  factions: clonePlain(state.factions),
  classes: clonePlain(state.classes),
  partyRelations: { ...state.partyRelations },
  partySupport: { ...state.partySupport },
  relations: { ...state.relations },
  domesticPolicy: { ...state.domesticPolicy },
  armedForces: clonePlain(state.armedForces),
  government: { ...state.government },
  ministers: { ...state.ministers },
  regionalStatuses: { ...state.regionalStatuses },
  journal: clonePlain(state.journal),
  eventHistory: clonePlain(state.eventHistory)
});

const getNumeric = (value: unknown): number | null => (
  typeof value === 'number' && Number.isFinite(value) ? value : null
);

const addNumericDelta = (
  lines: EffectPreviewLine[],
  labels: FieldConfig,
  before: unknown,
  after: unknown
) => {
  const beforeNumber = getNumeric(before);
  const afterNumber = getNumeric(after);
  if (beforeNumber === null || afterNumber === null) return;

  const delta = afterNumber - beforeNumber;
  if (Math.abs(delta) < 0.005) return;

  lines.push(effectLine(labels.label, labels.labelZh, delta, {
    reverseTone: labels.reverseTone,
    suffix: labels.suffix,
    suffixZh: labels.suffixZh
  }));
};

const addBooleanChange = (
  lines: EffectPreviewLine[],
  labels: Labels,
  before: unknown,
  after: unknown
) => {
  if (typeof before !== 'boolean' || typeof after !== 'boolean' || before === after) return;

  const enabled = after;
  lines.push(textPreview(
    `${labels.label}: ${enabled ? 'enabled' : 'disabled'}`,
    `${labels.labelZh}：${enabled ? '启用' : '关闭'}`,
    enabled ? 'positive' : 'negative'
  ));
};

const addTopLevelDiffs = (
  lines: EffectPreviewLine[],
  before: GameState,
  afterPartial: Partial<GameState>
) => {
  const beforeRecord = before as unknown as Record<string, unknown>;
  const afterRecord = afterPartial as Record<string, unknown>;

  Object.keys(TOP_LEVEL_FIELDS).forEach((key) => {
    if (key === 'coupProgress' && hasCoupEnded(before)) return;
    if (!(key in afterRecord)) return;
    addNumericDelta(lines, TOP_LEVEL_FIELDS[key], beforeRecord[key], afterRecord[key]);
  });

  Object.keys(BOOLEAN_FIELDS).forEach((key) => {
    if (!(key in afterRecord)) return;
    addBooleanChange(lines, BOOLEAN_FIELDS[key], beforeRecord[key], afterRecord[key]);
  });
};

const addStatsDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['stats'],
  after?: Partial<GameState['stats']>
) => {
  if (!after) return;
  (Object.keys(STAT_LABELS) as (keyof GameState['stats'])[]).forEach((key) => {
    if (!(key in after)) return;
    const labels = STAT_LABELS[key];
    addNumericDelta(lines, labels, before[key], after[key]);
  });
};

const addDomesticPolicyDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['domesticPolicy'],
  after?: Partial<GameState['domesticPolicy']>
) => {
  if (!after) return;
  (Object.keys(DOMESTIC_POLICY_LABELS) as (keyof GameState['domesticPolicy'])[]).forEach((key) => {
    if (!(key in after)) return;
    const labels = DOMESTIC_POLICY_LABELS[key];
    if (isWomensRightsLaw(key)) {
      const enacted = after[key] === 1;
      if (enacted !== (before[key] === 1)) lines.push(textPreview(
        `${labels.label} ${enacted ? 'granted' : 'repealed'}`,
        `${enacted ? '承认' : '废止'}${labels.labelZh}`,
        enacted ? 'positive' : 'negative',
      ));
    } else if (typeof before[key] === 'boolean' || typeof after[key] === 'boolean') {
      addBooleanChange(lines, labels, before[key], after[key]);
    } else {
      addNumericDelta(lines, labels, before[key], after[key]);
    }
  });
};

const addFactionInfluenceAdjustmentLines = (
  lines: EffectPreviewLine[],
  adjustments: FactionInfluenceAdjustment[]
) => {
  const orderedAdjustments: FactionInfluenceAdjustment[] = [];
  const adjustmentByFaction = new Map<Faction, FactionInfluenceAdjustment>();

  adjustments.forEach((adjustment) => {
    const existing = adjustmentByFaction.get(adjustment.faction);
    if (existing) {
      existing.delta += adjustment.delta;
      return;
    }

    const entry = { ...adjustment };
    adjustmentByFaction.set(adjustment.faction, entry);
    orderedAdjustments.push(entry);
  });

  orderedAdjustments.forEach(({ faction, delta }) => {
    if (Math.abs(delta) < 0.005) return;

    const labels = FACTION_LABELS[faction];
    lines.push(effectLine(`${labels.label} influence`, `${labels.labelZh}影响力`, delta));
  });
};

const addFactionsDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['factions'],
  after?: Partial<GameState['factions']>,
  influenceAdjustments: FactionInfluenceAdjustment[] = []
) => {
  if (!after) return;
  const hasInfluenceTrace = influenceAdjustments.length > 0;

  if (hasInfluenceTrace) {
    addFactionInfluenceAdjustmentLines(lines, influenceAdjustments);
  }

  (Object.keys(before) as Faction[]).forEach((faction) => {
    const nextFaction = after[faction];
    if (!nextFaction) return;
    const labels = FACTION_LABELS[faction];
    if (!hasInfluenceTrace) {
      addNumericDelta(
      lines,
      { label: `${labels.label} influence`, labelZh: `${labels.labelZh}影响力` },
      before[faction].influence,
      nextFaction.influence
    );
    }
    addNumericDelta(
      lines,
      { label: `${labels.label} dissent`, labelZh: `${labels.labelZh}不满`, reverseTone: true },
      before[faction].dissent,
      nextFaction.dissent
    );
  });
};

const addPartyRelationDiffs = (
  lines: EffectPreviewLine[],
  state: GameState,
  before: GameState['partyRelations'],
  after?: Partial<GameState['partyRelations']>
) => {
  if (!after) return;
  (Object.keys(before) as Exclude<Party, 'PRRevS'>[]).forEach((party) => {
    if (!(party in after)) return;
    const partyLabel = getPartyName(state, party, false, true);
    const partyLabelZh = getPartyName(state, party, true, true);
    addNumericDelta(lines, { label: `Relations with ${partyLabel}`, labelZh: `与${partyLabelZh}关系` }, before[party], after[party]);
  });
};

const addPartySupportDiffs = (
  lines: EffectPreviewLine[],
  state: GameState,
  before: GameState['partySupport'],
  after?: Partial<GameState['partySupport']>
) => {
  if (!after) return;
  (Object.keys(before) as Party[]).forEach((party) => {
    if (!(party in after)) return;
    const partyLabel = getPartyName(state, party, false, true);
    const partyLabelZh = getPartyName(state, party, true, true);
    addNumericDelta(lines, { label: `${partyLabel} support`, labelZh: `${partyLabelZh}支持率` }, before[party], after[party]);
  });
};

const addClassSupportAdjustmentLines = (
  lines: EffectPreviewLine[],
  adjustments: ClassSupportAdjustment[]
) => {
  const orderedAdjustments: ClassSupportAdjustment[] = [];
  const adjustmentByKey = new Map<string, ClassSupportAdjustment>();

  adjustments.forEach((adjustment) => {
    const key = `${adjustment.socialClass}:${adjustment.force}`;
    const existing = adjustmentByKey.get(key);
    if (existing) {
      existing.delta += adjustment.delta;
      return;
    }

    const entry = { ...adjustment };
    adjustmentByKey.set(key, entry);
    orderedAdjustments.push(entry);
  });

  orderedAdjustments.forEach(({ socialClass, force, delta }) => {
    if (Math.abs(delta) < 0.005) return;

    const classLabels = CLASS_LABELS[socialClass];
    const partyLabels = PARTY_LABELS[force as 'CNT_FAI' | Party];
    const pEn = partyLabels ? partyLabels.label : humanizeKey(force);
    const pZh = partyLabels ? partyLabels.labelZh : humanizeKey(force);
    lines.push(effectLine(
      `${classLabels.label} support for ${pEn}`,
      `${classLabels.labelZh}对${pZh}支持率`,
      delta
    ));
  });
};

const addRelationsDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['relations'],
  after?: Partial<GameState['relations']>
) => {
  if (!after) return;
  (Object.keys(RELATION_LABELS) as (keyof GameState['relations'])[]).forEach((key) => {
    if (!(key in after)) return;
    addNumericDelta(lines, RELATION_LABELS[key], before[key], after[key]);
  });
};

const addClassSupportDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['classes'],
  after?: Partial<GameState['classes']>
) => {
  if (!after) return;
  (Object.keys(before) as SocialClass[]).forEach((socialClass) => {
    const nextClass = after[socialClass];
    if (!nextClass?.support) return;

    const beforeSupport = before[socialClass].support as Record<string, number>;
    const afterSupport = nextClass.support as Record<string, number>;
    Object.keys(afterSupport).forEach((force) => {
      if (!CLASS_FORCES_TO_REPORT.has(force)) return;
      const beforeValue = beforeSupport[force];
      const afterValue = afterSupport[force];
      if (typeof beforeValue !== 'number' || typeof afterValue !== 'number') return;

      const delta = afterValue - beforeValue;
      if (Math.abs(delta) < 0.5) return;

      const classLabels = CLASS_LABELS[socialClass];
      const partyLabels = PARTY_LABELS[force as 'CNT_FAI' | Party];
      const pEn = partyLabels ? partyLabels.label : force;
      const pZh = partyLabels ? partyLabels.labelZh : force;
      lines.push(effectLine(
        `${classLabels.label} support for ${pEn}`,
        `${classLabels.labelZh}对${pZh}支持率`,
        delta
      ));
    });
  });
};

const addUnionShareDiffs = (
  lines: EffectPreviewLine[],
  before?: GameState['unionShare'],
  after?: Partial<GameState['unionShare']>
) => {
  if (!after) return;
  (Object.keys(after) as UnionShareKey[]).forEach((key) => {
    const labels = UNION_SHARE_LABELS[key];
    const afterValue = after[key];
    if (!labels || typeof afterValue !== 'number') return;
    addNumericDelta(
      lines,
      { label: `${labels.en} share`, labelZh: `${labels.zh}占比` },
      before?.[key] ?? 0,
      afterValue
    );
  });
};

/**
 * 工人控制程度是所有权饼的派生汇总。预览仍显示这一行，
 * 但数值由前后两张饼计算，不再作为 `stats.workerControl` 补丁写入。
 */
const addWorkerControlSummary = (
  lines: EffectPreviewLine[],
  state: GameState,
  after?: Partial<GameState['controlShares']>,
) => {
  if (!after) return;
  const before = getWorkerControlEquivalent(state);
  const afterValue = getWorkerControlEquivalent({
    ...state,
    controlShares: { ...state.controlShares, ...after },
  });
  addNumericDelta(lines, WORKER_CONTROL_LABEL, before, afterValue);
};

/**
 * 所有权饼的差值预览（docs/工人控制度改造方案.md §2.3）。
 *
 * 补丁里的形式是 `controlShares: { land: {...}, industry: {...} }`，两组各六项。
 * 只有真正变化的项才会产生预览行，因此"没收 4 点大庄园"只显示一行。
 */
const addOwnershipDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['controlShares'],
  after?: Partial<GameState['controlShares']>
) => {
  if (!after) return;
  (['land', 'industry'] as const).forEach((sector) => {
    const nextPie = after[sector];
    if (!nextPie) return;
    const currentPie = before?.[sector] as Record<string, number> | undefined;
    Object.keys(nextPie).forEach((key) => {
      const labels = OWNERSHIP_FIELD_LABELS[`${sector}.${key}`];
      const afterValue = (nextPie as Record<string, number>)[key];
      if (!labels || typeof afterValue !== 'number') return;
      addNumericDelta(
        lines,
        { ...labels, suffix: '%', suffixZh: '%' },
        currentPie?.[key] ?? 0,
        afterValue,
      );
    });
  });
};

const addArmedForcesDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['armedForces'],
  after?: Partial<GameState['armedForces']>
) => {
  if (!after) return;

  if (after.guardiaNacional) {
    addNumericDelta(lines, { label: 'Guardia Civil manpower', labelZh: '国民警卫队人力' }, before.guardiaNacional.manpower, after.guardiaNacional.manpower);
  }

  if (after.guardiaAsalto) {
    addNumericDelta(lines, { label: 'Guardia de Asalto manpower', labelZh: '突击卫队人力' }, before.guardiaAsalto.manpower, after.guardiaAsalto.manpower);
  }

  if (after.guardiaRepublicana) {
    addNumericDelta(lines, { label: 'Guardia Republicana manpower', labelZh: '共和国警卫队人力' }, before.guardiaRepublicana.manpower, after.guardiaRepublicana.manpower);
  }

  if (after.patrullasObreras) {
    addNumericDelta(lines, { label: 'Workers\' patrol manpower', labelZh: '工人巡逻队人力' }, before.patrullasObreras.manpower, after.patrullasObreras.manpower);
  }

  if (after.entityPools) {
    Object.entries(after.entityPools).forEach(([entityId, nextPool]) => {
      if (!nextPool) return;
      const previousPool = before.entityPools[entityId as keyof typeof before.entityPools];
      if (!previousPool) return;
      addNumericDelta(lines, humanizeKey(`${entityId} manpower`), previousPool.manpower, nextPool.manpower);
      addNumericDelta(lines, humanizeKey(`${entityId} artillery`), previousPool.artillery, nextPool.artillery);
      addNumericDelta(lines, humanizeKey(`${entityId} tanks`), previousPool.tanks, nextPool.tanks);
    });
  }
};

/** 军事化率按派系共享，所以预览要逐组显示而不是逐单位。 */
const addMilitarizationDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['militarization'],
  after?: Partial<GameState['militarization']>
) => {
  if (!after) return;
  Object.entries(after).forEach(([group, nextValue]) => {
    if (nextValue === undefined) return;
    const info = MILITARIZATION_GROUP_INFO[group as ArmyIdentity];
    const fallback = humanizeKey(group);
    const label = info ? info.en : fallback.label;
    const labelZh = info ? info.zh : fallback.labelZh;
    addNumericDelta(
      lines,
      { label: `${label} militarization`, labelZh: `${labelZh}军事化率` },
      before?.[group as keyof GameState['militarization']] ?? 0,
      nextValue,
    );
  });
};

/**
 * 路线抉择只有一个可见变化：选中的是哪条路。完成条件把进度条做成了派生值
 * （见两条日志的 `getProgress`），所以这里不再有进度字段可显示。
 */
const addMilitarizationPathDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['militarizationPaths'],
  after?: Partial<GameState['militarizationPaths']>
) => {
  if (!after) return;
  if (after.chosen && after.chosen !== before?.chosen) {
    const chosenLabel: Record<string, Labels> = {
      popular_army: { label: 'Building the People\'s Army', labelZh: '组建人民军' },
      militia_autonomy: { label: 'Arming the militia columns', labelZh: '武装民兵纵队' },
    };
    const labels = chosenLabel[after.chosen];
    if (labels) lines.push(textPreview(labels.label, labels.labelZh));
  }
};

const addGovernmentDiffs = (
  lines: EffectPreviewLine[],
  before: GameState['government'],
  after?: Partial<GameState['government']>
) => {
  if (!after) return;
  if (after.president && after.president !== before.president) {
    lines.push(textPreview(`President: ${after.president}`, `总统：${after.presidentZh || after.president}`));
  }
  if (after.primeMinister && after.primeMinister !== before.primeMinister) {
    lines.push(textPreview(`Prime minister: ${after.primeMinister}`, `总理：${after.primeMinisterZh || after.primeMinister}`));
  }
};

const getEventTitleText = (event: GameEvent, state: GameState): { en: string; zh: string } => {
  const title = typeof event.title === 'function' ? event.title(state) : event.title;
  const titleZhRaw = event.titleZh ?? event.title;
  const titleZh = typeof titleZhRaw === 'function' ? titleZhRaw(state) : titleZhRaw;
  return { en: title, zh: titleZh };
};

const addCurrentEventLine = (
  lines: EffectPreviewLine[],
  state: GameState,
  partial: Partial<GameState>
) => {
  if (partial.currentEvent) {
    const title = getEventTitleText(partial.currentEvent, state);
    lines.push(eventPreview(title.en, title.zh));
    return;
  }

  if (state.currentEvent) {
    lines.push(endEventPreview());
  }
};

const hasVisibleStateLines = (lines: EffectPreviewLine[]) => (
  lines.some((line) => line.value !== undefined || (line.text && !line.text.startsWith('Open event')))
);

const buildFallbackPreview = (
  state: GameState,
  option: GameEvent['options'][number]
): EffectPreviewLine[] => {
  const previewState = cloneStateForPreview(state);
  const classSupportTrace = collectClassSupportAdjustments(() => (
    collectFactionInfluenceAdjustments(() => option.effect(previewState))
  ));
  const partial = classSupportTrace.result.result;
  const classSupportAdjustments = classSupportTrace.adjustments;
  const factionInfluenceAdjustments = classSupportTrace.result.adjustments;
  const lines: EffectPreviewLine[] = [];

  addTopLevelDiffs(lines, state, partial);
  addStatsDiffs(lines, state.stats, partial.stats);
  addUnionShareDiffs(lines, state.unionShare, partial.unionShare);
  addWorkerControlSummary(lines, state, partial.controlShares);
  addOwnershipDiffs(lines, state.controlShares, partial.controlShares);
  addDomesticPolicyDiffs(lines, state.domesticPolicy, partial.domesticPolicy);
  addFactionsDiffs(lines, state.factions, partial.factions, factionInfluenceAdjustments);
  if (classSupportAdjustments.length > 0) {
    addClassSupportAdjustmentLines(lines, classSupportAdjustments);
  } else {
    addClassSupportDiffs(lines, state.classes, partial.classes);
  }
  addPartyRelationDiffs(lines, state, state.partyRelations, partial.partyRelations);
  addPartySupportDiffs(lines, state, state.partySupport, partial.partySupport);
  addRelationsDiffs(lines, state.relations, partial.relations);
  addArmedForcesDiffs(lines, state.armedForces, partial.armedForces);
  addMilitarizationDiffs(lines, state.militarization, partial.militarization);
  addMilitarizationPathDiffs(lines, state.militarizationPaths, partial.militarizationPaths);
  addGovernmentDiffs(lines, state.government, partial.government);

  addCurrentEventLine(lines, state, partial);

  if (lines.length === 1 && !hasVisibleStateLines(lines) && isRecord(partial) && Object.keys(partial).length === 0) {
    return [endEventPreview()];
  }

  return lines;
};

/**
 * Builds a deterministic preview from the same effect callback that resolves
 * an option. Card definitions can use this for an explicit effectPreview
 * without duplicating gameplay arithmetic in a second callback.
 */
export const effectPreviewFromEffect = (
  state: GameState,
  effect: GameEvent['options'][number]['effect']
): EffectPreviewLine[] => {
  return buildFallbackPreview(state, { text: '', effect });
};

export const getOptionEffectPreview = (
  state: GameState,
  option: GameEvent['options'][number]
): EffectPreviewLine[] => {
  if (option.effectPreview) {
    return option.effectPreview(state).filter((line) => {
      if (line.value === undefined) return Boolean(line.text || line.textZh || line.label || line.labelZh);
      return Math.abs(line.value) >= 0.005;
    });
  }

  try {
    return buildFallbackPreview(state, option);
  } catch {
    return [
      textPreview('Effect preview unavailable', '效果预览不可用')
    ];
  }
};
