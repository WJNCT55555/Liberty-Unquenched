import React, { useEffect, useId, useState } from 'react';
import { MAP_REGION_IDS, MAP_REGION_INFO, type MapRegionId } from '../game/regional/territories';
import { regionalGeography, type RegionalGeography } from './lib/regionalGeography';

interface Props {
  selected: MapRegionId;
  select: (id: MapRegionId) => void;
  zh: boolean;
}

let cached: Promise<RegionalGeography> | undefined;

function loadGeography() {
  const base = (import.meta as ImportMeta & { env?: { BASE_URL: string } }).env?.BASE_URL ?? '/';
  return cached ??= fetch(base + 'date/iberia-complete.geojson')
    .then(response => {
      if (!response.ok) throw new Error(response.statusText);
      return response.json();
    })
    .then(regionalGeography)
    .catch(error => {
      cached = undefined;
      throw error;
    });
}

// Callouts and island inset are in the same 600 × 540 coordinate system as the projection.
interface Mark { x: number; y: number; pin?: [number, number] }
const marks: Record<MapRegionId, Mark> = {
  galicia: { x: 66, y: 53, pin: [96, 138] },
  asturias: { x: 183, y: 29, pin: [175, 105] },
  basque: { x: 273, y: 66, pin: [303, 118] },
  navarra: { x: 393, y: 43, pin: [338, 137] },
  catalonia: { x: 488, y: 109, pin: [467, 184] },
  aragon: { x: 374, y: 205 },
  center: { x: 233, y: 191 },
  extremadura: { x: 88, y: 335, pin: [170, 304] },
  andalusia: { x: 220, y: 500, pin: [222, 400] },
  valencia: { x: 493, y: 229, pin: [370, 294] },
  murcia: { x: 424, y: 398, pin: [344, 363] },
  balearic: { x: 507, y: 359, pin: [508, 291] },
  canaries: { x: 490, y: 509 },
};

export function RegionalMap({ selected, select, zh }: Props) {
  const [map, setMap] = useState<RegionalGeography>();
  const [failed, setFailed] = useState(false);
  const hatch = useId();
  const [pinned, setPinned] = useState(false);
  const choose = (id: MapRegionId) => {
    setPinned(!pinned || id !== selected);
    select(id);
  };
  useEffect(() => {
    let live = true;
    loadGeography().then(data => { if (live) setMap(data); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  const name = (id: MapRegionId) => MAP_REGION_INFO[id][zh ? 'zh' : 'en'];
  if (!map) return <div className="grid grid-cols-2 overflow-auto gap-2 p-4 text-center text-sm">
    <p className="col-span-2">{failed ? (zh ? '地图读取失败，请按地区名称查看。' : 'Map unavailable. Select a name below.')
      : (zh ? '正在载入地图…' : 'Loading map…')}</p>
    {MAP_REGION_IDS.map(id => <button key={id} className="border border-ink/50 bg-paper py-2 aria-pressed:bg-regional-green aria-pressed:text-paper"
      aria-pressed={selected === id} onClick={() => select(id)}>{name(id)}</button>)}
  </div>;

  return <><svg viewBox="0 0 600 540" className="regional-map" role="group" aria-label={zh ? '西班牙地区地图' : 'Map of Spanish regions'}>
    <defs>
      <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <rect width="6" height="6" fill="#dddac8"/>
        <path d="M0 0 V6" stroke="#afa991" strokeWidth="1.7"/>
      </pattern>
    </defs>
    <g strokeLinejoin="round" aria-hidden="true">
      <path fill={'url(#' + hatch + ')'} stroke="#a9a38d" strokeWidth=".7" d={map.portugal.join(' ')}/>
      <rect x="393" y="422" width="194" height="109" fill="none" stroke="#998a6d" strokeDasharray="5 3"/>
    </g>
    {MAP_REGION_IDS.map(id => (
      <path key={id} aria-hidden="true" className="regional-map__area" data-active={selected === id}
        d={map.regions[id].join(' ')} strokeWidth="1.1" strokeLinejoin="round"
        style={{ color: MAP_REGION_INFO[id].color }}
        onMouseEnter={() => !pinned && select(id)} onClick={() => choose(id)}/>
    ))}
    <g aria-hidden="true" pointerEvents="none" textAnchor="middle" fill="#646355" fontWeight="600" fontSize="15">
      <text x="90" y="265" letterSpacing="3" transform="rotate(-82 90 265)">{zh ? '葡萄牙' : 'PORTUGAL'}</text>
      <circle cx="261" cy="250" r="5.8" fill="#f5ecd7" stroke="#4f4437" strokeWidth="1.6"/>
      <circle cx="261" cy="250" r="2.9" fill="#4f4437"/>
      <text x="261" y="236" stroke="#eee3c7" strokeWidth="4" paintOrder="stroke" fill="#4f4437">{zh ? '马德里' : 'Madrid'}</text>
      <g transform="translate(560 48)" stroke="#514a3b">
        <text y="-20" stroke="none" fill="#514a3b" className="font-serif">N</text>
        <path d="M-14 3 H14 M0 -13 V22 M0 -15 L-8 16 L0 10 L8 16 Z" fill="#f6ecd5" strokeWidth="1.2"/>
        <path d="M0 -15 V10 L-8 16 Z" fill="#514a3b"/>
      </g>
    </g>
    {MAP_REGION_IDS.map(id => {
      const { x, y, pin } = marks[id];
      const width = (zh ? 17.5 : 9) * name(id).length + 20;
      return <React.Fragment key={id}>
        {pin && <g aria-hidden="true" className="cursor-pointer" onMouseEnter={() => !pinned && select(id)} onClick={() => choose(id)}>
          <line x1={pin[0]} y1={pin[1]} x2={x} y2={y} stroke="transparent" strokeWidth="12"/>
          <line x1={pin[0]} y1={pin[1]} x2={x} y2={y} stroke="#39382e" strokeWidth="1.6"/>
          <circle cx={pin[0]} cy={pin[1]} r="4.8" fill="#fff6df" stroke="#39382e" strokeWidth="2"/>
        </g>}
        <g role="button" aria-label={name(id)} tabIndex={0} aria-pressed={selected === id}
          className="regional-map__region" onMouseEnter={() => !pinned && select(id)} onClick={() => choose(id)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(id); }
          }}>
          <rect x={x - width / 2} y={y - 16} width={width} height="32" strokeWidth="1.5" rx="2"/>
          <text x={x} y={y + 6} textAnchor="middle" fontSize={zh ? 17 : 16} fontWeight="700">{name(id)}</text>
        </g>
      </React.Fragment>;
    })}
  </svg>
  <div className="regional-key">
    <span><i className="bg-regional-green"/>{name(selected)}</span>
    {pinned ? <button type="button" className="underline cursor-pointer" onClick={() => setPinned(false)}>
      {zh ? '取消固定' : 'Unpin'}
    </button> : <span>{zh ? '悬停查看，点击固定' : 'Hover to view, click to pin'}</span>}
  </div></>;
}
