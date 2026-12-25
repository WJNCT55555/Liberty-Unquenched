import React from 'react';
import { useGameActions, useGameSelector } from '../game/GameContext';
import { Party, SocialClass, GameState } from '../game/types';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { AnimatePresence, motion } from 'motion/react';
import { PARTY_COLORS, CLASS_COLORS, CLASS_INFO } from '../game/constants';
import { getPartyName, getPartyColor } from '../game/partyNames';
import { getParliamentSeatEntries } from '../game/parliamentOrder';
import { COALITION_DEFS } from '../game/coalitions';
import { updateCoalitions } from '../game/utils';
import { getEffectiveCortes, getVacantCortesSeats, isRepublicanPartyPresent } from '../game/politicalEligibility';
import { WartimeCoalitionDetails } from './WartimeCoalitionDetails';
import { OwnershipPies } from './OwnershipPies';
import { MapFaction, ArmyFormation } from '../map/types_map';
import { getPlayerMapFaction, getMapFactionName, CIVIL_WAR_FACTIONS } from '../map/rules/factions';
import { INITIAL_PROVINCES, getProvinceName } from '../map/map_constants';
import { getPeacetimeArmyPool } from '../game/rules/warSetup';
import { SECURITY_CORPS_IDS, SECURITY_CORPS_INFO } from '../game/rules/securityForces';
import { getMilitarization, MILITARIZATION_GROUP_INFO } from '../game/rules/militarization';
import { FACTION_NAMES } from '../game/labels';
import { getOverallFactionDissent } from '../game/utils/factionEffects';
import { getOrganizationsForOwner, isOrganizationEstablished } from '../game/organizations';
import {
  UNION_SHARE_COLORS,
  UNION_SHARE_KEYS,
  UNION_SHARE_LABELS,
  getCntDominance,
  getOrganizedShare,
  getRightShare,
  getUnionShare,
} from '../game/unions';
import {
  areSidePanelStatesEqual,
  formatGeneralElectionViewModel,
  selectGeneralElectionViewModel,
  selectMilitiaOrganizationViewModels,
  selectSidePanelState,
} from '../game/selectors';
import {
  CABINET,
  CABINET_FIELDS,
  MINISTER_OFFICE_EFFECTS,
  getDepartmentName,
  getMinisterParty,
  type CabinetField,
} from '../game/rules/cabinet';

type PartyDisplayState = Pick<GameState, 'year' | 'month' | 'ceda_formed' | 'ir_formed' | 'ur_formed' | 'falange_jons' | 'organizations'>;

// Resolve public emblems through Vite's deployment base path; a root-relative
// `/img/...` URL would break when the game is hosted under `/Liberty-Unquenched/`.
const ASSET_BASE_URL = (import.meta as any).env?.BASE_URL || '/';
const resolveOrganizationIcon = (iconPath: string) => (
  `${ASSET_BASE_URL}${iconPath.replace(/^\/+/, '')}`
);
const ORGANIZATION_GLOW_CLASS = 'transition-[filter] duration-200 group-hover:brightness-110 group-hover:drop-shadow-[0_1px_2px_rgba(43,43,43,0.45)]';

const formatRelationValue = (value: number): string => {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.abs(value) < 0.005 ? 0 : Number(value.toFixed(2));
  return String(rounded);
};

const calculatePartySupport = (state: GameState, party: 'CNT_FAI' | Party) => {
  let totalSupport = 0;
  for (const classId in state.classes) {
    const classData = state.classes[classId as SocialClass];
    const pop = CLASS_INFO[classId as SocialClass].pop / 100;
    const classTotalPoints = Object.values(classData.support).reduce((sum, val) => sum + val, 0) || 1;
    const relativePercent = (classData.support[party] / classTotalPoints) * 100;
    totalSupport += pop * relativePercent;
  }
  return Number(totalSupport.toFixed(2));
};

const getPartySupportBreakdown = (state: GameState, party: 'CNT_FAI' | Party) => {
  const breakdown: { classId: SocialClass; contribution: number }[] = [];
  for (const classId in state.classes) {
    const classData = state.classes[classId as SocialClass];
    const pop = CLASS_INFO[classId as SocialClass].pop / 100;
    const classTotalPoints = Object.values(classData.support).reduce((sum, val) => sum + val, 0) || 1;
    const relativePercent = (classData.support[party] / classTotalPoints) * 100;
    const contribution = pop * relativePercent;
    if (contribution > 0) {
      breakdown.push({ classId: classId as SocialClass, contribution });
    }
  }
  return breakdown.sort((a, b) => b.contribution - a.contribution);
};

export const SidePanel = () => {
  const state = useGameSelector(selectSidePanelState, areSidePanelStatesEqual);
  const { dispatch } = useGameActions();
  const isZh = state.language === 'zh';
  const nextElectionText = state.polity?.type === 'council_republic'
    ? (isZh ? '无议会选举；CEC 改选待定' : 'No parliamentary elections; CEC renewal pending')
    : state.polity?.type === 'free_commune_federation'
      ? (isZh ? '无议会选举；联邦大会按召回/两年期' : 'No parliamentary elections; Federal Congress by recall/two-year cycle')
      : formatGeneralElectionViewModel(
        selectGeneralElectionViewModel(state),
        isZh,
      );
  const partyDisplayState: PartyDisplayState = {
    year: state.year,
    month: state.month,
    ceda_formed: state.ceda_formed,
    ir_formed: state.ir_formed,
    ur_formed: state.ur_formed,
    falange_jons: state.falange_jons,
    organizations: state.organizations,
  };
  const effectiveCortes = getEffectiveCortes(state);
  const isCouncil = state.polity?.type === 'council_republic';
  const isCommune = state.polity?.type === 'free_commune_federation';
  const isNonParliamentary = isCouncil || isCommune;
  const chamberSeats = isCommune ? state.polity?.congressSeats : state.polity?.cecSeats;
  const parliamentSeats: Array<[string, number]> = isNonParliamentary && chamberSeats
    ? (Object.entries(chamberSeats) as Array<[string, number]>)
      .filter(([, seats]) => seats > 0)
      .sort((left, right) => right[1] - left[1])
    : getParliamentSeatEntries(effectiveCortes);
  const totalParliamentSeats = parliamentSeats.reduce((sum, [, seats]) => sum + seats, 0);
  const vacantCortesSeats = isNonParliamentary ? 0 : getVacantCortesSeats(state);

  const unionShare = getUnionShare(state);
  const organizedShare = getOrganizedShare(unionShare);
  const cntDominance = getCntDominance(unionShare);
  const rightShare = getRightShare(unionShare);

  // 工会占比环形饼图数据（与「内部派系」环形图同款样式）
  const unionShareData = UNION_SHARE_KEYS.map((key) => ({
    key,
    label: UNION_SHARE_LABELS[key][isZh ? 'zh' : 'en'],
    color: UNION_SHARE_COLORS[key],
    value: unionShare[key],
  }));
  const unionShareSlices = unionShareData.filter((entry) => entry.value > 0);

  const factionNames = FACTION_NAMES;

  
  const pieData = [
    { name: isZh ? factionNames.Treintistas.zh : factionNames.Treintistas.en, value: state.factions.Treintistas.influence, color: '#4a4a4a' },
    { name: isZh ? factionNames.Cenetistas.zh : factionNames.Cenetistas.en, value: state.factions.Cenetistas.influence, color: '#1a1a1a' },
    { name: isZh ? factionNames.Faistas.zh : factionNames.Faistas.en, value: state.factions.Faistas.influence, color: '#cc0000' },
    { name: isZh ? factionNames.Puristas.zh : factionNames.Puristas.en, value: state.factions.Puristas.influence, color: '#8b0000' },
  ];

  if (state.factions.Jabalistas && state.factions.Jabalistas.influence > 0) {
    pieData.push({
      name: isZh ? factionNames.Jabalistas.zh : factionNames.Jabalistas.en,
      value: state.factions.Jabalistas.influence,
      color: '#14532d'
    });
  }

  const overallDissent = getOverallFactionDissent(state.factions);

  const getDissentLevel = (dissent: number, isZh: boolean) => {
    if (dissent < 20) return isZh ? '极低' : 'Very Low';
    if (dissent < 40) return isZh ? '低' : 'Low';
    if (dissent < 60) return isZh ? '中等' : 'Medium';
    if (dissent < 80) return isZh ? '高' : 'High';
    return isZh ? '极高' : 'Very High';
  };

  const getDissentColor = (dissent: number) => {
    if (dissent < 20) return 'text-green-700';
    if (dissent < 40) return 'text-green-600';
    if (dissent < 60) return 'text-yellow-600';
    if (dissent < 80) return 'text-orange-600';
    return 'text-cnt-red font-bold';
  };

  const getBureaucratizationLevel = (level: number, isZh: boolean) => {
    if (level <= 25) return isZh ? '极低' : 'Very Low';
    if (level <= 50) return isZh ? '低' : 'Low';
    if (level <= 75) return isZh ? '中高' : 'Medium-High';
    return isZh ? '高' : 'High';
  };

  const getRelationText = (value: number, type: 'western' | 'socialist', isZh: boolean) => {
    if (type === 'western') {
      if (value <= 20) return isZh ? '反对' : 'Opposed';
      if (value <= 40) return isZh ? '冷漠' : 'Indifferent';
      if (value <= 60) return isZh ? '中立' : 'Neutral';
      if (value <= 80) return isZh ? '不干涉' : 'Non-Intervention';
      return isZh ? '援助' : 'Aiding';
    } else {
      if (value <= 20) return isZh ? '反对' : 'Opposed';
      if (value <= 40) return isZh ? '冷漠' : 'Indifferent';
      if (value <= 60) return isZh ? '中立' : 'Neutral';
      if (value <= 80) return isZh ? '支持' : 'Supporting';
      return isZh ? '援助' : 'Aiding';
    }
  };

  const getRelationColor = (value: number) => {
    if (value <= 20) return 'text-cnt-red';
    if (value <= 40) return 'text-orange-600';
    if (value <= 60) return 'text-ink-light';
    if (value <= 80) return 'text-green-600';
    return 'text-green-700 font-bold';
  };

  const getPartyRelationLevel = (value: number, isZh: boolean) => {
    if (value <= 30) return isZh ? '敌对' : 'Hostile';
    if (value <= 50) return isZh ? '紧张' : 'Tense';
    if (value <= 70) return isZh ? '警惕' : 'Wary';
    return isZh ? '协作' : 'Collaborative';
  };

  const getPartyRelationColor = (value: number) => {
    if (value <= 30) return 'text-red-600 font-bold';
    if (value <= 50) return 'text-orange-600';
    if (value <= 70) return 'text-yellow-600';
    return 'text-green-600 font-bold';
  };

  const partyDescriptions: Record<Party, { en: string, zh: string }> = {
    POUM: { en: 'Anti-Stalinist Marxist party, potential ally in revolution.', zh: '反斯大林主义的马克思主义政党，革命中的潜在盟友。' },
    PCE: { en: 'Ideological arch-nemesis, competing for revolutionary leadership.', zh: '意识形态宿敌，竞争革命领导权。' },
    PSOE: { en: 'Competing for the worker base, delicate relationship.', zh: '竞争工人基础，关系微妙。' },
    PS: { en: 'Ideologically close, but seen as "traitors" by CNT radicals.', zh: '意识形态较接近，但被 CNT 激进派视为“叛徒”。' },
    ERC: { en: 'Catalan center-left nationalist party, friendly but prioritizes Catalan autonomy.', zh: '加泰罗尼亚中左翼民族主义政党，态度友好，但优先保障加泰罗尼亚自治。' },
    IR: { en: 'Sees CNT as a necessary but dangerous ally.', zh: '视 CNT 为必要但危险的盟友。' },
    UR: { en: 'More conservative, fears radical methods of the CNT.', zh: '较保守，恐惧 CNT 的激进手段。' },
    PNV: { en: 'Basque regionalist party, moderate and conservative but democratic.', zh: '巴斯克民族主义政党，温和保守但拥护民主。' },
    LC: { en: 'Conservative advocates of Catalan autonomy who defend private property.', zh: '主张加泰罗尼亚自治、维护私有产权的保守派。' },
    PRR: { en: 'Centrist Republican party, pursuing moderate reforms under the Republic.', zh: '中间派共和政党，主张在共和国框架下进行温和改革。' },
    DLR: { en: 'Conservative Republican party, defending property and order.', zh: '保守共和政党，捍卫财产与秩序。' },
    AP: { en: 'Catholic conservative party, defending religion and property.', zh: '天主教保守政党，捍卫宗教与财产。' },
    RE: { en: 'Monarchist party, seeking to restore the King.', zh: '君主主义政党，寻求恢复国王。' },
    CT: { en: 'Traditionalist and Carlist party, deeply conservative.', zh: '传统主义与卡洛斯派政党，极其保守。' },
    FE: { en: 'Party using syndicalism as a means but with opposite goals.', zh: '同样以工团作为手段的政党但目的相反。' },
    FET: { en: 'Francoist unified movement of Falangists and Carlists.', zh: '佛朗哥统合长枪党与卡洛斯派的政治运动。' },
    Other: { en: 'Small parties and undecided voters.', zh: '小党派与未定派系。' },
    PRRevS: { en: 'Our revolutionary syndicalist party representing the CNT in the Cortes.', zh: '我们在议会中代表 CNT 的革命共和工团党。' }
  };

  // 民兵组织的军事化横条挂在**组织自己**下面（见 selectMilitiaOrganizationViewModels）：
  // 未成立的组织整行都不出现，它的横条自然也不出现。
  const militiaOrganizations = selectMilitiaOrganizationViewModels(state);
  // 国民方固定在顺序末尾，前面加一条分隔线。
  const firstEnemyIndex = militiaOrganizations.findIndex((entry) => entry.camp === 'nationalist');

  return (
    <div className="w-72 shrink-0 min-w-0 box-border border-r-2 border-ink bg-paper p-6 flex flex-col gap-2 overflow-x-hidden overflow-y-auto">
      
      {state.civilWarStatus !== 'not_started' ? (
        <AccordionSection title={isZh ? '西班牙内战' : 'Spanish Civil War'} defaultOpen={true}>
          <div className="flex flex-col gap-4">
            {(() => {
              const provincesList = Object.values(state.provinces || {}) as any[];
              if (state.iberianDefense) return <div className="space-y-2 text-xs">
                {CIVIL_WAR_FACTIONS.map(faction => <div key={faction} className="flex justify-between gap-2"><span>{getMapFactionName(faction, isZh)}</span><strong>{provincesList.filter(province => province.owner === faction).length}</strong></div>)}
                <p>{isZh ? '三方互相交战；详情见地图战争概览。' : 'All three camps are at war. See the map war summary.'}</p>
              </div>;
              const totalProvinces = provincesList.length;
              let computedProgress = 50;
              if (totalProvinces > 0) {
                if (state.activeWar === 'asturias_war') {
                  const workersCount = provincesList.filter(p => p.owner === MapFaction.WORKERS_ALLIANCE).length;
                  const repCount = provincesList.filter(p => p.owner === MapFaction.REPUBLICAN).length;
                  const totalActive = workersCount + repCount;
                  if (totalActive > 0) {
                    computedProgress = (repCount / totalActive) * 100;
                  }
                } else {
                  const nationalistCount = provincesList.filter(p => p.owner === MapFaction.NATIONALIST).length;
                  const republicanCount = provincesList.filter(p => p.owner === MapFaction.REPUBLICAN).length;
                  const totalActive = nationalistCount + republicanCount;
                  if (totalActive > 0) {
                    computedProgress = (nationalistCount / totalActive) * 100;
                  }
                }
              }

              return (
                <div>
                  <div className="flex justify-between text-xs font-mono mb-1">
                    <span>
                      {state.activeWar === 'asturias_war' 
                        ? (isZh ? '工农联盟' : 'Alliance') 
                        : (isZh ? '共和军' : 'Republic')}
                    </span>
                    <span>
                      {state.activeWar === 'asturias_war'
                        ? (isZh ? '政府军' : 'Government')
                        : (isZh ? '国民军' : 'Nationalist')}
                    </span>
                  </div>
                  <div className="h-4 w-full bg-zinc-300 border border-ink relative">
                    <div 
                      className="absolute top-0 bottom-0 left-0 bg-red-600 border-r border-ink transition-all duration-500" 
                      style={{ width: `${100 - computedProgress}%` }}
                    />
                    <div 
                      className="absolute top-0 bottom-0 right-0 bg-blue-800 transition-all duration-500" 
                      style={{ width: `${computedProgress}%` }}
                    />
                    <div className="absolute top-0 bottom-0 left-1/2 w-px bg-ink z-10" />
                  </div>
                  <div className="text-center text-xs font-mono mt-1 text-ink-light">
                    {state.activeWar === 'asturias_war'
                      ? (isZh ? '阿斯图里亚斯战况' : 'Asturias Front')
                      : (isZh ? '前线战况 (控制省份比例)' : 'War Progress (Province Ratio)')}
                  </div>
                </div>
              );
            })()}

            {/* Spain Civil War Faction/Republican stats */}
            {(() => {
                const repResources = state.mapResources[getPlayerMapFaction(state)];
              return (
                <div className="flex flex-col gap-2 font-mono text-xs border-t border-b border-ink/10 py-3 my-1">
                  <h4 className="font-display font-bold text-ink uppercase tracking-wider mb-1 text-[11px] text-cnt-red">
                {state.iberianDefense ? (isZh ? '委员会军事资源' : 'Committee War Resources') : (isZh ? '共和军军事资源' : 'Republican War Resources')}
                  </h4>
                  <div className="flex justify-between items-center border-b border-ink/5 pb-1">
                    <span className="text-ink-light">{isZh ? '人力' : 'Manpower'}</span>
                    <span className="font-bold">{(repResources.manpower ?? 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center border-b border-ink/5 pb-1">
                    <span className="text-ink-light">{isZh ? '工业产量' : 'Industrial Cap.'}</span>
                    <span className="font-bold">{(repResources.industrialCapacity ?? 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center border-b border-ink/5 pb-1">
                    <span className="text-ink-light">{isZh ? '指挥点' : 'Command Points'}</span>
                    <span className="font-bold">{(repResources.commandPoints ?? 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center border-b border-ink/5 pb-1">
                    <span className="text-ink-light">{isZh ? '后勤物资' : 'Supplies'}</span>
                    <span className="font-bold">{(repResources.supplies ?? 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center pb-1">
                    <span className="text-ink-light">{isZh ? '坦克储备' : 'Tank Reserve'}</span>
                    <span className="font-bold">{(repResources.tankReserve ?? 0).toLocaleString()}</span>
                  </div>
                </div>
              );
            })()}

            {/* Map View Button */}
            <button 
              onClick={() => dispatch({ type: 'TOGGLE_MAP_VIEW' })}
              className={`w-full py-2 border text-xs font-bold uppercase tracking-wider transition-all duration-300 ${
                state.currentView === 'map' 
                  ? 'bg-red-700/20 border-red-600 text-red-600 shadow-[0_0_8px_rgba(220,38,38,0.2)] hover:bg-red-700/30' 
                  : 'bg-ink/10 border-ink/30 text-ink hover:bg-ink/15 hover:border-ink/50'
              }`}
            >
              {state.currentView === 'map' 
                ? (isZh ? '关闭地图' : 'Close Map') 
                : (isZh ? '查看战区地图' : 'View War Map')}
            </button>
          </div>
        </AccordionSection>
      ) : (
        <AccordionSection title={isZh ? '西班牙地图' : 'Spain Map'} defaultOpen={true}>
          <div className="flex flex-col gap-4">
            {/* Map View Button */}
            <button 
              onClick={() => dispatch({ type: 'TOGGLE_MAP_VIEW' })}
              className={`w-full py-2 border text-xs font-bold uppercase tracking-wider transition-all duration-300 ${
                state.currentView === 'map' 
                  ? 'bg-accent/20 border-accent text-accent shadow-[0_0_8px_rgba(166,124,82,0.2)] hover:bg-accent/30' 
                  : 'bg-ink/10 border-ink/30 text-ink hover:bg-ink/15 hover:border-ink/50'
              }`}
            >
              {state.currentView === 'map' 
                ? (isZh ? '关闭地图' : 'Close Map') 
                : (isZh ? '查看全国地图' : 'View Spain Map')}
            </button>
          </div>
        </AccordionSection>
      )}

      <AccordionSection title={isZh ? '共和危机' : 'Republican Crisis'} defaultOpen={true}>
        <div className="flex flex-col gap-4">
          <StatBar 
            name={isZh ? '紧张局势' : 'Tension'} 
            value={state.stats.tension} 
            color="bg-red-600" 
            tooltip={
              isZh 
                ? '共和国矛盾的合成指标：共和国权威 30% + 军官忠诚 40% + 革命热情 30%。'
                : 'Composite index of the Republic\'s contradictions: Rep. authority 30% + Army loyalty 40% + Revolutionary fervor 30%.'
            } 
          />
          <StatBar name={isZh ? '共和国权威' : 'Rep. Authority'} value={state.stats.republicanAuthority} color="bg-blue-600" tooltip={isZh ? '政府的控制力' : 'Government Control'} />
          <StatBar name={isZh ? '军官忠诚' : 'Army Loyalty'} value={state.stats.armyLoyalty} color="bg-green-600" tooltip={isZh ? '军队对共和国的忠诚度' : 'Army Loyalty to Republic'} />
          <StatBar name={isZh ? '革命热情' : 'Revolutionary Fervor'} value={state.stats.revolutionaryFervor} color="bg-cnt-red" tooltip={isZh ? '社会革命的进展' : 'Progress of Social Revolution'} />
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '工人控制程度' : 'Worker Control'} defaultOpen={true}>
        <div className="flex flex-col gap-4">
          {/* 工会占比：八项零和向量 */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between font-typewriter text-[10px] uppercase tracking-wider">
              <span
                className="cursor-help border-b border-dotted border-ink"
                title={isZh
                  ? '各组织在工会格局中的相对权重：八项之和恒为 100，未组织者不低于 15%。'
                  : 'Relative weight of each organization in the union landscape: the eight shares sum to 100, and the unorganized share never drops below 15%.'}
              >
                {isZh ? '工会占比' : 'Union Share'}
              </span>
              <span>{isZh ? `组织化率 ${organizedShare.toFixed(1)}%` : `Organized ${organizedShare.toFixed(1)}%`}</span>
            </div>
            <div className="flex items-center gap-3">
              {/* 环形饼图 */}
              <div className="h-24 w-24 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={unionShareSlices}
                      cx="50%"
                      cy="50%"
                      innerRadius={20}
                      outerRadius={40}
                      paddingAngle={2}
                      dataKey="value"
                      nameKey="label"
                      stroke="none"
                    >
                      {unionShareSlices.map((entry) => (
                        <Cell key={`union-share-${entry.key}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#f4f1ea', border: '1px solid #141414', borderRadius: 0, fontFamily: 'monospace' }}
                      itemStyle={{ color: '#141414' }}
                      formatter={(value: number) => `${Number(value).toFixed(1)}%`}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              {/* 图例 */}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 font-typewriter text-[10px]">
                {unionShareData.map((entry) => (
                  <div key={`union-share-legend-${entry.key}`} className="flex items-center justify-between gap-1">
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="inline-block h-2 w-2 shrink-0" style={{ backgroundColor: entry.color }} />
                      <span className="truncate" title={entry.label}>{entry.label}</span>
                    </span>
                    <span className="shrink-0">{entry.value.toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-between font-typewriter text-[10px] text-ink-light">
              <span title={isZh ? 'CNT 在左翼工运内部的主导度' : 'CNT dominance within the left-wing labour movement'}>
                {isZh ? `CNT 主导度 ${cntDominance.toFixed(1)}%` : `CNT dominance ${cntDominance.toFixed(1)}%`}
              </span>
              {rightShare > 0 && (
                <span className="text-cnt-red" title={isZh ? '右翼工会（CNCA + CONS）合计：压制罢工成功率与招募效率' : 'Right-wing unions (CNCA + CONS): suppress strike success and recruitment'}>
                  {isZh ? `右翼掣肘 ${rightShare.toFixed(1)}%` : `Right-wing ${rightShare.toFixed(1)}%`}
                </span>
              )}
            </div>
          </div>

          {/* 生产资料所有权：两张六分饼，上下依次排列（docs/工人控制度改造方案.md §6.2）。
              取代旧的单一"生产资料控制"进度条——它把城乡、工会与国家、私人与社会化
              全挤进了一个数字。 */}
          <div className="mt-1">
            <div className="flex items-baseline justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                {isZh ? '生产资料所有权' : 'Ownership of production'}
              </span>
              <span className="text-[8px] font-typewriter opacity-60">
                {isZh ? '生产关系的真相来源' : 'source of truth'}
              </span>
            </div>
            <OwnershipPies state={state} isZh={isZh} />
          </div>
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '国内政治' : 'Domestic Politics'} defaultOpen={true}>
        <div className="flex flex-col gap-2 text-xs font-mono">
          {/* Next Election Date indicator */}
          <div className="flex justify-between items-center border-b border-ink/20 pb-1.5 mb-1 text-[11px]">
            <span className="text-ink-light font-bold uppercase tracking-wider">
              {state.polity?.type === 'council_republic'
                ? (isZh ? 'CEC 改选' : 'CEC RENEWAL')
                : state.polity?.type === 'free_commune_federation'
                  ? (isZh ? '联邦大会' : 'FEDERAL CONGRESS')
                  : (isZh ? '下一次选举' : 'NEXT ELECTION')}
            </span>
            <span className="font-bold text-accent">{nextElectionText}</span>
          </div>

          {/* CNT立场 (Placed above government composition) - elevated to GameState top-level field */}
          {(() => {
            const stanceLabels: Record<string, { en: string; zh: string }> = {
              oppose: { en: 'Oppose', zh: '反对' },
              cooperate: { en: 'Cooperate', zh: '合作' },
              govern: { en: 'Govern', zh: '执政' }
            };
            const stanceText = isZh ? stanceLabels[state.cntStance]?.zh : stanceLabels[state.cntStance]?.en;
            return (
              <div className="flex justify-between items-center bg-paper-dark p-2 relative overflow-hidden mb-2" id="cnt-stance-indicator">
                <div className="flex flex-col gap-0.5">
                  <span className="font-typewriter text-[9px] uppercase tracking-wider text-ink-light leading-none">
                    {isZh ? 'CNT立场' : 'CNT STANCE'}
                  </span>
                </div>
                <div className={`px-2 py-0.5 font-display text-[10px] uppercase border-2 font-bold rotate-[-1deg] shadow-[1px_1px_0px_#1a1a1a] transition-all duration-300 ${
                  state.cntStance === 'govern' ? 'bg-paper text-emerald-800 border-emerald-800' :
                  state.cntStance === 'cooperate' ? 'bg-paper text-indigo-950 border-indigo-950' :
                  'bg-paper text-cnt-red border-cnt-red animate-pulse'
                }`}>
                  {stanceText}
                </div>
              </div>
            );
          })()}

          <div className="flex justify-between items-center border-b border-ink/20 pb-1">
            <span className="text-ink-light">{isZh ? '政府构成' : 'Government'}</span>
            <span className="font-bold">{isZh ? state.government.typeZh : state.government.type}</span>
          </div>
          <div className="flex justify-between items-center border-b border-ink/20 pb-1">
            <span className="text-ink-light">
              {state.polity?.type === 'free_commune_federation'
                ? (isZh ? '联邦常设代表团轮值主席' : 'Federal Delegation Chair')
                : state.polity?.type === 'council_republic'
                  ? (isZh ? 'CEC 主席' : 'CEC Chairman')
                  : (isZh ? '总统' : 'President')}
            </span>
            <span>{isZh ? state.government.presidentZh : state.government.president}</span>
          </div>
          <div className="flex justify-between items-center border-b border-ink/20 pb-1">
            <span className="text-ink-light">
              {state.polity?.type === 'free_commune_federation'
                ? (isZh ? '无政府首脑' : 'No head of government')
                : state.polity?.type === 'council_republic'
                  ? (isZh ? '人民委员会议主席' : 'Commissar Chairman')
                  : (isZh ? '总理' : 'PM')}
            </span>
            <span>{isZh ? state.government.primeMinisterZh : state.government.primeMinister}</span>
          </div>

          {/* Active Coalition Details Pane (Inside domestic politics, placed under government info) */}
          {updateCoalitions(state).map((activeCoalition) => {
            const def = COALITION_DEFS.find(d => d.id === activeCoalition.activeId);
            if (!def) return null;

            const coalitionName = isZh ? def.nameZh : def.name;
            const isRuling = state.rulingCoalition === activeCoalition.activeId;

            return (
              <div key={activeCoalition.activeId} className="flex flex-col gap-2.5 font-typewriter text-xs bg-paper-dark p-2.5 relative overflow-hidden my-3 border-l-2" style={{ borderColor: isRuling ? '#cc0000' : '#4b5563' }}>
                <div className="font-bold text-[10px] uppercase tracking-wider flex justify-between items-center text-ink">
                  <span>{coalitionName}</span>
                  {isRuling && <span className="bg-cnt-red text-white px-1 py-0.5 text-[8px] rounded-sm">{isZh ? '执政联盟' : 'RULING'}</span>}
                </div>

                {/* Cohesion gauge with radial dots (halftone) and classic scale reference */}
                <div className="flex flex-col gap-1 pb-1.5 border-b border-ink/10">
                  <div className="flex justify-between font-typewriter text-[9px] uppercase tracking-wider text-ink-light">
                    <span>{isZh ? '政党联盟团结度' : 'Coalition Cohesion'}</span>
                    <span className="font-bold text-ink">{activeCoalition.cohesion}/100</span>
                  </div>
                  <div className="h-3 w-full border border-ink/20 bg-paper relative overflow-hidden">
                    <div 
                      className="h-full bg-ink bg-halftone transition-all duration-1000" 
                      style={{ width: `${activeCoalition.cohesion}%` }}
                      title={isZh ? `政党联盟团结度: ${activeCoalition.cohesion}` : `Coalition cohesion factor: ${activeCoalition.cohesion}`}
                    />
                  </div>
                  <div className="flex justify-between text-[7px] font-typewriter text-ink-light/70 uppercase leading-none mt-0.5 select-none">
                    <span>{activeCoalition.activeId === 'popular_front_wartime' ? '[0 CRISIS]' : '[0 DISSOLVED]'}</span>
                    <span>[50 SECURE]</span>
                    <span>[100 STEADFAST]</span>
                  </div>
                </div>

                {/* Attitude to CNT: 0-100 progress bar */}
                <div className="flex flex-col gap-1 pb-1.5 border-b border-ink/10">
                  <div className="flex justify-between font-typewriter text-[9px] uppercase tracking-wider text-ink-light">
                    <span>{isZh ? '联盟对CNT的态度' : 'Coalition\'s Attitude to CNT'}</span>
                    <span className={`font-bold ${
                      activeCoalition.cntAttitude >= 35 ? 'text-green-700' : 
                      activeCoalition.cntAttitude <= -30 ? 'text-cnt-red font-extrabold animate-pulse' : 
                      'text-ink'
                    }`}>
                      {Math.round((activeCoalition.cntAttitude + 100) / 2)}/100
                    </span>
                  </div>
                  
                  {/* Progress bar from 0 to 100 */}
                  <div className="h-3 w-full border border-ink/20 bg-paper relative overflow-hidden">
                    <div 
                      className="h-full bg-ink bg-halftone transition-all duration-1000"
                      style={{ width: `${(activeCoalition.cntAttitude + 100) / 2}%` }}
                    />
                  </div>

                  <div className="flex justify-between text-[7px] font-typewriter text-ink-light/80 uppercase tracking-tight select-none mt-0.5">
                    <span className="text-cnt-red font-bold">0% {isZh ? '敌对' : 'HOSTILE'}</span>
                    <span>50% {isZh ? '中立' : 'NEUTRAL'}</span>
                    <span className="text-ink font-bold">100% {isZh ? '友好' : 'FRIENDLY'}</span>
                  </div>
                </div>

                {/* Redrawn register sheet for member contributions */}
                {activeCoalition.activeId === 'popular_front_wartime' ? <WartimeCoalitionDetails state={state} coalition={activeCoalition} isZh={isZh} /> : <div className="flex flex-col gap-1 mt-1 border-t border-ink/20 pt-2">
                  <div className="grid grid-cols-4 text-[8px] text-ink-light uppercase pb-1 font-bold tracking-wider font-typewriter border-b border-ink/20">
                    <span>{isZh ? '结盟政党' : 'PARTY COAL.'}</span>
                    <span className="text-right">{isZh ? '承诺度' : 'COMMIT'}</span>
                    <span className="text-right">{isZh ? '派系力量' : 'POWER'}</span>
                    <span className="text-right">{isZh ? '合算贡献' : 'WEIGHT'}</span>
                  </div>
                  
                  <div className="flex flex-col gap-1 mt-1 font-typewriter">
                    {(() => {
                      // Compute total support of all parties currently in the alliance
                      const totalAllianceSupport = def.members.reduce((sum, m) => {
                        const sVal = m === 'CNT_FAI' ? calculatePartySupport(state, 'CNT_FAI') : (state.partySupport?.[m as Party] ?? calculatePartySupport(state, m as Party));
                        return sum + sVal;
                      }, 0);

                      return def.members.map(member => {
                        const contribution = activeCoalition.memberContributions[member as Party] ?? 80;
                        const supportVal = member === 'CNT_FAI' ? calculatePartySupport(state, 'CNT_FAI') : (state.partySupport?.[member as Party] ?? calculatePartySupport(state, member as Party));
                        
                        // Coalition faction power = (partySupport / sum of all coalition parties support) * 100%
                        const factionPowerPct = totalAllianceSupport > 0 ? (supportVal / totalAllianceSupport) * 100 : 100 / (def.members.length || 1);
                        const weightedContrib = contribution * (factionPowerPct / 100);

                        const pColor = member === 'CNT_FAI' ? (getPartyColor(state, 'CNT_FAI')) : (getPartyColor(state, member as any) || '#9ca3af');
                        const pLabel = getPartyName(state, member as any, isZh, true);

                        return (
                          <div key={member} className="grid grid-cols-4 text-[9px] items-center py-0.5 border-b border-dashed border-ink/10 last:border-0 font-typewriter">
                            <div className="flex items-center gap-1 font-bold">
                              <div className="w-1.5 h-1.5 border border-ink" style={{ backgroundColor: pColor }} />
                              <span className="tracking-tight text-ink">{pLabel}</span>
                            </div>
                            <span className="text-right text-ink-light" title={isZh ? `执政契约投入/承诺指度: ${contribution}` : `Party commitment score: ${contribution}`}>{contribution}</span>
                            <span className="text-right text-ink-light" title={isZh ? `全国支持率: ${supportVal.toFixed(1)}%` : `National support: ${supportVal.toFixed(1)}%`}>
                              {factionPowerPct.toFixed(1)}%
                            </span>
                            <span className="text-right font-bold text-ink" title={isZh ? `合算贡献 = 承诺度 ${contribution} * 派系力量 ${factionPowerPct.toFixed(1)}%` : `Weight = Commit ${contribution} * Power ${factionPowerPct.toFixed(1)}%`}>
                              {weightedContrib.toFixed(1)}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>}
              </div>
            );
          })}
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '政党关系' : 'Party Relations'} defaultOpen={true}>
        <div className="flex flex-col gap-2 text-xs font-mono">
          <div className="flex flex-col gap-1">
            {(Object.entries(state.partyRelations) as [Party, number][]).map(([party, value]) => {
              if (!isRepublicanPartyPresent(state, party)) return null;
              if (party === 'PS' && !state.ps_founded) return null;
              if (party === 'FE' && !state.fe_founded) return null;
              if (party === 'POUM' && !state.poum_founded) return null;
              return (
                <div key={party} className="flex justify-between items-center text-[10px] group relative">
                  <span className="cursor-help border-b border-dotted border-ink/30" title={isZh ? partyDescriptions[party].zh : partyDescriptions[party].en}>
                    {party}
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="w-12 h-1.5 bg-ink/10 border border-ink/30 overflow-hidden">
                      <div className="h-full bg-ink/50" style={{ width: `${value}%` }} />
                    </div>
                    <span className={`min-w-[5.5rem] text-right whitespace-nowrap ${getPartyRelationColor(value)}`}>
                      {getPartyRelationLevel(value, isZh)} <span className="text-ink-light font-normal">({formatRelationValue(value)}/100)</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '地区问题' : 'Regional Issues'} defaultOpen={true}>
        <div className="flex flex-col gap-2 text-xs">
          {(() => {
            const REGIONS_CONFIG = [
              { id: 'andalusia', nameEn: 'Andalusia', nameZh: '安达卢西亚' },
              { id: 'catalonia', nameEn: 'Catalonia', nameZh: '加泰罗尼亚' },
              { id: 'basque', nameEn: 'Basque Country', nameZh: '巴斯克' },
              { id: 'galicia', nameEn: 'Galicia', nameZh: '加利西亚' },
              { id: 'asturias', nameEn: 'Asturias', nameZh: '阿斯图里亚斯' },
            ] as const;

            return (
              <div className="flex flex-col gap-2 font-mono">
                {REGIONS_CONFIG.map((region) => {
                  const currentStatus = state.regionalStatuses?.[region.id] || 'direct';
                  return (
                    <div 
                      key={region.id} 
                      className="flex justify-between items-center p-2 bg-paper-dark/40 border border-ink/10 rounded-sm hover:border-ink/20 transition-all"
                    >
                      <span className="font-display font-medium uppercase tracking-wider text-xs text-ink/90">
                        {isZh ? region.nameZh : region.nameEn}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-[2px] font-bold uppercase transition-all ${
                        currentStatus === 'independent' ? 'bg-rose-50 text-rose-800 border border-rose-200 shadow-sm' :
                        currentStatus === 'autonomy' ? 'bg-indigo-50 text-indigo-800 border border-indigo-200 shadow-sm' :
                        'bg-zinc-50 text-zinc-700 border border-zinc-200 shadow-sm'
                      }`}>
                        {isZh 
                          ? (currentStatus === 'independent' ? '独立' : currentStatus === 'autonomy' ? '自治' : '直辖')
                          : (currentStatus === 'independent' ? 'Independent' : currentStatus === 'autonomy' ? 'Autonomous' : 'Centralized')
                        }
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </AccordionSection>

      {(state.cortes || chamberSeats) && (
        <AccordionSection title={isCommune
          ? (isZh ? '联邦大会分布' : 'Federal Congress Distribution')
          : isCouncil
            ? (isZh ? 'CEC 分布' : 'CEC Distribution')
            : (isZh ? '议会分布' : 'Parliamentary Distribution')} defaultOpen={true}>
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-xs font-mono mb-1">
              <span>{isZh ? '左翼' : 'Left'}</span>
              <span>{isZh ? '右翼' : 'Right'}</span>
            </div>
            <div className="h-4 w-full flex rounded-sm overflow-hidden border border-ink bg-paper-dark">
              {parliamentSeats.map(([party, seats]) => (
                <div 
                  key={party}
                  className="h-full transition-all duration-1000"
                  style={{ 
                    width: `${(seats / (totalParliamentSeats || 1)) * 100}%`,
                    backgroundColor: party === 'CNT' ? '#cc0000' : (getPartyColor(state, party as any) || '#9ca3af')
                  }}
                  title={`${party}: ${seats}`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-mono mt-1">
              {parliamentSeats.map(([party, seats]) => (
                <div key={party} className="flex items-center gap-1">
                  <div className="w-2 h-2 border border-ink" style={{ backgroundColor: party === 'CNT' ? '#cc0000' : (getPartyColor(state, party as any) || '#9ca3af') }} />
                  {party}: {seats}
                </div>
              ))}
              {vacantCortesSeats > 0 && <span>{isZh ? '战时空缺' : 'Wartime vacancies'}: {vacantCortesSeats}</span>}
            </div>
          </div>
        </AccordionSection>
      )}

      {(state.cortes || chamberSeats) && (
        <AccordionSection title={isCommune
          ? (isZh ? '联邦协调委员会' : 'Federal Coordination Council')
          : isCouncil
            ? (isZh ? '人民委员' : 'People’s Commissars')
            : (isZh ? '内阁部长' : 'Cabinet Ministers')} defaultOpen={true}>
          <div className="flex flex-col gap-2 text-xs font-mono">
            {CABINET_FIELDS.map(field => {
              const label = getDepartmentName(field, state.year);
              return (
                <MinisterRow
                  key={field}
                  partyState={partyDisplayState}
                  isZh={isZh}
                  deptKey={field}
                  nameEn={label.en}
                  nameZh={label.zh}
                  party={getMinisterParty(state, field)}
                  isMinister={state.ministers[field] === 'CNT'}
                />
              );
            })}
          </div>
        </AccordionSection>
      )}



      <AccordionSection title={isZh ? '国家经济与税收' : 'National Economy'} defaultOpen={true}>
        <div className="flex flex-col gap-3 text-xs font-mono">
          {/* Miniature Top Indicators Grid */}
          <div className="grid grid-cols-2 gap-2 bg-paper-light border border-ink/10 rounded-sm p-2 shadow-inner">
            <div className="flex flex-col">
              <span className="text-[10px] text-ink-light uppercase tracking-tight">{isZh ? '经济增长率' : 'Growth Rate'}</span>
              <span className="text-sm font-bold text-ink">{(state.economy_growth !== undefined ? state.economy_growth : 2.5).toFixed(1)}%</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] text-ink-light uppercase tracking-tight">{isZh ? '通货膨胀率' : 'Inflation Rate'}</span>
              <span className={`text-sm font-bold ${(state.inflation_rate !== undefined ? state.inflation_rate : 3.5) > 15 ? 'text-cnt-red font-extrabold animate-pulse' : 'text-ink'}`}>
                {(state.inflation_rate !== undefined ? state.inflation_rate : 3.5).toFixed(1)}%
              </span>
            </div>
            <div className="flex flex-col mt-1">
              <span className="text-[10px] text-ink-light uppercase tracking-tight">{isZh ? '失业率' : 'Unemployment'}</span>
              <span className="text-sm font-bold text-ink">{(state.unemployment_rate !== undefined ? state.unemployment_rate : 11.2).toFixed(1)}%</span>
            </div>
            <div className="flex flex-col mt-1">
              <span className="text-[10px] text-ink-light uppercase tracking-tight">{isZh ? '国库现金余额' : 'Treasury Cash'}</span>
              <span className={`text-sm font-bold ${(state.budget !== undefined ? state.budget : 12.0) >= 0 ? 'text-green-700' : 'text-cnt-red'}`}>
                {(state.budget !== undefined ? state.budget : 12.0).toFixed(1)}M ₧
              </span>
            </div>
            {/* Extended indicators */}
            <div className="flex flex-col mt-1 border-t border-ink/5 pt-1">
              <span className="text-[10px] text-ink-light uppercase tracking-tight">{isZh ? '黄金/外汇储备' : 'Gold / FX Reserves'}</span>
              <span className="text-sm font-bold text-amber-800">
                {(state.gold_reserves ?? 2200).toFixed(0)}M/{(state.foreign_exchange ?? 180).toFixed(0)}M ₧
              </span>
            </div>
            <div className="flex flex-col mt-1 border-t border-ink/5 pt-1">
              <span className="text-[10px] text-ink-light uppercase tracking-tight">{isZh ? '公债规模' : 'Public Debt'}</span>
              <span className="text-sm font-bold text-slate-700">
                {(state.public_debt ?? 500.0).toFixed(0)}M ₧
              </span>
            </div>
          </div>
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '内部派系' : 'Internal Factions'} defaultOpen={true}>
        <div className="flex flex-col gap-4">
          <FactionBar 
            isZh={isZh}
            name={isZh ? factionNames.Treintistas.zh : factionNames.Treintistas.en} 
            influence={state.factions.Treintistas.influence} 
            dissent={state.factions.Treintistas.dissent}
            color="bg-ink-light" 
          />
          <FactionBar 
            isZh={isZh}
            name={isZh ? factionNames.Cenetistas.zh : factionNames.Cenetistas.en} 
            influence={state.factions.Cenetistas.influence} 
            dissent={state.factions.Cenetistas.dissent}
            color="bg-ink" 
          />
          <FactionBar 
            isZh={isZh}
            name={isZh ? factionNames.Faistas.zh : factionNames.Faistas.en} 
            influence={state.factions.Faistas.influence} 
            dissent={state.factions.Faistas.dissent}
            color="bg-cnt-red" 
          />
          <FactionBar 
            isZh={isZh}
            name={isZh ? factionNames.Puristas.zh : factionNames.Puristas.en} 
            influence={state.factions.Puristas.influence} 
            dissent={state.factions.Puristas.dissent}
            color="bg-red-900" 
          />
          {state.factions.Jabalistas && state.factions.Jabalistas.influence > 0 && (
            <FactionBar 
              isZh={isZh}
              name={isZh ? factionNames.Jabalistas.zh : factionNames.Jabalistas.en} 
              influence={state.factions.Jabalistas.influence} 
              dissent={state.factions.Jabalistas.dissent}
              color="bg-[#14532d]"
            />
          )}
        </div>

        <div className="mt-6 flex items-center justify-between">
          <div className="h-24 w-24">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={20}
                  outerRadius={40}
                  paddingAngle={2}
                  dataKey="value"
                  stroke="none"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#f4f1ea', border: '1px solid #141414', borderRadius: 0, fontFamily: 'monospace' }}
                  itemStyle={{ color: '#141414' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col items-end text-right">
            <span className="font-typewriter text-[10px] uppercase text-ink-light tracking-wider">
              {isZh ? '整体异议度' : 'Overall Dissent'}
            </span>
            <span className={`font-display text-xl ${getDissentColor(overallDissent)}`}>
              {getDissentLevel(overallDissent, isZh)}
            </span>
            <span className="font-typewriter text-xs opacity-80">
              {overallDissent.toFixed(2)}%
            </span>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-ink/20">
          <div className="flex justify-between items-center mb-1">
            <span className="font-typewriter text-xs uppercase font-bold">
              {isZh ? '官僚度' : 'Bureaucratization'}
            </span>
            <span className="font-typewriter text-xs">
              {state.stats.bureaucratization.toFixed(0)}% ({getBureaucratizationLevel(state.stats.bureaucratization, isZh)})
            </span>
          </div>
          <div className="h-2 w-full border border-ink bg-paper-dark relative overflow-hidden">
            <div 
              className="h-full bg-ink transition-all duration-500" 
              style={{ width: `${state.stats.bureaucratization}%` }}
            />
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-ink/20">
          <div className="flex justify-between items-center mb-1">
            <span className="font-typewriter text-xs uppercase font-bold">
              {isZh ? 'CNT 投票率与流向' : 'CNT Voting Rate & Flow'}
            </span>
            <span className="font-typewriter text-xs">
              {(state.cntVotingRate || 0).toFixed(0)}%
            </span>
          </div>
          <div className="h-4 w-full border border-ink bg-paper-dark flex overflow-hidden">
            {(() => {
              if ((state.cntVotingRate || 0) === 0) return null;

              if (isOrganizationEstablished(state, 'PRRevS')) {
                return (
                  <div 
                    className="h-full transition-all duration-500" 
                    style={{ width: `${(state.cntVotingRate || 0)}%`, backgroundColor: PARTY_COLORS['PS'] }}
                    title={isZh ? '革命共和工团党 (PRRevS)' : 'PRRevS'}
                  />
                );
              } else {
                const pceSupport = calculatePartySupport(state, 'PCE');
                const poumSupport = state.poum_founded ? calculatePartySupport(state, 'POUM') : 0;
                const psoeSupport = calculatePartySupport(state, 'PSOE');
                const irSupport = calculatePartySupport(state, 'IR');
                const ercSupport = calculatePartySupport(state, 'ERC');
                const totalLeftSupport = pceSupport + poumSupport + psoeSupport + irSupport + ercSupport;
                
                if (totalLeftSupport === 0) {
                  return (
                    <div 
                      className="h-full bg-cnt-red transition-all duration-500" 
                      style={{ width: `${(state.cntVotingRate || 0)}%` }}
                    />
                  );
                }

                return (
                  <>
                    <div className="h-full transition-all duration-500" style={{ width: `${(pceSupport / totalLeftSupport) * (state.cntVotingRate || 0)}%`, backgroundColor: PARTY_COLORS['PCE'] }} title="PCE" />
                    {state.poum_founded && <div className="h-full transition-all duration-500" style={{ width: `${(poumSupport / totalLeftSupport) * (state.cntVotingRate || 0)}%`, backgroundColor: PARTY_COLORS['POUM'] }} title="POUM" />}
                    <div className="h-full transition-all duration-500" style={{ width: `${(psoeSupport / totalLeftSupport) * (state.cntVotingRate || 0)}%`, backgroundColor: PARTY_COLORS['PSOE'] }} title="PSOE" />
                    <div className="h-full transition-all duration-500" style={{ width: `${(irSupport / totalLeftSupport) * (state.cntVotingRate || 0)}%`, backgroundColor: PARTY_COLORS['IR'] }} title="IR" />
                    <div className="h-full transition-all duration-500" style={{ width: `${(ercSupport / totalLeftSupport) * (state.cntVotingRate || 0)}%`, backgroundColor: PARTY_COLORS['ERC'] }} title="ERC" />
                  </>
                );
              }
            })()}
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-ink/20">
          <div className="flex justify-between items-center mb-2">
            <span className="font-typewriter text-xs uppercase font-bold">
              {isZh ? 'CNT-FAI 组织' : 'CNT-FAI Organizations'}
            </span>
            <span className="font-mono text-[9px] text-ink-light">
              {isZh ? '悬停查看月度效果' : 'Hover for monthly effects'}
            </span>
          </div>
          <div className="grid w-full min-w-0 grid-cols-4 gap-x-2 gap-y-3">
            {getOrganizationsForOwner('CNT_FAI')
              .filter((definition) => isOrganizationEstablished(state, definition.id))
              .map((definition, index) => {
                const typeLabel = isZh
                  ? ({ union: '工会', political: '政治组织', youth: '青年组织', women: '女性组织', agricultural: '农业组织', militia: '民兵组织' } as const)[definition.type]
                  : ({ union: 'Union', political: 'Political', youth: 'Youth', women: 'Women', agricultural: 'Agricultural', militia: 'Militia' } as const)[definition.type];
                const fullName = isZh ? definition.nameZh : definition.name;
                const monthlyEffect = isZh ? definition.monthlyEffectTextZh : definition.monthlyEffectText;
                const capability = isZh ? definition.capabilityTextZh : definition.capabilityText;
                return (
                  <div key={definition.id} className="relative group min-w-0 flex justify-center">
                    <div
                      className="h-11 w-11 shrink-0 flex items-center justify-center"
                      title={`${fullName}\n${typeLabel}\n${monthlyEffect}${capability ? `\n${capability}` : ''}`}
                    >
                      {definition.icon ? (
                        <img
                          src={resolveOrganizationIcon(definition.icon)}
                          alt={definition.abbreviation}
                          className={`h-full w-full object-contain ${ORGANIZATION_GLOW_CLASS} ${definition.id === 'FIJL' ? 'rounded-full' : ''}`}
                          onError={(event) => {
                            // Keep an intentional abbreviation badge when an
                            // optional art asset is unavailable in a build.
                            event.currentTarget.style.display = 'none';
                            event.currentTarget.nextElementSibling?.classList.remove('hidden');
                          }}
                        />
                      ) : (
                        <span className={`font-display text-[11px] font-bold text-cnt-red leading-none text-center ${ORGANIZATION_GLOW_CLASS}`} data-organization-fallback>
                          {definition.abbreviation}
                        </span>
                      )}
                      {definition.icon && (
                        <span className={`hidden font-display text-[11px] font-bold text-cnt-red leading-none text-center ${ORGANIZATION_GLOW_CLASS}`} data-organization-fallback>
                          {definition.abbreviation}
                        </span>
                      )}
                    </div>
                    <span className="absolute -bottom-1 left-1/2 max-w-full -translate-x-1/2 overflow-hidden text-ellipsis bg-ink text-paper px-1 text-[8px] font-mono leading-tight whitespace-nowrap">
                      {definition.abbreviation}
                    </span>
                    <div className={`pointer-events-none absolute z-30 bottom-full mb-2 w-40 rounded-sm border border-ink bg-paper p-2 text-[10px] font-mono leading-snug text-ink opacity-0 shadow-lg transition-opacity group-hover:opacity-100 ${
                      index % 4 === 0 ? 'left-0' : index % 4 === 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'
                    }`}>
                      <div className="font-bold text-[11px]">{fullName}</div>
                      <div className="text-ink-light">{typeLabel}</div>
                      <div className="mt-1 border-t border-ink/10 pt-1">
                        <span className="font-bold">{isZh ? '月度效果：' : 'Monthly: '}</span>{monthlyEffect}
                      </div>
                      {capability && (
                        <div className="mt-1 text-ink-light">
                          <span className="font-bold">{isZh ? '能力：' : 'Capability: '}</span>{capability}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '武装情况' : 'Armed Forces'} defaultOpen={true}>
        <div className="mb-4">
          <h3 className="font-typewriter text-sm font-bold mb-2 opacity-80">{isZh ? '政府军' : 'Regular Army'}</h3>
          <div className="flex justify-between font-typewriter text-[9px] uppercase tracking-wider text-ink-light pb-0.5">
            <span>{isZh ? '驻军' : 'Garrison'}</span>
            <span>{isZh ? '人员 · 火炮 · 坦克' : 'Men · Arty · Tanks'}</span>
          </div>
          <div className="flex flex-col">
            {/* The peacetime standing army. Peace keeps no troops on the map, so
                this panel renders the formation roster, not `state.armies`. */}
            {(state.armyFormations || [])
              .map((formation) => (
                <ArmyItem key={formation.id} formation={formation} isZh={isZh} provinces={state.provinces} militarization={state.militarization} />
              ))}
          </div>
        </div>

        <div className="mb-4">
          <h3 className="font-typewriter text-sm font-bold mb-2 opacity-80">{isZh ? '军队人力池' : 'Army Manpower Pool'}</h3>
          <MilitiaItem
            isZh={isZh}
            name={isZh ? '未编入驻军的陆军员额' : 'Army manpower not yet formed into garrisons'}
            manpower={getPeacetimeArmyPool(state)}
            color="bg-republic-purple"
          />
          {/* 政府军与警察共用一个军事化率，所以这条横条同时代表两者（见 militarization.ts §8）。 */}
          <MilitarizationBar
            isZh={isZh}
            rate={getMilitarization(state, 'gov')}
            color={MILITARIZATION_GROUP_INFO.gov.color}
            name={isZh ? '政府军与警察' : 'Government forces & police'}
            title={isZh
              ? '政府军与警察共用一个军事化率：名义人力中真正能当兵的比例，同时就是战斗乘数。练警察会连带提升正规军的战力。'
              : 'Government forces and the police share one rate: the share of nominal manpower that functions as soldiers, and the combat multiplier itself. Training the police also strengthens the regular army.'}
          />
        </div>

        <div className="mb-4">
          <h3 className="font-typewriter text-sm font-bold mb-2 opacity-80">{isZh ? '治安部队' : 'Security Forces'}</h3>
          {SECURITY_CORPS_IDS.filter((id) => state.armedForces[id]?.manpower > 0).map((id) => (
            <MilitiaItem
              isZh={isZh}
              key={id}
              name={isZh ? SECURITY_CORPS_INFO[id].zh : SECURITY_CORPS_INFO[id].en}
              manpower={state.armedForces[id].manpower}
              loyalty={state.armedForces[id].loyalty}
              color={SECURITY_CORPS_INFO[id].color}
            />
          ))}
        </div>

        <div>
          <h3 className="font-typewriter text-sm font-bold mb-1 opacity-80">{isZh ? '准军事组织' : 'Paramilitary'}</h3>
          <p className="font-typewriter text-[9px] tracking-wider text-ink-light pb-2 normal-case leading-snug">
            {isZh
              ? '每个已成立的民兵组织下方是它所属派系的军事化率——名义人力中真正能当兵的比例，同时就是战斗乘数。同派系全部队共享，且不会自动衰减；尚未成立的组织整行都不显示。灰色行是敌方组织。'
              : 'Beneath each militia organisation that exists sits the militarization rate of its force group — the share of nominal manpower that functions as soldiers, and the combat multiplier itself. Shared by every unit of the group, never decaying on its own; organisations that do not exist yet are not listed at all. Greyed rows are enemy organisations.'}
          </p>
          <div className="flex flex-col gap-1">
            {militiaOrganizations.map((entry, index) => {
              const info = MILITARIZATION_GROUP_INFO[entry.identity];
              const enemy = entry.camp === 'nationalist';
              return (
                <div
                  key={entry.organizationId}
                  className={`${enemy ? 'opacity-60' : ''} ${index === firstEnemyIndex ? 'border-t border-ink/20 pt-1 mt-1' : ''}`}
                >
                  <MilitiaItem
                    isZh={isZh}
                    name={isZh ? entry.nameZh : entry.nameEn}
                    manpower={entry.manpower}
                    color={info.color}
                    isHighlighted={entry.highlighted}
                  />
                  <MilitarizationBar
                    isZh={isZh}
                    rate={entry.militarization}
                    color={info.color}
                    title={isZh
                      ? `${info.zh}的军事化率；同时是战斗乘数。`
                      : `The ${info.en} force group's militarization rate; it is also the combat multiplier.`}
                  />
                </div>
              );
            })}
          </div>
        </div>

      </AccordionSection>

      <AccordionSection title={isZh ? '阶层民意' : 'Social Classes'}>
        <div className="flex flex-col gap-4">
          {Object.entries(CLASS_INFO).map(([id, info]) => {
            const classSupport = state.classes[id as SocialClass].support;
            return (
              <ClassBar 
                partyState={partyDisplayState}
                isZh={isZh}
                key={id}
                name={isZh ? info.nameZh : info.nameEn}
                pop={info.pop}
                support={classSupport.CNT_FAI}
                supportData={classSupport}
                appeal={isZh ? info.appealZh : ''}
                sensitive={isZh ? info.sensitiveZh : ''}
                description={isZh ? (info.descriptionZh || '') : (info.descriptionEn || '')}
              />
            );
          })}
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '全国支持率' : 'National Support'}>
        <div className="flex flex-col gap-4">
          {(['CNT_FAI', 'POUM', 'PCE', 'PSOE', 'PS', 'ERC', 'IR', 'UR', 'PNV', 'PRR', 'DLR', 'LC', 'AP', 'RE', 'CT', 'FE', 'Other'] as const)
            .filter(party => isRepublicanPartyPresent(state, party))
            .map(party => <AllianceBar key={party} isZh={isZh} name={getPartyName(state, party, isZh, true)} value={calculatePartySupport(state, party)} color={getPartyColor(state, party)} breakdown={getPartySupportBreakdown(state, party)} />)}
        </div>
      </AccordionSection>

      <AccordionSection title={isZh ? '国际关系' : 'International Relations'}>
        <div className="flex flex-col gap-2">
          <RelationItem name={isZh ? '英国' : 'UK'} value={state.relations.uk} text={getRelationText(state.relations.uk, 'western', isZh)} colorClass={getRelationColor(state.relations.uk)} />
          <RelationItem name={isZh ? '美国' : 'USA'} value={state.relations.usa} text={getRelationText(state.relations.usa, 'western', isZh)} colorClass={getRelationColor(state.relations.usa)} />
          <RelationItem name={isZh ? '法国' : 'France'} value={state.relations.france} text={getRelationText(state.relations.france, 'western', isZh)} colorClass={getRelationColor(state.relations.france)} />
          <RelationItem name={isZh ? '葡萄牙' : 'Portugal'} value={state.relations.portugal} text={getRelationText(state.relations.portugal, 'western', isZh)} colorClass={getRelationColor(state.relations.portugal)} />
          <RelationItem name={isZh ? '德国' : 'Germany'} value={state.relations.germany} text={getRelationText(state.relations.germany, 'western', isZh)} colorClass={getRelationColor(state.relations.germany)} />
          <RelationItem name={isZh ? '意大利' : 'Italy'} value={state.relations.italy} text={getRelationText(state.relations.italy, 'western', isZh)} colorClass={getRelationColor(state.relations.italy)} />
          <div className="h-px bg-ink/20 my-1" />
          <RelationItem name={isZh ? '苏联' : 'USSR'} value={state.relations.ussr} text={getRelationText(state.relations.ussr, 'socialist', isZh)} colorClass={getRelationColor(state.relations.ussr)} />
          <RelationItem name={isZh ? '墨西哥' : 'Mexico'} value={state.relations.mexico} text={getRelationText(state.relations.mexico, 'socialist', isZh)} colorClass={getRelationColor(state.relations.mexico)} />
          <RelationItem name={isZh ? '国际社会主义者' : 'Int. Socialists'} value={state.relations.internationalSocialists} text={getRelationText(state.relations.internationalSocialists, 'socialist', isZh)} colorClass={getRelationColor(state.relations.internationalSocialists)} />
        </div>
      </AccordionSection>
    </div>
  );
};

const RelationItem: React.FC<{ name: string; value: number; text: string; colorClass: string }> = ({ name, value, text, colorClass }) => (
  <div className="flex justify-between items-center font-typewriter text-xs uppercase tracking-wider">
    <span>{name}</span>
    <span className="flex items-center gap-1.5 whitespace-nowrap" title={`${formatRelationValue(value)}/100`}>
      <span className={colorClass}>{text}</span>
      <span className="text-ink-light font-normal">({formatRelationValue(value)}/100)</span>
    </span>
  </div>
);

const AccordionSection: React.FC<{ title: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, defaultOpen = false, children }) => {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  return (
    <div className="mb-2">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex justify-between items-center font-display text-xl uppercase border-b-2 border-ink pb-1 mb-3 text-left hover:text-cnt-red transition-colors"
      >
        <span>{title}</span>
        <span className="text-sm font-typewriter">{isOpen ? '▼' : '▶'}</span>
      </button>
      {isOpen && <div className="flex flex-col gap-2 animate-in slide-in-from-top-2 fade-in duration-200">{children}</div>}
    </div>
  );
};

const ClassBar: React.FC<{ partyState: PartyDisplayState; isZh: boolean; name: string; pop: number; support: number; supportData: Record<'CNT_FAI' | Party, number>; appeal: string; sensitive: string; description?: string }> = ({ partyState, isZh, name, pop, support, supportData, appeal, sensitive, description }) => {
  
  
  const sortedSupport = (Object.entries(supportData) as [string, number][])
    .filter(([_, val]) => val > 0)
    .sort((a, b) => b[1] - a[1]);
    
  const totalSupport = sortedSupport.reduce((sum, [_, val]) => sum + val, 0) || 1;
  const relativeSupportPercent = Number(((support / totalSupport) * 100).toFixed(2));
    
  const pieData = sortedSupport.map(([party, val]) => ({
    name: getPartyName(partyState, party as any, isZh, true),
    value: val,
    fill: getPartyColor(partyState, party as any) || '#9ca3af'
  }));
  
  const [isHovered, setIsHovered] = React.useState(false);
  
  return (
    <div className="flex flex-col gap-1 group relative" onMouseEnter={() => setIsHovered(true)} onMouseLeave={() => setIsHovered(false)}>
      <div className="flex justify-between font-typewriter text-xs uppercase tracking-wider">
        <span className="truncate pr-2 cursor-help border-b border-dotted border-ink" title={isZh ? `核心诉求: ${appeal}\n敏感议题: ${sensitive}` : ''}>{name} ({pop}%)</span>
        <span>{relativeSupportPercent.toFixed(2)}%</span>
      </div>
      <div className="h-3 w-full border border-ink bg-paper-dark relative overflow-hidden">
        <div 
          className={`h-full bg-cnt-red transition-all duration-500 bg-halftone`} 
          style={{ width: `${relativeSupportPercent}%` }}
        />
      </div>
      
      {/* Custom Tooltip on Hover */}
      {isHovered && (
      <div className="absolute left-0 top-full mt-1 w-full bg-paper border border-ink p-2 text-[10px] font-typewriter z-50 shadow-md">
        {description && (
          <div className="mb-2 text-ink-light leading-tight italic border-b border-ink/20 pb-2">{description}</div>
        )}
        <div className="font-bold mb-1 border-b border-ink/20 pb-1">{isZh ? '政党支持率' : 'Party Support'}</div>
        <div className="flex items-center gap-2 mb-2">
          <div className="w-20 h-20 flex-shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="value" cx="50%" cy="50%" outerRadius={35} stroke="none">
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col gap-0.5 flex-1">
            {sortedSupport.map(([party, val]) => (
              <div key={party} className="flex justify-between text-ink-light items-center">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getPartyColor(partyState, party as any) || '#9ca3af' }} />
                  <span>{getPartyName(partyState, party as any, isZh, true)}</span>
                </div>
                <span>{((val / totalSupport) * 100).toFixed(2)}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="font-bold mb-1">{isZh ? '核心诉求' : 'Core Appeal'}:</div>
        <div className="mb-2 text-ink-light leading-tight">{appeal}</div>
        <div className="font-bold mb-1">{isZh ? '敏感议题' : 'Sensitive Issues'}:</div>
        <div className="text-ink-light leading-tight">{sensitive}</div>
      </div>
      )}
    </div>
  );
};

const FactionBar: React.FC<{ isZh: boolean; name: string; influence: number; dissent: number; color: string }> = ({ isZh, name, influence, dissent, color }) => {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between font-typewriter text-xs uppercase tracking-wider">
        <span className="truncate pr-2" title={name}>{name}</span>
        <span>{influence}%</span>
      </div>
      <div className="h-3 w-full border border-ink bg-paper-dark relative overflow-hidden">
        <div 
          className={`h-full ${color} transition-all duration-500 bg-halftone`} 
          style={{ width: `${influence}%` }}
        />
      </div>
      <div className="flex justify-between font-typewriter text-[10px] uppercase tracking-wider mt-1 opacity-80">
        <span>{isZh ? '分歧度' : 'Dissent'}</span>
        <span className={dissent > 75 ? 'text-cnt-red font-bold' : ''}>{dissent}%</span>
      </div>
      <div className="h-1.5 w-full border border-ink bg-paper-dark relative overflow-hidden">
        <div 
          className={`h-full bg-cnt-red transition-all duration-500`} 
          style={{ width: `${dissent}%` }}
        />
      </div>
    </div>
  );
};

const AllianceBar: React.FC<{ isZh: boolean; name: string; value: number; color: string; breakdown?: { classId: SocialClass; contribution: number }[] }> = ({ isZh, name, value, color, breakdown }) => {
  const [isHovered, setIsHovered] = React.useState(false);
  
  const exactTotal = breakdown?.reduce((sum, b) => sum + b.contribution, 0) || 1;

  const pieData = breakdown?.map(b => ({
    name: isZh ? CLASS_INFO[b.classId].nameZh : CLASS_INFO[b.classId].nameEn,
    value: b.contribution,
    fill: CLASS_COLORS[b.classId] || '#9ca3af'
  })) || [];

  return (
  <div className="flex flex-col gap-1 relative" onMouseEnter={() => setIsHovered(true)} onMouseLeave={() => setIsHovered(false)}>
    <div className="flex justify-between font-typewriter text-xs uppercase tracking-wider">
      <span className={breakdown ? "cursor-help border-b border-dotted border-ink" : ""}>{name}</span>
      <span>{value.toFixed(2)}%</span>
    </div>
    <div className="h-3 w-full border border-ink bg-paper-dark relative overflow-hidden">
      <div 
        className={`h-full transition-all duration-500 bg-halftone`} 
        style={{ width: `${value}%`, backgroundColor: color }}
      />
    </div>
    {breakdown && breakdown.length > 0 && isHovered && (
      <div className="absolute left-0 top-full mt-1 w-full bg-paper border border-ink p-2 text-[10px] font-typewriter z-50 shadow-md">
        <div className="font-bold mb-1 border-b border-ink/20 pb-1">{isZh ? '支持者阶层构成' : 'Supporter Demographics'}</div>
        <div className="flex items-center gap-2">
          <div className="w-20 h-20 flex-shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="value" cx="50%" cy="50%" outerRadius={35} stroke="none">
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col gap-0.5 flex-1">
            {breakdown.map(b => (
              <div key={b.classId} className="flex justify-between text-ink-light items-center">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: CLASS_COLORS[b.classId] || '#9ca3af' }} />
                  <span>{isZh ? CLASS_INFO[b.classId].nameZh : CLASS_INFO[b.classId].nameEn}</span>
                </div>
                <div className="text-right">
                  <span>{((b.contribution / exactTotal) * 100).toFixed(2)}%</span>
                  <span className="text-[8px] opacity-70 ml-1">({b.contribution.toFixed(2)}% {isZh ? '全国' : 'Pop'})</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )}
  </div>
)};

const ArmyItem: React.FC<{
  formation: ArmyFormation;
  isZh: boolean;
  provinces: GameState['provinces'];
  militarization: GameState['militarization'];
}> = ({ formation, isZh, provinces, militarization }) => {
  const province = (provinces || INITIAL_PROVINCES)[formation.provinceId];
  const station = getProvinceName(province, isZh ? 'zh' : 'en');
  const label = (isZh ? formation.nameZh : formation.name) || formation.name || formation.id;
  // 编制表部队全部是政府军，所以它们的军事化率就是共享的 `gov` 值。
  const rate = getMilitarization({ militarization }, 'gov');

  return (
    <div
      className="flex justify-between items-center font-typewriter text-[10px] uppercase tracking-wider py-1 border-b border-dotted border-ink/30 cursor-help"
      title={`${isZh ? '士气' : 'Morale'} ${Math.round(formation.morale)} · ${isZh ? '军事化率（政府军共享）' : 'Militarization (shared by gov)'} ${Math.round(rate)}% · ${station}`}
    >
      <div className="flex items-center gap-1.5 overflow-hidden">
        <div className="w-2 h-2 rounded-full flex-shrink-0 bg-republic-purple"></div>
        <span className="truncate" title={label}>{label}</span>
      </div>
      <div className="flex flex-shrink-0 flex-col items-end pl-1 tabular-nums">
        <span>
          {formation.manpower.toLocaleString()} · {formation.composition.artillery.toLocaleString()} · {formation.composition.tanks.toLocaleString()}
        </span>
        <span className="normal-case tracking-normal text-ink-light">
          {isZh ? '士气' : 'Morale'} {Math.round(formation.morale)} · {isZh ? '军事化' : 'Mil.'} {Math.round(rate)}%
        </span>
      </div>
    </div>
  );
};

const MilitiaItem: React.FC<{
  isZh: boolean;
  name: string;
  manpower: number;
  color: string;
  loyalty?: number;
  isAfrica?: boolean;
  isHighlighted?: boolean;
}> = ({ isZh, name, manpower, color, loyalty, isAfrica, isHighlighted }) => {
  let extraClasses = '';
  if (isAfrica) {
    extraClasses = 'text-yellow-800 font-bold bg-yellow-500/20 px-1 border-yellow-800/50';
  } else if (isHighlighted) {
    extraClasses = 'text-cnt-red font-bold bg-cnt-red/10 px-1 border-cnt-red/50';
  }

  return (
    <div className={`flex justify-between items-center font-typewriter text-[10px] uppercase tracking-wider py-1 border-b border-dotted border-ink/30 ${extraClasses}`}>
      <div className="flex items-center gap-1.5 overflow-hidden">
        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${color}`}></div>
        <span className="truncate" title={name}>{name}</span>
      </div>
      <div className="flex flex-shrink-0 flex-col items-end pl-1 tabular-nums">
        <span>{manpower.toLocaleString()} {isZh ? '人' : ''}</span>
        {loyalty !== undefined && (
          <span
            className="normal-case tracking-normal text-ink-light"
            title={isZh
              ? '决定战争爆发时该部队的阵营归属；不参与共和国紧张度计算。'
              : 'Determines the corps alignment when war begins; it does not contribute to Republican tension.'}
          >
            {isZh ? '忠诚度' : 'Loyalty'} {Math.round(loyalty)}%
          </span>
        )}
      </div>
    </div>
  );
};

/**
 * 军事化率横条。它是本系统的核心量：既是"名义人力里有多少真能当兵"，也是战斗乘数。
 *
 * 它挂在**所属组织**下面（正规军挂在军队人力池下、民兵挂在各自的准军事组织下），
 * 而不是集中成一个总表——因为一个率描述的是一个武装集团的组织形态，玩家看到
 * "这是谁的部队"和"这支部队有多像个军队"时才看得懂这个数字。
 */
const MilitarizationBar: React.FC<{
  isZh: boolean;
  rate: number;
  color: string;
  /** 省略时只显示「军事化」标签——挂在组织行下方时组织名已经在上方了。 */
  name?: string;
  title?: string;
}> = ({ isZh, rate, color, name, title }) => (
  <div className="mt-0.5 mb-1 pl-3.5 flex flex-col gap-0.5">
    <div className="flex justify-between font-typewriter text-[9px] uppercase tracking-wider text-ink-light">
      <span>{name ?? (isZh ? '军事化率' : 'Militarization')}</span>
      <span className="tabular-nums flex-shrink-0 pl-1">{Math.round(rate)}%</span>
    </div>
    <div className="h-1.5 w-full border border-ink bg-paper-dark relative overflow-hidden" title={title}>
      <div
        className={`h-full ${color} transition-all duration-500 bg-halftone`}
        style={{ width: `${Math.max(0, Math.min(100, rate))}%` }}
      />
    </div>
  </div>
);

const StatBar: React.FC<{ name: string; value: number; color: string; tooltip?: string }> = ({ name, value, color, tooltip }) => (
  <div className="flex flex-col gap-1 group relative">
    <div className="flex justify-between font-typewriter text-[10px] uppercase tracking-wider">
      <span className={tooltip ? "cursor-help border-b border-dotted border-ink" : ""} title={tooltip}>{name}</span>
      <span>{Math.round(value)}%</span>
    </div>
    <div className="h-3 w-full border border-ink bg-paper-dark relative overflow-hidden">
      <div 
        className={`h-full ${color} transition-all duration-500 bg-halftone`} 
        style={{ width: `${value}%` }}
      />
    </div>
  </div>
);

export const PARTY_INFLUENCE_INFO: Record<string, {
  name: { en: string; zh: string };
  dissent: { en: string; zh: string };
  stability: { en: string; zh: string };
  desc: { en: string; zh: string };
}> = {
  CNT: {
    name: { en: "CNT (Anarcho-Syndicalist)", zh: "CNT (无政府工团主义)" },
    dissent: { 
      en: "Minimizes dissent among Cenetistas and Faistas. However, it provokes severe outrage and dissent among Treintistas and moderate constitutionalists who oppose radical overreach.", 
      zh: "极大降低工团派与无政府主义者群体的分歧度。然而，由于路线激进且反宪政，反过来会在三十人集团及温和民主人士中引发强烈不满，显著推高其分歧度。"
    },
    stability: { 
      en: "Harshly reduces Government Stability. Republican allies (IR, PRR) view CNT control of core ministries with existential alarm, leading to minimal consensus and high risk of gridlock.", 
      zh: "极大地削弱联合政府的宪政稳定性。温和共和政群对无政府主义者直接掌管国家核心部门感到深度恐慌，导致内阁合作极其脆弱、效率下降且加速右翼政变的密谋。" 
    },
    desc: {
      en: "Represents the revolutionary union. Prioritizes worker counter-power, complete administrative transparency, and direct action over institutional pragmatism.",
      zh: "代表革命工会的意志。高度重视工人自决权力、徹底精简官僚冗员和直接行动，而非体制层面的务实妥协。"
    }
  },
  PSOE: {
    name: { en: "PSOE (Socialist)", zh: "PSOE (工人社会党 / 左翼)" },
    dissent: { 
      en: "Soothes Treintistas who respect public reformist policies. However, Cenetistas and Faistas remain highly suspicious of socialist state-builder centralized doctrines, mildly raising radical dissent.", 
      zh: "能够有效安抚主张公开改良主义的「三十人集团」。但是，强硬的工团派与无政府主义者、纯粹派对社会党的中央权力与官僚体制教条抱有天然警惕，导致激进分歧缓慢累积。"
    },
    stability: { 
      en: "Maintains high Government Stability. PSOE represents a massive parliamentary force capable of sustaining state bureaucracies and commanding respect among middle-class progressives.", 
      zh: "显著巩固联合政府稳定性。作为议会制内的中流砥柱，社工党拥有庞大的选民根基和极强的行政底蕴，擅长稳控公务队伍秩序与稳健的法案立法运行。" 
    },
    desc: {
      en: "A mass social democratic reformist party. Focuses on robust state legislation, social-democratic planning, and gradual constitutional pathways.",
      zh: "规模庞大的社会民主主义改良政党。聚焦于强化国家干预立法、主张循序渐进的民主宪政转型及民生福利网保障。"
    }
  },
  IR: {
    name: { en: "IR (Left Republican)", zh: "IR (左翼共和国人 / 自由左翼)" },
    dissent: { 
      en: "Satisfies Treintistas expecting constitutional preservation, but severely worsens dissent among radical Faistas and Puristas who view the bourgeois democratic establishment as an obstacle to revolution.", 
      zh: "深受企盼宪政稳定的三十人集团温和派人士支持；然而这对于彻底推倒代议制政体的无政府主义者、纯粹派和杜鲁蒂之友而言意味着革命力量被资本主义体制驯服，将引起极高分歧。"
    },
    stability: { 
      en: "Excellent Government Stability. They embody constitutional legitimacy and the rule of law, reassuring foreign democratic powers, civil administrators, and constitutional military officers.", 
      zh: "提供最强的政府法统及政治稳定性。作为第二共和国最可靠的宪政火种与温和自由力量代表，可有效抚平军警高层和公共文官的恐慌，极大减少体制内讧。" 
    },
    desc: {
      en: "The standard bourgeois left-liberal party led by Manuel Azaña. Champions constitutional democracy, anticlericalism, and moderate agrarian/educational improvements.",
      zh: "由阿萨尼亚领导的左翼自由派政党。崇尚民主宪政、世俗世德、捍卫议会至上，提倡温和的农地改良与国民教育改造。"
    }
  },
  PRR: {
    name: { en: "PRR (Radical Republican / Centrist)", zh: "PRR (激进共和党 / 中右中间派)" },
    dissent: { 
      en: "Sparks widespread dissent and deep bitterness across almost all CNT and radical working-class circles, who interpret their presence as capitalistic compromise and opportunistic betrayal.", 
      zh: "在全劳联内部及广大工人阶级基层诱发大范围分歧与深重敌意。大多数派系会将其视为对劳苦大众利益的资产阶级勾兑与机会主义背叛。" 
    },
    stability: { 
      en: "Moderate Government Stability. Satisfies middle-road conservative elements, but leaves the progressive social project gridlocked, fragile, and highly volatile under sudden crisis.", 
      zh: "带来中等的政府稳定性。能局部安抚部分中右翼与有产阶级，但会阻碍任何实质的社会改良项目，导致内阁无法达成共识，在强烈阶级摩擦下极易陷于瘫痪。" 
    },
    desc: {
      en: "A centrist anti-clerical party whose opportunist concessions toward conservative and clerical factions alienate the left-wing coalition.",
      zh: "中右翼机会主义世俗派。在土地与工人工资等核心利益上频繁偏袒雇主，极度缺乏工人阶级支持，饱受争议。"
    }
  },
  DLR: {
    name: { en: "DLR (Liberal Republican Right)", zh: "DLR (自由共和右翼 / 保守共和派)" },
    dissent: { 
      en: "Moderates political transitions, but keeping conservative republicans in power mildly increases dissent among revolutionary purists and anarchists.", 
      zh: "有助于缓和宪政过渡时期的政治张力。但保留保守派共和党人执政会轻微增加革命纯粹派与无政府主义者的不信任与分歧度。" 
    },
    stability: { 
      en: "Fosters constitutional stability and legal continuity. Provides reassurance to middle-class moderates, property owners, and legalistic elements.", 
      zh: "有利于维护宪政秩序、法治统一与体制稳定性。能够显著安抚中产阶级温和派、有产者及体制内的守法力量。" 
    },
    desc: {
      en: "A conservative republican party founded by Alcalá-Zamora and Miguel Maura. Dedicated to a secular, democratic but conservative constitutional Republic.",
      zh: "由阿尔卡拉-萨莫拉和米格尔·莫拉创立的保守派共和政党。致力于在尊重私有产权和基本秩序的前提下，建设一个世俗、民主但稳健的共和国。"
    }
  },
  LC: {
    name: { en: 'Lliga', zh: '地区联盟 / 加泰罗尼亚联盟' },
    dissent: {
      en: 'The CNT and the Lliga disagree over tenants’ rights and control of industry.',
      zh: '全劳联与地区联盟在佃农权利和工业控制权上分歧很大。'
    },
    stability: {
      en: 'The Lliga can support an autonomy statute while opposing changes to property law.',
      zh: '地区联盟可以支持自治章程，同时反对改变产权制度。'
    },
    desc: {
      en: 'A conservative Catalan party defending regional self-government.',
      zh: '维护加泰罗尼亚自治的保守派政党。'
    },
  },
  ERC: {
    name: { en: "ERC (Catalan Republican Left)", zh: "ERC (加泰罗尼亚共和左翼)" },
    dissent: { 
      en: "Soothes regional autonomic expectations. However, conservative and highly centralized factions view their presence with concern, mildly increasing central friction.", 
      zh: "极大安抚加泰罗尼亚及地方自治主义者的期盼。然而，强硬的中央集权派和保守势力会对联邦化的倾向深感戒备，中度推高中央政治分歧。" 
    },
    stability: { 
      en: "Provides good stability in Catalonia and regional governments, though it might spark concerns of separatism among traditionalist military officers.", 
      zh: "在区域自治管理和民主阵线上提供良好的稳定性。但会在军警保守派和传统主义国家机器中引发对国家分裂的担忧。" 
    },
    desc: {
      en: "A left-wing Catalan nationalist and republican party. Champions Catalan autonomy, social progressivism, and secular democratic reforms.",
      zh: "加泰罗尼亚左翼民族主义与共和派政党。坚定主张加泰罗尼亚自治，提倡社会进步主义和世俗化民主改革。"
    }
  },
  UR: {
    name: { en: "UR (Republican Union)", zh: "UR (共和联盟 / 温和左翼)" },
    dissent: { 
      en: "Provides a reliable constitutional bridge, satisfying moderate progressives and reformist union members alike.", 
      zh: "作为稳健的宪政桥梁，有效满足温和进步派与改良主义工会代表的政治预期。" 
    },
    stability: { 
      en: "Enhances constitutional stability by uniting centrist and left-wing republican sentiments behind legal continuity and moderate reforms.", 
      zh: "通过团结中左翼共和派力量，维护法制延续性和稳步社会改良，显著提升宪政框架下的政府稳定性。" 
    },
    desc: {
      en: "A center-left republican party formed by Martínez Barrio. Focused on constitutional stability, civil liberties, and moderate social progressivism.",
      zh: "由马丁内斯·巴里奥领导的中左翼共和主义政党。致力于宪政稳定、公民自由 and 温和渐进的社会进步政策。"
    }
  },
  Other: {
    name: { en: "Other / Unaligned Technocrats", zh: "其他 / 无党籍技术专家" },
    dissent: { 
      en: "Slightly elevated faction dissent due to the lack of clear ideological and class representation.", 
      zh: "对分歧度产生中性或略微推高的影响。因为各派系均不视其为自己的政治或阶级利益代言人。" 
    },
    stability: { 
      en: "Reduced stability as technocrats or non-aligned ministers lack the massive party machinery and legislative weight needed to enforce policy consensus.", 
      zh: "对内阁稳定性缺乏显著支撑。无党派人士不具备强力党团的掩护和法案立案背景，极易在强烈的政治狂风中随风倒，行动力差。" 
    },
    desc: {
      en: "Apolitical technocrats, military professionals, or minority alignments covering specific operational duties under temporary cabinets.",
      zh: "非政治化的事务官署、功利军警官僚或过渡政府性质的代理人，仅做临时业务运作。"
    }
  }
};

/**
 * 部门说明包。
 *
 * 这里曾经是九项名单的第二份手写副本（与 `SidePanel` 部长行、`DomesticPoliticsModal`、
 * 入阁菜单、沙盒菜单各不一致）。现在它只是 `rules/cabinet.ts` 权威表的只读视图，
 * 名称与说明都来自同一处，新增部委不必再改五个文件。
 */
export const DEPT_INFO_PACK: Record<string, {
  name: { en: string; zh: string };
  focus: { en: string; zh: string };
}> = Object.fromEntries(
  CABINET_FIELDS.map(field => [
    field,
    { name: CABINET[field].name, focus: CABINET[field].focus },
  ]),
);

const MinisterRow: React.FC<{
  partyState: PartyDisplayState;
  isZh: boolean;
  deptKey: CabinetField;
  nameEn: string;
  nameZh: string;
  party: string;
  /** 该部当前由 CNT 掌管：卡片权限由此开放，行内以红色标注。 */
  isMinister: boolean;
}> = ({ partyState, isZh, deptKey, nameEn, nameZh, party, isMinister }) => {
  const [isHovered, setIsHovered] = React.useState(false);

  const cleanParty = party || 'Other';
  const partyInfo = PARTY_INFLUENCE_INFO[cleanParty] || PARTY_INFLUENCE_INFO['Other'];
  const partyLabel = party === 'CNT'
    ? getPartyName(partyState, 'CNT_FAI', isZh)
    : getPartyName(partyState, party as Party, isZh);
  const deptInfo = DEPT_INFO_PACK[deptKey] || { name: { en: nameEn, zh: nameZh }, focus: { en: '', zh: '' } };
  const officeEffect = MINISTER_OFFICE_EFFECTS[deptKey];

  // The last three rows open their tooltip upward so it stays inside the panel.
  const isUpward = ['education', 'finance', 'estado'].includes(deptKey);

  return (
    <div 
      className="flex justify-between items-center border-b border-ink/20 pb-1 relative group cursor-help select-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <span>{isZh ? nameZh : nameEn}</span>
      <span className={isMinister ? 'text-cnt-red font-bold' : ''}>{partyLabel}</span>

      {/* Tooltip on Hover positioned to stay within the SidePanel bounds and prevent horizontal clipping */}
      <AnimatePresence>
        {isHovered && (
          <motion.div 
            initial={{ opacity: 0, y: isUpward ? 8 : -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: isUpward ? 8 : -8 }}
            className={`absolute left-0 w-full bg-[#f4f1ea] border-2 border-ink p-3 text-[11px] font-typewriter z-50 shadow-[4px_4px_0px_0px_rgba(26,26,26,1)] leading-relaxed text-ink pointer-events-none ${
              isUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
            }`}
          >
            {/* Folder tab design accent */}
            <div className="absolute top-0 left-0 w-1.5 h-full bg-ink"></div>
            
            <div className="pl-2">
              <div className="font-display text-xs uppercase border-b border-ink/30 pb-0.5 mb-1.5 text-ink font-bold">
                {isZh ? deptInfo.name.zh : deptInfo.name.en}
              </div>
              <p className="italic text-ink-light mb-2 text-[10px] leading-tight">
                {isZh ? deptInfo.focus.zh : deptInfo.focus.en}
              </p>

              {officeEffect && (
                <>
                  <div className="font-bold border-b border-ink/20 pb-0.5 mb-1 text-ink uppercase tracking-wide text-[10px]">
                    {isZh ? '掌部权限' : 'What the office unlocks'}
                  </div>
                  <p className={`mb-2 text-[10px] leading-tight ${
                    isMinister ? 'text-cnt-red font-bold' : 'text-ink-light'
                  }`}>
                    {isZh ? officeEffect.text.zh : officeEffect.text.en}
                  </p>
                </>
              )}
              
              <div className="font-bold border-b border-ink/20 pb-0.5 mb-1 text-ink uppercase tracking-wide text-[10px]">
                {isZh ? '部长政党背景的影响' : 'Minister Party Influence'}
              </div>
              <div className="text-cnt-red font-bold mb-1.5">
                {partyLabel}
              </div>
              
              <div className="mb-1.5 text-[10px] leading-tight">
                <span className="font-bold text-ink">{isZh ? '【派系分歧影响】' : '[Faction Dissent]'}</span>: <br/>
                <span className="text-ink-light">{isZh ? partyInfo.dissent.zh : partyInfo.dissent.en}</span>
              </div>
              
              <div className="text-[10px] leading-tight">
                <span className="font-bold text-ink">{isZh ? '【政府稳定影响】' : '[Gov Stability]'}</span>: <br/>
                <span className="text-ink-light">{isZh ? partyInfo.stability.zh : partyInfo.stability.en}</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
