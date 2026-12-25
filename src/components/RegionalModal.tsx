import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Landmark, X } from 'lucide-react';
import type { GameState, SocialClass } from '../game/types';
import { CLASS_INFO } from '../game/constants';
import { PARLIAMENT_PARTY_ORDER } from '../game/parliamentOrder';
import { ParliamentChart } from './ParliamentChart';
import { RegionalMap } from '../map/RegionalMap';
import { getProvinceName, INITIAL_PROVINCES, PROVINCE_REGIONS } from '../map/map_constants';
import { MapFaction } from '../map/types_map';
import { MAP_REGION_INFO, mapRegionProvinces, type MapRegionId } from '../game/regional/territories';
import './RegionalModal.css';
import { useGameSelector } from '../game/GameContext';
import { areRegionalModalStatesEqual, selectRegionalModalState } from '../game/selectors';
import { getStatuteVotes, parliamentaryRepublic } from '../game/regional/autonomy';
import { partyLabel, seatLine } from '../game/regional/electionEvents';
import { localCandidate, partyKeys, regionalElection, regionalPoll, PARTY_FACTORS } from '../game/regional/elections';
import { hasGalicianParty, localPartyColor, localPartyName, PG_SHARE } from '../game/regional/localParties';
import {
  hasElectionForecast, hasRegionalPolitics, majorityFor, monthIndex, seatsFor, type ForecastRegionId, type RegionId, type LocalParty,
  type LocalStrategy, type LocalTotals, type DistrictResult,
} from '../game/regional/model';

const formatMonth = (n: number) => Math.floor(n / 12) + '.' + String(n % 12 + 1).padStart(2, '0');
const regionLabel = (id: MapRegionId, zh: boolean) => MAP_REGION_INFO[id][zh ? 'zh' : 'en'];
const stages = {
  draft: ['起草章程', 'Draft statute'], proposal: ['市镇提案', 'Municipal petition'],
  referendum: ['公决通过', 'Referendum passed'], approved: ['国会批准', 'Cortes approval'],
};
const status = (s: GameState, id: MapRegionId, zh: boolean) => {
  if (s.regionalStatuses[id] === 'direct') return zh ? '直辖' : 'Direct rule';
  if (s.regionalStatuses[id] === 'independent') return zh ? '独立' : 'Independent';
  if (hasRegionalPolitics(id) && s.regions[id].suspended) return zh ? '暂停自治' : 'Suspended';
  if (hasRegionalPolitics(id) && s.regions[id].provisional) return zh ? '临时政府' : 'Provisional';
  return zh ? '自治' : 'Autonomous';
};

type Display<T extends MapRegionId = RegionId> = { s: GameState; id: T; zh: boolean };

function localPollNote(s: GameState, id: MapRegionId, zh: boolean) {
  if (id === 'valencia') {
    const right = partyLabel(s, 'AP', zh);
    const radicals = partyLabel(s, 'PRR', zh);
    return zh ? `DRV 和 PURA 分别承接 ${right} 和 ${radicals} 的本地票源。`
      : `DRV draws on local ${right} support and PURA on ${radicals} support.`;
  }
  if (id === 'galicia') {
    const national = partyLabel(s, 'IR', zh);
    const local = partyLabel(s, 'ORGA', zh);
    const note = s.ir_formed ? (zh ? `PRG 已并入 ${national}。` : `PRG has joined ${national}.`)
      : zh ? `${local} 承接 ${national} 的本地票源。` : `${local} draws on local ${national} support.`;
    if (!hasGalicianParty(s)) return note;
    return note + (zh ? `PG 从「其他」中分得 ${PG_SHARE * 100}% 的基础分。`
      : ` PG takes ${PG_SHARE * 100}% of the local base score for Other.`);
  }
}

function RegionalSummary({ s, id, zh }: Display<MapRegionId>) {
  const region = hasRegionalPolitics(id) ? s.regions[id] : undefined;
  const provinces = mapRegionProvinces(id);
  const { support } = regionalPoll(s, id);
  const note = localPollNote(s, id, zh);
  const rows = (Object.keys(support) as (keyof typeof support)[])
    .filter(p => support[p] > 0).sort((a, b) => support[b] - support[a]);
  const war = !!s.activeWar || s.civilWarStatus === 'ongoing';
  return <section key={id} aria-label={zh ? '地区情况' : 'Regional profile'} className="regional-profile">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <h3 className="font-bold text-2xl leading-tight">{regionLabel(id, zh)}</h3>
      <span className="regional-status" data-autonomy={s.regionalStatuses[id] === 'autonomy' && !region?.suspended}>
        {status(s, id, zh)}
      </span>
    </div>
    {region && <div className="flex items-center gap-2 text-sm mt-3">
      <span>{zh ? 'CNT 组织力' : 'CNT organisation'}</span>
      <div aria-hidden className="flex gap-1 ml-auto">
        {[1, 2, 3, 4].map(n => <i key={n} className={'h-2.5 w-3.5 border border-ink/35 ' + (region.strength >= n ? 'bg-regional-green' : '')}/>)}
      </div>
      <b className="font-mono text-xs">{region.strength}/4</b>
    </div>}
    <p className="mt-2 text-xs leading-5 text-ink/80">
      {provinces.length}{zh ? ' 省' : provinces.length === 1 ? ' province' : ' provinces'}
      {region && (region.partnered ? (zh ? ' · 已联办' : ' · Partnership signed') : (zh ? ' · 尚未联办' : ' · No partnership'))}
      {region?.guarantee && (zh ? ' · 章程保障' : ' · Statutory protection')}
      {region?.dispute && (zh ? ' · 争议已解决' : ' · Dispute resolved')}
      {region?.psucRelation !== undefined && (zh ? ' · PSUC 关系 ' : ' · PSUC relations ') + region.psucRelation}
      {war && (zh ? ' · 共和国控制省份 ' : ' · Republican provinces ') +
        provinces.filter(p => s.provinces[p]?.owner === MapFaction.REPUBLICAN).length}
    </p>
    <h4 className="regional-subhead">{zh ? '地区民意' : 'Regional opinion'}</h4>
    <ul className="regional-poll">
      {rows.map(p => {
        const label = p === 'CNT_FAI' ? 'CNT' : partyLabel(s, p, zh);
        const name = p === 'CNT_FAI' ? 'CNT-FAI' : localPartyName(s, p, zh);
        return <li key={p} title={name}>
          <span className="font-bold truncate">{label}</span>
          <div className="regional-poll__bar" aria-hidden>
            <div style={{ width: support[p] + '%', backgroundColor: localPartyColor(p) }}/>
          </div>
          <span className="font-mono tabular-nums text-right">{support[p].toFixed(2)}%</span>
        </li>;
      })}
    </ul>
    <div className="text-xs leading-5 text-ink/70 mt-3">
      {note && <p>{note}</p>}
      <p>{zh ? '含 CNT 和未参选政党的支持者。' : 'Includes CNT and parties outside the ballot.'}</p>
    </div>
  </section>;
}

const assemblyOrder = PARLIAMENT_PARTY_ORDER.flatMap<LocalParty>(p => {
  if (p === 'PCE') return [p, 'PSUC'];
  if (p === 'IR') return ['PG', 'ORGA', p];
  if (p === 'PRR') return [p, 'PURA'];
  if (p === 'AP') return [p, 'DRV'];
  return [p];
});

function Seats({ s, id, zh, seats, districts }: Display<ForecastRegionId> & { seats: LocalTotals; districts?: DistrictResult[] }) {
  const data = assemblyOrder.filter(p => seats[p] > 0).map(p => ({
    id: p, name: partyLabel(s, p, zh), seats: seats[p], color: localPartyColor(p),
  }));
  if (!data.length) return <p>{zh ? '暂无有效票' : 'No valid votes'}</p>;
  return <>
    <figure className="regional-chamber" aria-label={zh ? '议会坐席图' : 'Parliament seating chart'}>
      <ParliamentChart data={data} width={320} height={160} animate={false}/>
      <figcaption>{seatsFor(id)}<small>{zh ? ' 席' : ' seats'}</small></figcaption>
    </figure>
    <ul className="regional-seats">
      {data.map(p => <li key={p.id} title={localPartyName(s, p.id, zh)}>
        <i aria-hidden style={{ backgroundColor: p.color }}/>{p.name}
        <b className="font-mono">{p.seats}</b>
      </li>)}
    </ul>
    {!!districts?.length && <details className="regional-districts">
      <summary>{zh ? '各选区席位' : 'Seats by district'}</summary>
      {districts.map(d => <div key={d.en} className="flex flex-wrap gap-1 justify-between pt-2">
        <span>{zh ? d.zh : d.en}</span><span className="font-mono">{seatLine(s, d.seats, zh)}</span>
      </div>)}
    </details>}
  </>;
}

function AssemblyView({ s, id, zh }: Display) {
  const r = s.regions[id];
  const a = r.assembly;
  const direct = s.regionalStatuses[id] === 'direct';
  const independent = s.regionalStatuses[id] === 'independent';
  const war = !!s.activeWar || s.civilWarStatus === 'ongoing';
  const election = !parliamentaryRepublic(s) ? (zh ? '当前政体不举行地方直选' : 'No direct elections under this constitution')
    : r.suspended ? (zh ? '停权期间保留原席位' : 'Seats retained during suspension')
    : war || r.postponed ? (zh ? '直选延期，待恢复投票' : 'Direct election postponed')
    : r.nextElection !== undefined ? (zh ? (a ? '下次选举 ' : '首次选举 ') : (a ? 'Next election ' : 'First election ')) + formatMonth(r.nextElection)
    : (zh ? '自治生效两个月后举行首次选举' : 'First ballot two months after autonomy');
  if (direct || independent || !a) {
    const stage = Object.keys(stages).indexOf(r.stage);
    const votes = direct && r.stage === 'referendum' ? getStatuteVotes(s, id) : null;
    return <>
      <div className="regional-rule">
        <Landmark size={48} strokeWidth={1.3} aria-hidden/>
        <h3>{status(s, id, zh)}</h3>
        <p>{direct ? (zh ? '由中央政府管辖，尚无地方议会。' : 'Administered by Madrid. No regional assembly.')
          : independent ? (zh ? '已独立，不举行共和国地方选举。' : 'Outside the Republic’s elections.')
          : r.provisional ? (zh ? '市镇议员推选临时政府' : 'Provisional government elected by municipalities')
          : (zh ? '已获自治，尚未选出地方议会。' : 'Autonomous, awaiting the first assembly.')}</p>
      </div>
      {direct && <>
        <h4 className="regional-subhead">{zh ? '自治章程' : 'Statute of autonomy'}</h4>
        <ol className="regional-statute">
          {Object.entries(stages).map(([key, labels], i) =>
            <li key={key} data-current={stage === i} data-reached={stage >= i}>
              <span>{i < stage ? <Check size={13}/> : i + 1}</span>{labels[zh ? 0 : 1]}
              {stage === i && <small>{zh ? '当前阶段' : 'Current stage'}</small>}
            </li>)}
        </ol>
        {votes && <p className="mt-3 text-xs">{zh ? '预计国会赞成票 ' : 'Cortes support '}
          {votes.regular} / {votes.required} · {zh ? '妥协后 ' : 'With compromise '}{votes.compromise}</p>}
      </>}
      {!independent && <p className="regional-election-date">{election}</p>}
    </>;
  }
  return <>
    <div className="flex justify-between items-center gap-2 flex-wrap">
      <h3 className="text-lg font-bold">{zh ? '现届议会' : 'Current assembly'}</h3>
      <span className="text-sm">{majorityFor(id)} {zh ? '席过半' : 'for a majority'}</span>
    </div>
    <p className="text-xs text-ink/75 mt-1">{a.strategy === 'historical' ? (zh ? '1932.11.20 · 联合名单' : '20 Nov 1932 · Joint lists')
      : formatMonth(a.elected) + (zh ? ' · 选举结果' : ' · Returns')}</p>
    <Seats s={s} id={id} zh={zh} seats={a.seats} districts={a.districts}/>
    <h4 className="regional-subhead">{a.majority ? (zh ? '多数政府' : 'Majority government') : (zh ? '少数政府' : 'Minority government')}</h4>
    <p className="text-sm leading-6">
      {zh ? '执政　' : 'In office · '}
      {a.government.length ? a.government.map((p, i) => <React.Fragment key={p}>
        {i > 0 && ' + '}<span title={localPartyName(s, p, zh)}>{partyLabel(s, p, zh)}</span>
      </React.Fragment>) : '—'}
      {a.confidence && (zh ? ' · PRRevS 提供信任票' : ' · PRRevS confidence votes')}
      {a.promise && (zh ? ' · 已签工会协议' : ' · Union pledge signed')}
      {a.assistanceUsed && (zh ? ' · 本届协助已用' : ' · Assistance used')}
    </p>
    <p className="regional-election-date">{election}</p>
  </>;
}

function ClassWeights({ poll, zh }: { poll: ReturnType<typeof regionalPoll>; zh: boolean }) {
  return <details className="regional-subhead text-sm">
    <summary className="cursor-pointer">{zh ? '八阶层权重' : 'Class weights'}</summary>
    {(Object.keys(poll.weights) as SocialClass[]).map(c => <p key={c} className="flex justify-between py-1 text-xs font-normal">
      <span>{zh ? CLASS_INFO[c].nameZh : CLASS_INFO[c].nameEn}</span>
      <span className="font-mono">{CLASS_INFO[c].pop}% × {poll.factors[c].toFixed(2)} → {(100 * poll.weights[c]).toFixed(2)}%</span>
    </p>)}
  </details>;
}

function Forecast({ s, id, zh }: Display<ForecastRegionId>) {
  const [strategy, setStrategy] = useState<LocalStrategy>('abstain');
  const region = hasRegionalPolitics(id) ? s.regions[id] : undefined;
  const result = regionalElection(s, id, strategy);
  const { poll, seats, votes, districts } = result;
  const rows = partyKeys(poll.support).sort((a, b) => poll.support[b] - poll.support[a]);
  return <div className="space-y-4">
    {!region
      ? <p className="text-sm">{zh ? '当地尚无议会。以下按当前民意模拟选举。' : 'No assembly has been established. This projection uses current polling.'}</p>
      : s.regionalStatuses[id] !== 'autonomy' || s.activeWar || s.civilWarStatus === 'ongoing' || region.suspended
      ? <p className="text-sm">{zh ? '假设今天具备投票条件。以下只作模拟。' : 'Illustration only, assuming a ballot could be held today.'}</p> : null}
    <div className="flex flex-wrap gap-2">
      {(['abstain','support','stand'] as const).map((mode, i) => <button key={mode} aria-pressed={mode === strategy}
        disabled={!regionalElection(s, id, mode).eligible}
        className="px-2 py-1.5 border border-ink/40 text-xs disabled:opacity-40 aria-pressed:bg-ink aria-pressed:text-paper"
        onClick={() => setStrategy(mode)}>{(zh ? ['弃权','支持友好左翼','PRRevS 参选'] : ['Abstain','Support left','Run PRRevS'])[i]}</button>)}
    </div>
    <div className="pt-2 border-t border-ink/30">
      <h3 className="font-bold text-sm">{zh ? '预估议席' : 'Projected seats'} · {majorityFor(id)} {zh ? '席过半' : 'for a majority'}</h3>
      <Seats s={s} id={id} zh={zh} seats={seats} districts={districts}/>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-right font-mono text-xs tabular-nums">
        <thead><tr className="border-b-2 border-ink">{(zh ? ['名单','基础分','倍率','得票率','议席'] :
          ['List','Base','Factor','Vote','Seats']).map(t => <th key={t} className="px-1 py-2 first:text-left whitespace-nowrap">{t}</th>)}</tr></thead>
        <tbody>{[...rows, ...(['PRRevS'] as const).filter(p => votes[p] > 0)].map(p => <tr key={p} className="border-b border-ink/15">
          <th scope="row" title={localPartyName(s, p, zh)} className="py-1.5 text-left">{partyLabel(s,p,zh)}</th>
          <td>{poll.base[p]?.toFixed(2) ?? '—'}</td><td>{p === 'PRRevS' ? '—' : '×' + (PARTY_FACTORS[id][p] ?? 1)}</td>
          <td>{localCandidate(s,id,p) ? (votes[p] ?? 0).toFixed(2) + '%' : (zh ? '未参选' : 'Out')}</td>
          <td>{seats[p] ?? '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-xs leading-5">CNT {poll.support.CNT_FAI?.toFixed(2)}% · {zh ? '可动员 ' : 'Mobilisable '}{result.mobilised.toFixed(2)}%
      {id === 'catalonia' && (zh ? '。IR 计入 ERC，PRR 不参选。' : '. IR runs with ERC. PRR sits out. ')}
      {region?.psucRelation !== undefined && (zh ? 'PSUC 承接 PCE、PSOE 两党票源。' : 'PSUC combines PCE and PSOE support.')}</p>
    <ClassWeights poll={poll} zh={zh}/>
  </div>;
}

function TerritoryView({ s, id, zh }: Display<MapRegionId>) {
  const provinces = mapRegionProvinces(id);
  const poll = regionalPoll(s, id);
  return <>
    <div className="regional-rule">
      <Landmark size={42} strokeWidth={1.3} aria-hidden/>
      <h3>{status(s, id, zh)}</h3>
      {s.regionalStatuses[id] === 'direct' && <p>{zh ? '由中央政府管辖，尚无地方议会。' : 'Administered by Madrid. No regional assembly.'}</p>}
    </div>
    <h4 className="regional-subhead">{zh ? '行政区划' : 'Administrative regions'}</h4>
    {MAP_REGION_INFO[id].groups.map(group => {
      const members = provinces.filter(p => PROVINCE_REGIONS[p].group === group);
      const admin = PROVINCE_REGIONS[members[0]];
      return <div key={group} className="mb-3 text-sm leading-6">
        <strong className="flex justify-between">
          <span>{MAP_REGION_INFO[id].groups.length === 1 ? regionLabel(id, zh) : zh ? admin.nameCn : admin.nameEn}</span>
          <span>{members.length}{zh ? ' 省' : members.length === 1 ? ' province' : ' provinces'}</span>
        </strong>
        <p className="text-ink/80">{members.map(p => getProvinceName(INITIAL_PROVINCES[p], s.language)).join(zh ? '、' : ', ')}</p>
      </div>;
    })}
    <ClassWeights poll={poll} zh={zh}/>
  </>;
}

export function RegionalModal({ initial, close }: { initial: MapRegionId; close: () => void }) {
  const s = useGameSelector(selectRegionalModalState, areRegionalModalStatesEqual);
  const ref = useRef<HTMLDialogElement>(null);
  const [id, setId] = useState(initial);
  const [showForecast, setShowForecast] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  if (!s) return null;
  const zh = s.language === 'zh';
  const forecast = hasElectionForecast(id) && showForecast;
  return createPortal(<dialog ref={ref} aria-labelledby="region-title" onCancel={close}
    onClick={e => { if (e.target === e.currentTarget) close(); }}
    className="regional-dialog bg-paper text-ink border-2 border-ink shadow-2xl backdrop:bg-black/60">
    <header className="flex items-center justify-between gap-3 bg-ink text-paper px-5 py-3 border-t-4 border-cnt-red">
      <h2 id="region-title" className="font-bold tracking-wider text-lg">{zh ? '地区议事' : 'Regional affairs'}</h2>
      <span className="ml-auto font-mono text-sm">{formatMonth(monthIndex(s))}</span>
      <button aria-label={zh ? '关闭' : 'Close'} onClick={close} className="p-1 hover:bg-white/20"><X size={20}/></button>
    </header>
    <div className="regional-layout">
      <RegionalSummary s={s} id={id} zh={zh}/>
      <section className="regional-atlas">
        <RegionalMap selected={id} select={setId} zh={zh}/>
      </section>
      <section className="regional-detail">
        {hasElectionForecast(id) && <nav aria-label={zh ? '地区详情' : 'Regional details'}>
          <button onClick={() => setShowForecast(false)} aria-pressed={!forecast}>
            {hasRegionalPolitics(id) ? (zh ? '议会与自治' : 'Assembly') : (zh ? '地区概况' : 'Overview')}
          </button>
          <button onClick={() => setShowForecast(true)} aria-pressed={forecast}>{zh ? '选举预测' : 'Forecast'}</button>
        </nav>}
        <div key={id + forecast} className="regional-detail__body">
          {forecast ? <Forecast s={s} id={id} zh={zh}/>
            : hasRegionalPolitics(id) ? <AssemblyView s={s} id={id} zh={zh}/>
            : <TerritoryView s={s} id={id} zh={zh}/>}
        </div>
      </section>
    </div>
  </dialog>, document.body);
}
