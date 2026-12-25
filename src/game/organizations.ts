import type {
  GameState,
  OrganizationId,
  OrganizationOwner,
  OrganizationState,
  OrganizationStateMap,
  OrganizationType,
  ArmedEntityPool,
  OrganizationUiVisibility,
} from './types';
import type { ArmedEntityId } from '../map/types_map';
import { adjustClassSupport } from './utils/classSupport';

export interface OrganizationDefinition {
  id: OrganizationId;
  abbreviation: string;
  name: string;
  nameZh: string;
  type: OrganizationType;
  owner: OrganizationOwner;
  icon?: string;
  defaultEstablished?: Partial<Record<GameState['scenario'], boolean>>;
  defaultEstablishedAt?: Partial<Record<GameState['scenario'], { year: number; month: number }>>;
  uiVisibility: OrganizationUiVisibility;
  armedEntityId?: ArmedEntityId;
  militiaDisplayName?: string;
  militiaDisplayNameZh?: string;
  monthlyEffect?: (state: GameState) => Partial<GameState>;
  monthlyEffectText: string;
  monthlyEffectTextZh: string;
  capabilityText?: string;
  capabilityTextZh?: string;
}

export type OrganizationStateReader = {
  organizations: OrganizationStateMap;
};

type YouthMilitiaMonthlyTarget = {
  targets: Array<{
    militiaOrganization: OrganizationId;
    entityId: ArmedEntityId;
  }>;
  amount: number;
};

/**
 * Youth organizations feed their party militia every month. The CNT is
 * deliberately absent: its youth organization (FIJL) and the confederal
 * militia do not use this monthly recruitment channel.
 *
 * Amounts differ because the organisations had different sizes: the unified
 * JSU and the Carlist Pelayos were the largest youth networks, while the
 * smaller party youth wings supplied a more modest cadre.
 *
 * The PCE youth feeds whichever PCE militia currently exists: the MAOC before
 * the Fifth Regiment absorbs it, and the Fifth Regiment afterwards.
 */
const YOUTH_MILITIA_MONTHLY: Partial<Record<OrganizationId, YouthMilitiaMonthlyTarget>> = {
  JJSS: {
    targets: [{ militiaOrganization: 'PSOE_MILITIA', entityId: 'ugt_socialist_militias' }],
    amount: 500,
  },
  UJCE: {
    targets: [
      { militiaOrganization: 'MAOC', entityId: 'maoc' },
      { militiaOrganization: 'FIFTH_REGIMENT', entityId: 'fifth_regiment' },
    ],
    amount: 500,
  },
  JSU: {
    targets: [
      { militiaOrganization: 'MAOC', entityId: 'maoc' },
      { militiaOrganization: 'FIFTH_REGIMENT', entityId: 'fifth_regiment' },
    ],
    amount: 600,
  },
  JCI: {
    targets: [{ militiaOrganization: 'POUM_MILITIA', entityId: 'poum_militias' }],
    amount: 500,
  },
  SEU: {
    targets: [{ militiaOrganization: 'FALANGE_MILITIA', entityId: 'falange_first_line' }],
    amount: 500,
  },
  EGI: {
    targets: [{ militiaOrganization: 'EUZKO_GUDAROSTEA', entityId: 'euzko_gudarostea' }],
    amount: 500,
  },
  PELAYOS: {
    targets: [{ militiaOrganization: 'REQUETE_MILITIA', entityId: 'requetes' }],
    amount: 600,
  },
};

const isRawOrganizationActive = (state: GameState, id: OrganizationId): boolean => {
  const organization = state.organizations?.[id];
  return organization?.established === true
    && (organization.status === undefined || organization.status === 'active');
};

const youthMilitiaMonthlyEffect = (organizationId: OrganizationId) => (state: GameState): Partial<GameState> => {
  const target = YOUTH_MILITIA_MONTHLY[organizationId];
  if (!target) return {};
  if (!isRawOrganizationActive(state, organizationId)) return {};

  const activeTarget = target.targets.find(({ militiaOrganization }) => (
    isRawOrganizationActive(state, militiaOrganization)
  ));
  if (!activeTarget) return {};

  const pool = state.armedForces.entityPools[activeTarget.entityId];
  if (!pool || pool.status === 'integrated' || pool.status === 'defeated') return {};

  return {
    armedForces: {
      ...state.armedForces,
      entityPools: {
        ...state.armedForces.entityPools,
        [activeTarget.entityId]: {
          ...pool,
          status: 'active' as const,
          manpower: Math.max(0, pool.manpower + target.amount),
        },
      },
    },
  };
};

const clampPercent = (value: number) => Math.max(0, Math.min(100, value));

/**
 * Single source of truth for organizations. The political overview displays
 * the entire registry; uiVisibility controls compact lists such as the CNT sidebar.
 */
export const ORGANIZATION_DEFINITIONS: OrganizationDefinition[] = [
  {
    id: 'CNT',
    abbreviation: 'CNT',
    name: 'Confederación Nacional del Trabajo',
    nameZh: '全国劳工联合会',
    type: 'union',
    owner: 'CNT_FAI',
    icon: '/img/Organization/CNT_Emblem.png',
    defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1910, month: 10 }, '1933': { year: 1910, month: 10 }, '1936': { year: 1910, month: 10 } },
    uiVisibility: 'visible',
    monthlyEffectText: 'No monthly effect.',
    monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FAI',
    abbreviation: 'FAI',
    name: 'Federación Anarquista Ibérica',
    nameZh: '伊比利亚无政府主义联合会',
    type: 'political',
    owner: 'CNT_FAI',
    icon: '/img/Organization/FAI_Emblem.png',
    defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1927, month: 7 }, '1933': { year: 1927, month: 7 }, '1936': { year: 1927, month: 7 } },
    uiVisibility: 'visible',
    monthlyEffectText: '+1 Revolutionary Fervor each month.',
    monthlyEffectTextZh: '每月革命热情 +1。',
    monthlyEffect: (state) => ({
      stats: {
        ...state.stats,
        revolutionaryFervor: clampPercent((state.stats?.revolutionaryFervor ?? 0) + 1),
      },
    }),
  },
  {
    id: 'FIJL',
    abbreviation: 'FIJL',
    name: 'Federación Ibérica de Juventudes Libertarias',
    nameZh: '伊青联',
    type: 'youth',
    owner: 'CNT_FAI',
    icon: '/img/Organization/FIJL_Emblempng.png',
    defaultEstablished: { '1933': true, '1936': true },
    defaultEstablishedAt: { '1933': { year: 1932, month: 1 }, '1936': { year: 1932, month: 1 } },
    uiVisibility: 'visible',
    monthlyEffectText: 'No monthly effect.',
    monthlyEffectTextZh: '暂无月度效果。',
    capabilityText: 'Enables the FIJL action card.',
    capabilityTextZh: '可使用伊青联行动卡牌。',
  },
  {
    id: 'ML',
    abbreviation: 'ML',
    name: 'Mujeres Libres',
    nameZh: '自由女性',
    type: 'women',
    owner: 'CNT_FAI',
    icon: '/img/Organization/ML_Emblem.png',
    defaultEstablished: { '1936': true },
    defaultEstablishedAt: { '1936': { year: 1936, month: 5 } },
    uiVisibility: 'visible',
    monthlyEffectText: 'No monthly effect.',
    monthlyEffectTextZh: '暂无月度效果。',
    capabilityText: 'Enables the Mujeres Libres action card.',
    capabilityTextZh: '可使用 Mujeres Libres 行动卡牌。',
  },
  {
    id: 'FNA',
    abbreviation: 'FNA',
    name: 'Federación Nacional de Agricultores',
    nameZh: '全国农民联合会',
    type: 'agricultural',
    owner: 'CNT_FAI',
    icon: '/img/Organization/FNA_Emblem.png',
    uiVisibility: 'visible',
    monthlyEffectText: 'No monthly effect.',
    monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'DC',
    abbreviation: 'DC',
    name: 'Comités de Defensa',
    nameZh: '防御委员会',
    type: 'militia',
    owner: 'CNT_FAI',
    icon: '/img/Organization/DC_Emblem.png',
    defaultEstablished: { '1936': true },
    defaultEstablishedAt: { '1936': { year: 1934, month: 11 } },
    uiVisibility: 'visible',
    armedEntityId: 'cnt_defense_committees',
    militiaDisplayName: 'Milicias Confederales',
    militiaDisplayNameZh: '联合民兵',
    monthlyEffectText: 'No recurring numeric effect.',
    monthlyEffectTextZh: '无持续数值效果。',
    capabilityText: 'Serves as the CNT militia organization and enables the military deck.',
    capabilityTextZh: '作为 CNT 民兵组织，并启用武装事务牌库。',
  },
  {
    id: 'PSOE', abbreviation: 'PSOE', name: 'Partido Socialista Obrero Español', nameZh: '西班牙社会主义工人党',
    icon: '/img/Organization/PSOE_Emblem.png',
    type: 'political', owner: 'PSOE', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1879, month: 5 }, '1933': { year: 1879, month: 5 }, '1936': { year: 1879, month: 5 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'UGT', abbreviation: 'UGT', name: 'Unión General de Trabajadores', nameZh: '劳动者总工会',
    icon: '/img/Organization/UGT_Emblem.png',
    type: 'union', owner: 'PSOE', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1888, month: 8 }, '1933': { year: 1888, month: 8 }, '1936': { year: 1888, month: 8 } }, uiVisibility: 'internal',
    armedEntityId: 'ugt_socialist_militias', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  // 参与工会占比向量（unionShare）的其他工会。它们是"对手工会"，
  // 与 CNT 争夺同一批劳动者或乡村社会主导权，因此注册在这里以便
  // 复用 owner / 成立状态 / 标签等元数据；全部 internal，不进入 CNT-FAI 组织网格。
  {
    // Renamed from the bare `UR`, which now belongs to the Unión Republicana
    // party. The unionShare key stays `UR`; see unions.ts for the mapping.
    id: 'UNIO_RABASSAIRES', abbreviation: 'UR', name: 'Unió de Rabassaires', nameZh: '拉巴塞尔联盟',
    icon: '/img/Organization/UNIO_RABASSAIRES_Emblem.png',
    type: 'union', owner: 'ERC', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1922, month: 6 }, '1933': { year: 1922, month: 6 }, '1936': { year: 1922, month: 6 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'ELA', abbreviation: 'ELA', name: 'Eusko Langileen Alkartasuna', nameZh: '巴斯克工人团结工会',
    icon: '/img/Organization/ELA_Emblem.png',
    type: 'union', owner: 'PNV', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1911, month: 7 }, '1933': { year: 1911, month: 7 }, '1936': { year: 1911, month: 7 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'CNCA', abbreviation: 'CNCA', name: 'Confederación Nacional Católica Agraria', nameZh: '天主教农业联合会',
    type: 'union', owner: 'AP', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1916, month: 5 }, '1933': { year: 1916, month: 5 }, '1936': { year: 1916, month: 5 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    // 长枪党的国家工团主义工会，1934-06 成立：1931 / 1933 剧本开局尚未存在。
    id: 'CONS', abbreviation: 'CONS', name: 'Central Obrera Nacional-Sindicalista', nameZh: '国家工团工会组织',
    icon: '/img/Organization/CONS_Emblem.png',
    type: 'union', owner: 'FE', defaultEstablished: { '1936': true },
    defaultEstablishedAt: { '1936': { year: 1934, month: 6 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'PSOE_MILITIA', abbreviation: 'PSOE-M', name: 'Socialist Militia', nameZh: '社会主义民兵', type: 'militia', owner: 'PSOE',
    uiVisibility: 'internal', armedEntityId: 'ugt_socialist_militias', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  // --- Republican parties that already existed in April 1931 -----------------
  // These are the political organizations of parties the player deals with from
  // the first turn; none of them owns an armed entity.
  {
    id: 'ERC', abbreviation: 'ERC', name: 'Esquerra Republicana de Catalunya', nameZh: '加泰罗尼亚共和左翼',
    icon: '/img/Organization/ERC_Emblem.png',
    type: 'political', owner: 'ERC', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1931, month: 3 }, '1933': { year: 1931, month: 3 }, '1936': { year: 1931, month: 3 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'LC', abbreviation: 'LC', name: 'Lliga Regionalista / Lliga Catalana', nameZh: '地区联盟 / 加泰罗尼亚联盟',
    icon: '/img/Party/LC.svg',
    type: 'political', owner: 'LC', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    uiVisibility: 'internal', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'PRR', abbreviation: 'PRR', name: 'Partido Republicano Radical', nameZh: '激进共和党',
    icon: '/img/Organization/PRR_Emblem.png',
    type: 'political', owner: 'PRR', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1908, month: 1 }, '1933': { year: 1908, month: 1 }, '1936': { year: 1908, month: 1 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'DLR', abbreviation: 'DLR', name: 'Partido Republicano Liberal Demócrata', nameZh: '共和自由民主党',
    icon: '/img/Organization/DLR_Emblem.png',
    type: 'political', owner: 'DLR', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1913, month: 1 }, '1933': { year: 1913, month: 1 }, '1936': { year: 1913, month: 1 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    // Acción Republicana from 1925, renamed Izquierda Republicana in April 1934 —
    // the rename is what the `ir_formed` flag marks. One organization, one party.
    id: 'IR', abbreviation: 'AR/IR', name: 'Acción Republicana / Izquierda Republicana', nameZh: '共和行动 / 共和左翼',
    icon: '/img/Organization/IR_Emblem.png',
    type: 'political', owner: 'IR', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1925, month: 5 }, '1933': { year: 1925, month: 5 }, '1936': { year: 1925, month: 5 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    // Radical Socialist Republican Party from 1929, renamed Unión Republicana in
    // September 1934 — the rename is what the `ur_formed` flag marks.
    id: 'UR', abbreviation: 'PRRS/UR', name: 'Partido Radical Socialista / Unión Republicana', nameZh: '激进社会共和党 / 共和联盟',
    icon: '/img/Organization/UR_Emblem.png',
    type: 'political', owner: 'UR', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1929, month: 1 }, '1933': { year: 1929, month: 1 }, '1936': { year: 1929, month: 1 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    // Acción Nacional is founded on 29 April 1931, days after the 1931 start, so an
    // event forms it there and later scenarios hydrate it as established. Acción
    // Popular (1932) and CEDA (March 1933) are later names of this single party.
    id: 'AP', abbreviation: 'AP/CEDA', name: 'Acción Popular / CEDA', nameZh: '人民行动党 / CEDA',
    icon: '/img/Organization/AP_Emblem.png',
    type: 'political', owner: 'AP', defaultEstablished: { '1933': true, '1936': true },
    defaultEstablishedAt: { '1933': { year: 1931, month: 4 }, '1936': { year: 1931, month: 4 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'PS', abbreviation: 'PS', name: 'Partido Sindicalista', nameZh: '工团主义党',
    icon: '/img/Organization/PS_Emblem.png',
    type: 'political', owner: 'PS', uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  // --- Youth and agrarian organizations that already existed in April 1931 ----
  {
    id: 'JJSS', abbreviation: 'JJSS', name: 'Juventudes Socialistas de España', nameZh: '西班牙社会主义青年',
    icon: '/img/Organization/JJSS_Emblem.png',
    type: 'youth', owner: 'PSOE', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1906, month: 1 }, '1933': { year: 1906, month: 1 }, '1936': { year: 1906, month: 1 } }, uiVisibility: 'internal',
    monthlyEffect: youthMilitiaMonthlyEffect('JJSS'),
    monthlyEffectText: '+500 UGT/PSOE militia manpower each month while the socialist militia is active.',
    monthlyEffectTextZh: '每月 +500 UGT/PSOE 民兵池人力（须该民兵组织已激活）。',
  },
  {
    id: 'UJCE', abbreviation: 'UJCE', name: 'Unión de Juventudes Comunistas de España', nameZh: '西班牙共产主义青年联盟',
    icon: '/img/Organization/UJCE_Emblem.png',
    type: 'youth', owner: 'PCE', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1921, month: 11 }, '1933': { year: 1921, month: 11 }, '1936': { year: 1921, month: 11 } }, uiVisibility: 'internal',
    monthlyEffect: youthMilitiaMonthlyEffect('UJCE'),
    monthlyEffectText: '+500 MAOC militia manpower each month while the MAOC is active.',
    monthlyEffectTextZh: '每月 +500 MAOC 民兵池人力（须 MAOC 已激活）。',
  },
  {
    id: 'FNTT', abbreviation: 'FNTT', name: 'Federación Nacional de Trabajadores de la Tierra', nameZh: '全国土地劳动者联合会',
    type: 'agricultural', owner: 'PSOE', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1930, month: 1 }, '1933': { year: 1930, month: 1 }, '1936': { year: 1930, month: 1 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  // --- Youth and women's organizations founded after April 1931 ----------------
  // Each is formed by a news event; later scenarios hydrate the ones that already
  // existed by their start date.
  {
    // Founded October 1931, merged into the Falange in February 1934, so it is
    // established at the 1933 start but not at the 1936 one.
    id: 'JONS', abbreviation: 'JONS', name: 'Juntas de Ofensiva Nacional-Sindicalista', nameZh: '国家工团主义进攻委员会',
    icon: '/img/Organization/JONS_Emblem.png',
    type: 'political', owner: 'FE', defaultEstablished: { '1933': true },
    defaultEstablishedAt: { '1933': { year: 1931, month: 10 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'SEU', abbreviation: 'SEU', name: 'Sindicato Español Universitario', nameZh: '西班牙大学生联合会',
    icon: '/img/Organization/SEU_Emblem.png',
    type: 'youth', owner: 'FE', defaultEstablished: { '1933': true, '1936': true },
    defaultEstablishedAt: { '1933': { year: 1933, month: 11 }, '1936': { year: 1933, month: 11 } }, uiVisibility: 'internal',
    monthlyEffect: youthMilitiaMonthlyEffect('SEU'),
    monthlyEffectText: '+500 Falange First Line manpower each month while the Falange militia is active.',
    monthlyEffectTextZh: '每月 +500 长枪党第一线民兵池人力（须该民兵组织已激活）。',
  },
  {
    id: 'SECCION_FEMENINA', abbreviation: 'SF', name: 'Sección Femenina', nameZh: '妇女部',
    icon: '/img/Organization/SF_Emblem.png',
    type: 'women', owner: 'FE', defaultEstablished: { '1936': true },
    defaultEstablishedAt: { '1936': { year: 1934, month: 6 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    // April 1936 merger of the socialist JJSS and the communist UJCE. Both
    // predecessors become `integrated` in the same event.
    id: 'JSU', abbreviation: 'JSU', name: 'Juventudes Socialistas Unificadas', nameZh: '统一社会主义青年',
    icon: '/img/Organization/JSU_Emblem.png',
    type: 'youth', owner: 'PCE', defaultEstablished: { '1936': true },
    defaultEstablishedAt: { '1936': { year: 1936, month: 4 } }, uiVisibility: 'internal',
    monthlyEffectText: '+600 MAOC militia manpower each month while the MAOC is active, and +7/12 percentage points of PCE support among intellectuals.',
    monthlyEffectTextZh: '每月 +600 MAOC 民兵池人力（须 MAOC 已激活），并使知识分子对 PCE 的支持度 +7/12 个百分点。',
    monthlyEffect: (state) => ({
      ...youthMilitiaMonthlyEffect('JSU')(state),
      classes: adjustClassSupport(state.classes, 'Intelectuales', 'PCE', 7 / 12),
    }),
  },
  {
    // Founded in 1933 as Mujeres contra la Guerra y el Fascismo, renamed Mujeres
    // Antifascistas in 1936.
    id: 'MUJERES_ANTIFASCISTAS', abbreviation: 'MA', name: 'Mujeres Antifascistas', nameZh: '反法西斯妇女',
    icon: '/img/Organization/MA_Emblem.png',
    type: 'women', owner: 'PCE', defaultEstablished: { '1933': true, '1936': true },
    defaultEstablishedAt: { '1933': { year: 1933, month: 6 }, '1936': { year: 1933, month: 6 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    // ⚠️ Founding month needs source verification; the PNV youth organization is
    // usually dated to the early 1930s.
    id: 'EGI', abbreviation: 'EGI', name: 'Euzko Gaztedi Indarra', nameZh: '巴斯克青年',
    icon: '/img/Organization/EGI_Emblem.png',
    type: 'youth', owner: 'PNV', defaultEstablished: { '1933': true, '1936': true },
    defaultEstablishedAt: { '1933': { year: 1932, month: 1 }, '1936': { year: 1932, month: 1 } }, uiVisibility: 'internal',
    monthlyEffect: youthMilitiaMonthlyEffect('EGI'),
    monthlyEffectText: '+500 Basque Army manpower each month while the Euzko Gudarostea is active.',
    monthlyEffectTextZh: '每月 +500 巴斯克军人力（须巴斯克军已激活）。',
  },
  {
    // ⚠️ Founding year needs source verification. Dated to 1930, before the 1931
    // start, so it is hydrated rather than formed by an event.
    id: 'PELAYOS', abbreviation: 'Pelayos', name: 'Pelayos', nameZh: '佩拉约斯（卡洛斯派青年）',
    icon: '/img/Organization/Pelayos_Emblem.png',
    type: 'youth', owner: 'CT', defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1930, month: 1 }, '1933': { year: 1930, month: 1 }, '1936': { year: 1930, month: 1 } }, uiVisibility: 'internal',
    monthlyEffect: youthMilitiaMonthlyEffect('PELAYOS'),
    monthlyEffectText: '+600 Requeté manpower each month while the Requeté militia is active.',
    monthlyEffectTextZh: '每月 +600 呼啸兵（Requetés）人力（须该民兵组织已激活）。',
  },
  {
    // ⚠️ Date follows the POUM's own founding, since the JCI became its youth wing.
    id: 'JCI', abbreviation: 'JCI', name: 'Juventudes Comunistas Ibéricas', nameZh: '伊比利亚共产主义青年',
    icon: '/img/Organization/JCI_Emblem.png',
    type: 'youth', owner: 'POUM', defaultEstablished: { '1936': true },
    defaultEstablishedAt: { '1936': { year: 1935, month: 9 } }, uiVisibility: 'internal',
    monthlyEffect: youthMilitiaMonthlyEffect('JCI'),
    monthlyEffectText: '+500 POUM militia manpower each month while the POUM militia is active.',
    monthlyEffectTextZh: '每月 +500 POUM 民兵池人力（须 POUM 民兵已激活）。',
  },
  {
    id: 'PCE', abbreviation: 'PCE', name: 'Partido Comunista de España', nameZh: '西班牙共产党', type: 'political', owner: 'PCE',
    icon: '/img/Organization/PCE_Emblem.png',
    defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1921, month: 11 }, '1933': { year: 1921, month: 11 }, '1936': { year: 1921, month: 11 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'MAOC', abbreviation: 'MAOC', name: 'Milicias Antifascistas Obreras y Campesinas', nameZh: '工农反法西斯民兵', type: 'militia', owner: 'PCE',
    icon: '/img/Organization/MAOC_Emblem.png',
    defaultEstablished: { '1933': true, '1936': true }, defaultEstablishedAt: { '1933': { year: 1933, month: 1 }, '1936': { year: 1933, month: 1 } },
    uiVisibility: 'internal', armedEntityId: 'maoc', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FIFTH_REGIMENT', abbreviation: '5º', name: 'Fifth Regiment', nameZh: '第五团', type: 'militia', owner: 'PCE',
    icon: '/img/Organization/5º_Emblem.png',
    uiVisibility: 'internal', armedEntityId: 'fifth_regiment', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'POUM', abbreviation: 'POUM', name: 'Partido Obrero de Unificación Marxista', nameZh: '马克思主义统一工人党', type: 'political', owner: 'POUM',
    icon: '/img/Organization/POUM_Emblem.png',
    defaultEstablished: { '1936': true }, defaultEstablishedAt: { '1936': { year: 1935, month: 9 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'POUM_MILITIA', abbreviation: 'POUM-M', name: 'POUM Militias', nameZh: 'POUM 民兵', type: 'militia', owner: 'POUM',
    icon: '/img/Organization/POUM-M_Emblem.png',
    uiVisibility: 'internal', armedEntityId: 'poum_militias', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'CT', abbreviation: 'CT', name: 'Comunión Tradicionalista', nameZh: '传统主义共同体', type: 'political', owner: 'CT',
    icon: '/img/Organization/CT_Emblem.png',
    defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1869, month: 1 }, '1933': { year: 1869, month: 1 }, '1936': { year: 1869, month: 1 } }, uiVisibility: 'internal', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'REQUETE_MILITIA', abbreviation: 'Requetés', name: 'Requetés', nameZh: '呼啸兵', type: 'militia', owner: 'CT',
    icon: '/img/Organization/Requetés_Emblem.png',
    // The Carlist militia predates the Republic by decades, so it exists from the
    // first turn of every scenario rather than being raised in July 1936.
    defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1913, month: 1 }, '1933': { year: 1913, month: 1 }, '1936': { year: 1913, month: 1 } },
    uiVisibility: 'internal', armedEntityId: 'requetes', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'RE', abbreviation: 'RE', name: 'Renovación Española', nameZh: '西班牙革新党', type: 'political', owner: 'RE',
    icon: '/img/Organization/RE_Emblem.png',
    defaultEstablished: { '1931': true, '1933': true, '1936': true }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FET', abbreviation: 'FET', name: 'Falange Española Tradicionalista y de las JONS', nameZh: '西班牙传统主义长枪党与国家工团主义进攻委员会',
    type: 'political', owner: 'FET', uiVisibility: 'internal', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FET_NATIONAL_MILITIA', abbreviation: 'MN', name: 'Milicia Nacional', nameZh: '全国民兵',
    type: 'militia', owner: 'FET', uiVisibility: 'internal', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FET_POLITICAL_BOARD', abbreviation: 'JP', name: 'Junta Política', nameZh: '政治委员会',
    type: 'command', owner: 'FET', uiVisibility: 'internal', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FET_NATIONAL_COUNCIL', abbreviation: 'CN', name: 'Consejo Nacional', nameZh: '全国委员会',
    type: 'command', owner: 'FET', uiVisibility: 'internal', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FE', abbreviation: 'FE', name: 'Falange Española', nameZh: '西班牙长枪党', type: 'political', owner: 'FE',
    icon: '/img/Organization/FE_Emblem.png',
    defaultEstablished: { '1933': true, '1936': true }, defaultEstablishedAt: { '1933': { year: 1933, month: 10 }, '1936': { year: 1933, month: 10 } }, uiVisibility: 'internal',
    monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'FALANGE_MILITIA', abbreviation: 'FE-M', name: 'Falange First Line', nameZh: '长枪党第一线', type: 'militia', owner: 'FE',
    icon: '/img/Organization/FE-M_Emblem.png',
    uiVisibility: 'internal', armedEntityId: 'falange_first_line', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'PNV', abbreviation: 'PNV', name: 'Partido Nacionalista Vasco', nameZh: '巴斯克民族主义党', type: 'political', owner: 'PNV',
    icon: '/img/Organization/PNV_Emblem.png',
    defaultEstablished: { '1931': true, '1933': true, '1936': true },
    defaultEstablishedAt: { '1931': { year: 1895, month: 7 }, '1933': { year: 1895, month: 7 }, '1936': { year: 1895, month: 7 } }, uiVisibility: 'internal', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'EUZKO_GUDAROSTEA', abbreviation: 'EG', name: 'Euzko Gudarostea', nameZh: '巴斯克民族军', type: 'militia', owner: 'PNV',
    icon: '/img/Organization/EG_Emblem.png',
    uiVisibility: 'internal', armedEntityId: 'euzko_gudarostea', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'INTERNATIONAL_BRIGADES', abbreviation: 'IB', name: 'International Brigades', nameZh: '国际纵队', type: 'militia', owner: 'PCE',
    icon: '/img/Organization/IB_Emblem.png',
    uiVisibility: 'internal', armedEntityId: 'international_brigades', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
  },
  {
    id: 'ITALIAN_CTV', abbreviation: 'CTV', name: 'Corpo Truppe Volontarie', nameZh: '意大利志愿军团', type: 'militia', owner: 'FE',
    icon: '/img/Organization/CTV_Emblem.png',
    uiVisibility: 'internal', armedEntityId: 'italian_ctv', monthlyEffectText: 'No monthly effect.', monthlyEffectTextZh: '暂无月度效果。',
    capabilityText: 'Italian expeditionary force; remains foreign aid and is not merged into FET.',
    capabilityTextZh: '意大利远征部队；保持外援身份，不并入 FET。',
  },
  {
    id: 'PRRevS',
    abbreviation: 'PRRevS',
    name: 'Partido Republicano Revolucionario Sindicalista',
    nameZh: '革命共和工团党',
    type: 'political',
    owner: 'CNT_FAI',
    icon: '/img/Organization/PRRevS_Emblem.png',
    uiVisibility: 'visible',
    monthlyEffectText: '+1 Bureaucratization and +1 CNT voting willingness each month.',
    monthlyEffectTextZh: '每月官僚度 +1、CNT 投票意愿 +1。',
    monthlyEffect: (state) => ({
      stats: {
        ...state.stats,
        bureaucratization: clampPercent((state.stats?.bureaucratization ?? 0) + 1),
      },
      cntVotingRate: clampPercent((state.cntVotingRate ?? 0) + 1),
    }),
  },
];

export const ORGANIZATION_DEFINITION_BY_ID: Record<OrganizationId, OrganizationDefinition> =
  ORGANIZATION_DEFINITIONS.reduce((result, definition) => {
    result[definition.id] = definition;
    return result;
  }, {} as Record<OrganizationId, OrganizationDefinition>);

/** Build a complete registry state for a new scenario. */
export const getDefaultOrganizationState = (scenario: GameState['scenario']): OrganizationStateMap => {
  const result = ORGANIZATION_DEFINITIONS.reduce((acc, definition) => {
    acc[definition.id] = {
      established: definition.defaultEstablished?.[scenario] === true,
      status: definition.defaultEstablished?.[scenario] === true ? 'active' : 'unformed',
      ...(definition.defaultEstablishedAt?.[scenario]
        ? { establishedAt: definition.defaultEstablishedAt[scenario] }
        : {}),
    };
    return acc;
  }, {} as OrganizationStateMap);

  // The JSU was formed in April 1936 by merging the JJSS and the UJCE.
  // Their successors must not remain active alongside it, or every youth
  // organization would feed the PCE/PSOE militia separately.
  if (scenario === '1936' && result.JSU?.established) {
    if (result.JJSS) result.JJSS = { ...result.JJSS, status: 'integrated' };
    if (result.UJCE) result.UJCE = { ...result.UJCE, status: 'integrated' };
  }

  return result;
};

/** Read organization state from the canonical registry. */
export const isOrganizationEstablished = (state: OrganizationStateReader, id: OrganizationId): boolean => {
  return state.organizations?.[id]?.established === true
    && state.organizations?.[id]?.status !== 'dissolved';
};

export const isOrganizationActive = (state: OrganizationStateReader, id: OrganizationId): boolean => {
  const organization = state.organizations?.[id];
  return organization?.established === true
    && (organization.status === undefined || organization.status === 'active');
};

export const isOrganizationVisible = (id: OrganizationId): boolean => {
  return ORGANIZATION_DEFINITION_BY_ID[id]?.uiVisibility === 'visible';
};

export const getOrganizationDefinition = (id: OrganizationId) => ORGANIZATION_DEFINITION_BY_ID[id];

/** Resolve stage-specific emblems from the organization asset set. */
export const getOrganizationIcon = (state: Pick<GameState, 'ceda_formed' | 'ur_formed'>, id: OrganizationId): string | undefined => {
  if (id === 'AP' && state.ceda_formed) return '/img/Organization/CEDA_Emblem.png';
  if (id === 'UR' && !state.ur_formed) return '/img/Organization/PRRS_Emblem.png';
  return getOrganizationDefinition(id)?.icon;
};

export const getOrganizationsForOwner = (owner: OrganizationOwner) =>
  ORGANIZATION_DEFINITIONS.filter((definition) => definition.owner === owner && definition.uiVisibility === 'visible');

/**
 * 民兵组织的显示顺序：CNT 自己的联合民兵在最前，然后是共和国其他党派与地区军，
 * 最后是国民方（敌方）。
 *
 * 这份顺序只服务 UI，但它必须和"哪个武装实体属于哪个派系"对齐——军事化率是按
 * `ENTITY_IDENTITY` 查表的，一个组织只能挂一条横条。有三处映射值得记住：
 *
 * - **MAOC 与第五团共用 `pce`**：第五团由 MAOC 升格而来，升格时 MAOC 转为
 *   `integrated`（`isOrganizationActive` 视为不成立），所以任何时刻只会出现一个；
 * - **意大利 CTV 与长枪党第一线共用 `falange`**：两者都是长枪党系的武装；
 * - **PSOE 民兵是 `ugt` 的载体**：`PSOE_MILITIA` 与工会 `UGT` 指向同一个池
 *   `ugt_socialist_militias`，这里取民兵组织而不是工会。
 */
export const MILITIA_ORGANIZATION_DISPLAY_ORDER: readonly OrganizationId[] = [
  'DC',
  'PSOE_MILITIA',
  'MAOC',
  'FIFTH_REGIMENT',
  'POUM_MILITIA',
  'INTERNATIONAL_BRIGADES',
  'EUZKO_GUDAROSTEA',
  'REQUETE_MILITIA',
  'FALANGE_MILITIA',
  'ITALIAN_CTV',
] as const;

/**
 * Move one organization along its lifecycle without touching its assets. Used when
 * an organization is absorbed by a successor: the old entry is marked `integrated`,
 * which `isOrganizationActive` treats as no longer active.
 */
export const setOrganizationStatus = (
  state: GameState,
  id: OrganizationId,
  status: NonNullable<OrganizationState['status']>,
): Partial<GameState> => {
  const normalized = normalizeOrganizationState(state);
  const current = normalized.organizations?.[id];
  const organizations = {
    ...(normalized.organizations || {}),
    [id]: { ...(current || { established: false }), status },
  } as OrganizationStateMap;
  return { organizations };
};

/**
 * Party flags and the organization registry used to be two separate systems, so a
 * party could exist while its political organization stayed `unformed` — which in
 * turn silently blocked that party's militia from ever mobilising.
 *
 * This sync is deliberately one-way: a set flag always establishes its
 * organization, but an unset flag never dissolves one, because a scenario may
 * hydrate an organization the player never founded.
 */
const FLAG_BACKED_ORGANIZATIONS: Array<[OrganizationId, keyof GameState]> = [
  ['POUM', 'poum_founded'],
  ['FE', 'fe_founded'],
  ['PS', 'ps_founded'],
  ['AP', 'ceda_formed'],
];

/** Ensure every registered organization has a normalized state entry. */
export const normalizeOrganizationState = (state: GameState): GameState => {
  const organizations = { ...(state.organizations || {}) } as OrganizationStateMap;
  // REQUETE was a duplicate political entry for the same Carlist militia.
  // A dedicated militia record takes precedence, including dissolved status.
  if (!organizations.REQUETE_MILITIA && organizations.REQUETE) {
    organizations.REQUETE_MILITIA = { ...organizations.REQUETE };
  }
  delete organizations.REQUETE;
  // Restore the party organization omitted by earlier versions. Explicit saved
  // lifecycle states still take precedence; Carlist assets remain separate.
  if (!organizations.RE) organizations.RE = getDefaultOrganizationState(state.scenario).RE;
  ORGANIZATION_DEFINITIONS.forEach((definition) => {
    const current = organizations[definition.id];
    // Older versions remobilized some excluded parties' militias after victory.
    const disband = state.postwarSettlement?.partyPolicy && definition.type === 'militia'
      && current?.established && definition.owner !== 'CNT_FAI'
      && state.republicanPartyStatus?.[definition.owner] === 'excluded';
    organizations[definition.id] = {
      ...(current || {}),
      established: current?.established === true,
      status: disband ? 'dissolved' : current?.status || (current?.established === true ? 'active' : 'unformed'),
      ...(current?.established && !current.establishedAt && definition.defaultEstablishedAt?.[state.scenario]
        ? { establishedAt: definition.defaultEstablishedAt[state.scenario] }
        : {}),
    };
  });

  // A party flag that is set must always have its organization on the books.
  FLAG_BACKED_ORGANIZATIONS.forEach(([organizationId, flag]) => {
    if (state[flag] !== true) return;
    const current = organizations[organizationId];
    if (current?.established || current?.status === 'dissolved') return;
    organizations[organizationId] = {
      ...(current || {}),
      established: true,
      status: 'active',
      ...(current?.establishedAt
        ? {}
        : { establishedAt: { year: state.year, month: state.month } }),
    };
  });

  const entityPools = {
    ...getDefaultArmedEntityPools(),
    ...state.armedForces.entityPools,
  };
  // Repair the former RE attribution in existing saves without moving assets.
  entityPools.requetes = { ...entityPools.requetes, owner: 'CT' };

  return {
    ...state,
    organizations,
    armedForces: { ...state.armedForces, entityPools },
    fijl_timer: Number.isFinite(state.fijl_timer)
      ? Math.max(0, state.fijl_timer)
      : 0,
    mujeres_libres_timer: Number.isFinite(state.mujeres_libres_timer)
      ? Math.max(0, state.mujeres_libres_timer)
      : 0,
  };
};

/** Set one organization in the canonical registry. */
export const setOrganizationEstablished = (
  state: GameState,
  id: OrganizationId,
  established = true,
): Partial<GameState> => {
  if (established && getOrganizationDefinition(id)?.owner === 'POUM' && state.republicanPartyStatus?.POUM) return {};
  const normalized = normalizeOrganizationState(state);
  const current = normalized.organizations?.[id];
  const organizationState: OrganizationState = {
    ...(current || {}),
    established,
    status: established ? 'active' : 'unformed',
    ...(established && !current?.establishedAt
      ? { establishedAt: { year: state.year, month: state.month } }
      : {}),
  };
  const organizations = {
    ...(normalized.organizations || {}),
    [id]: organizationState,
  } as OrganizationStateMap;

  const entityId = getOrganizationDefinition(id)?.armedEntityId;
  if (!established && entityId) {
    const entityPools = {
      ...(normalized.armedForces.entityPools || getDefaultArmedEntityPools()),
      [entityId]: {
        ...(normalized.armedForces.entityPools?.[entityId] || {}),
        status: 'inactive' as const,
      },
    };
    return { organizations, armedForces: { ...normalized.armedForces, entityPools } };
  }
  return { organizations };
};

const EMPTY_POOL = (entityId: ArmedEntityId, organizationId: OrganizationId | undefined, owner: ArmedEntityPool['owner']): ArmedEntityPool => ({
  entityId,
  organizationId,
  owner,
  status: 'inactive',
  manpower: 0,
  artillery: 0,
  tanks: 0,
});

const DEFAULT_POOL_DEFINITIONS: Array<[ArmedEntityId, OrganizationId | undefined, ArmedEntityPool['owner']]> = [
  ['republican_state', undefined, 'STATE'],
  ['cnt_defense_committees', 'DC', 'CNT_FAI'],
  ['ugt_socialist_militias', 'PSOE_MILITIA', 'PSOE'],
  ['maoc', 'MAOC', 'PCE'],
  ['fifth_regiment', 'FIFTH_REGIMENT', 'PCE'],
  ['poum_militias', 'POUM_MILITIA', 'POUM'],
  ['requetes', 'REQUETE_MILITIA', 'CT'],
  ['falange_first_line', 'FALANGE_MILITIA', 'FE'],
  ['euzko_gudarostea', 'EUZKO_GUDAROSTEA', 'PNV'],
  ['international_brigades', 'INTERNATIONAL_BRIGADES', 'PCE'],
  ['italian_ctv', 'ITALIAN_CTV', 'FE'],
];

export const getDefaultArmedEntityPools = (): Record<ArmedEntityId, ArmedEntityPool> => (
  DEFAULT_POOL_DEFINITIONS.reduce((result, [entityId, organizationId, owner]) => {
    result[entityId] = EMPTY_POOL(entityId, organizationId, owner);
    return result;
  }, {} as Record<ArmedEntityId, ArmedEntityPool>)
);

/**
 * Apply the July 1936 mobilization chain. Party organizations are historical
 * prerequisites; their militia organizations and pools activate when the
 * civil war actually mobilizes.
 */
export const activateCivilWarOrganizations = (state: GameState): Partial<GameState> => {
  if (state.year < 1936 || state.civilWarStatus !== 'ongoing') return {};

  const organizations = { ...(state.organizations || {}) } as OrganizationStateMap;
  const form = (id: OrganizationId) => {
    if (organizations[id]?.status === 'dissolved' || organizations[id]?.status === 'integrated') return;
    organizations[id] = {
      ...(organizations[id] || {}),
      established: true,
      status: 'active',
      ...(organizations[id]?.establishedAt ? {} : { establishedAt: { year: state.year, month: state.month } }),
    };
  };

  if (isOrganizationActive(state, 'PSOE') && isOrganizationActive(state, 'UGT')) form('PSOE_MILITIA');
  if (isOrganizationEstablished(state, 'MAOC')) {
    form('FIFTH_REGIMENT');
    organizations.MAOC = { ...organizations.MAOC, status: 'integrated' };
  }
  if (isOrganizationActive(state, 'POUM') && state.poum_founded && !state.republicanPartyStatus?.POUM) form('POUM_MILITIA');
  if (isOrganizationActive(state, 'CT')) form('REQUETE_MILITIA');
  if (isOrganizationActive(state, 'FE')) form('FALANGE_MILITIA');

  // Regional and foreign formations are delayed even after the initial setup.
  if (state.year > 1936 || (state.year === 1936 && state.month >= 8)) {
    if (isOrganizationActive(state, 'PNV')) form('EUZKO_GUDAROSTEA');
  }
  if (state.year > 1936 || (state.year === 1936 && state.month >= 9)) {
    if (isOrganizationActive(state, 'PCE')) form('INTERNATIONAL_BRIGADES');
  }
  if (state.year > 1936 || (state.year === 1936 && state.month >= 12)) form('ITALIAN_CTV');

  const pools = { ...state.armedForces.entityPools };
  ORGANIZATION_DEFINITIONS.forEach((definition) => {
    if (!definition.armedEntityId || !isOrganizationActive({ organizations }, definition.id)) return;
    const existing = pools[definition.armedEntityId] || EMPTY_POOL(definition.armedEntityId, definition.id, definition.owner);
    if (existing.status === 'integrated' || existing.status === 'defeated') return;
    pools[definition.armedEntityId] = {
      ...existing,
      organizationId: definition.id,
      ...(definition.armedEntityId === 'requetes' ? { owner: 'CT' as const } : {}),
      status: 'active',
      activeFrom: existing.activeFrom || { year: state.year, month: state.month },
    };
  });

  const maocPool = pools.maoc;
  const fifthPool = pools.fifth_regiment;
  if (maocPool && fifthPool && fifthPool.status === 'active' && fifthPool.manpower === 0) {
    pools.fifth_regiment = { ...fifthPool, manpower: maocPool.manpower };
    pools.maoc = { ...maocPool, status: 'integrated', manpower: 0 };
  }

  return {
    organizations,
    armedForces: { ...state.armedForces, entityPools: pools },
  };
};

/**
 * Approximate historical order of magnitude for the first militia cadre of
 * each organization. These are deliberately round numbers, not precise
 * headcounts: the sources give political membership and local strength far
 * more reliably than a single national "militia roll".
 *
 * - MAOC, 1933: a modest organised cadre (the PCE's militia remained small
 *   until the spring of 1936).
 * - CNT defence committees, 1934: several thousand clandestine armed cadres.
 * - Falange First Line, 1933-34: a small founding cadre before the 1936
 *   expansion.
 * - Requetés: an old Carlist militia, present in every scenario but at
 *   different levels of legal/organisational strength.
 */
export const MAOC_FOUNDING_MANPOWER = 1_000;
export const DEFENSE_COMMITTEE_FOUNDING_MANPOWER = 5_000;
export const FALANGE_FIRST_LINE_FOUNDING_MANPOWER = 1_500;

/** Adjust any party militia pool, including pools whose militia organization is not active yet. */
export const adjustMilitiaManpower = (
  state: GameState,
  entityId: ArmedEntityId,
  delta: number,
): Partial<GameState> => {
  const existingPool = state.armedForces.entityPools[entityId]
    || getDefaultArmedEntityPools()[entityId];
  if (!existingPool || existingPool.status === 'integrated' || existingPool.status === 'defeated') return {};
  const nextValue = Math.max(0, existingPool.manpower + delta);
  return {
    armedForces: {
      ...state.armedForces,
      entityPools: {
        ...state.armedForces.entityPools,
        [entityId]: { ...existingPool, status: 'active' as const, manpower: nextValue },
      },
    },
  };
};

/** Adjust the canonical CNT defence-committee manpower pool. */
export const adjustCntMilitiaManpower = (state: GameState, delta: number): Partial<GameState> => {
  const organizationId: OrganizationId = 'DC';
  if (!isOrganizationActive(state, organizationId)) return {};
  const definition = getOrganizationDefinition(organizationId);
  const entityId = definition.armedEntityId;
  if (!entityId) return {};
  return adjustMilitiaManpower(state, entityId, delta);
};

/** Apply all recurring organization effects without mutating the input. */
export const applyMonthlyOrganizationEffects = (state: GameState): GameState => {
  let nextState = normalizeOrganizationState(state);

  ORGANIZATION_DEFINITIONS.forEach((definition) => {
    if (!isOrganizationActive(nextState, definition.id)) return;
    if (definition.monthlyEffect) {
      nextState = { ...nextState, ...definition.monthlyEffect(nextState) };
    }
  });

  return nextState;
};
