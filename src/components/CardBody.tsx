/// <reference types="vite/client" />
import { useState } from 'react';
import type { Card } from '../game/types';
import { getImageUrl } from '../lib/assetUrl';
import { cn } from '../lib/utils';
import { getCultureGridCoords, PROVINCE_CULTURES } from '../map/map_constants';

// Use the English title in both languages unless the poster filename differs.
const posterNames: Record<string, string> = {
  fijl: 'Juventudes',
  inter_party_relationships: 'Inter Party Relationships',
  anarchy_tanks: 'Anarchy Tanks',
};
const posterFiles = new Set(Object.keys(import.meta.glob('/public/img/Card/{Action,Military}/*.png')));

// Use the map's culture for a representative province. Levante shares one card.
const regionalProvinces: Record<string, string> = {
  regional_catalonia: 'barcelona',
  regional_basque: 'vizcaya',
  regional_galicia: 'pontevedra',
  regional_andalusia: 'sevilla',
  regional_levant: 'valencia',
};

interface CardPoster {
  src: string;
  tile?: { col: number; row: number };
}

export function getCardPoster(card: Card): CardPoster | undefined {
  if (card.type === 'Regional') {
    const province = regionalProvinces[card.id];
    const culture = PROVINCE_CULTURES[province];
    if (!culture) return undefined;
    return {
      src: getImageUrl('date/cultural spirit.png'),
      tile: getCultureGridCoords(province, culture.group),
    };
  }
  if (card.type !== 'Action' && card.type !== 'Military') return undefined;
  const path = `img/Card/${card.type}/${posterNames[card.id] ?? card.title}.png`;
  return posterFiles.has(`/public/${path}`) ? { src: getImageUrl(path) } : undefined;
}

interface CardBodyProps {
  poster?: CardPoster;
  title: string;
  isZh: boolean;
  description: string;
  compact?: boolean;
}

export function CardBody({ poster, title, isZh, description, compact }: CardBodyProps) {
  const [failedPoster, setFailedPoster] = useState<string>();
  const showPoster = poster && poster.src !== failedPoster;

  return (
    <>
      {showPoster && (poster.tile ? (
        <div className={cn('flex items-center', compact ? 'flex-auto' : 'mt-2 aspect-[3/4] shrink-0')}>
          {/* Clip one square from the strategic map's 3 by 5 culture sheet. */}
          <div className="relative w-full aspect-square overflow-hidden">
            <img
              src={poster.src}
              alt={description}
              draggable={false}
              className="absolute w-[300%] h-[500%] max-w-none"
              style={{ left: `${-poster.tile.col * 100}%`, top: `${-poster.tile.row * 100}%` }}
              onError={() => setFailedPoster(poster.src)}
            />
          </div>
        </div>
      ) : (
        <img
          src={poster.src}
          alt={description}
          draggable={false}
          className={compact
            ? 'w-full h-0 min-h-40 flex-auto object-contain'
            : 'mt-2 w-full aspect-[3/4] shrink-0 object-contain'}
          onError={() => setFailedPoster(poster.src)}
        />
      ))}
      <h4 className={cn(
        'font-display uppercase text-balance wrap-anywhere',
        compact ? 'text-lg' : isZh ? 'text-xl' : 'text-base',
        'leading-tight',
        showPoster && 'mt-2 text-center',
        showPoster && !compact && 'grow content-center',
        !showPoster && (compact ? 'mb-1 border-b border-ink/10 pb-1' : 'py-2 text-center')
      )}>
        {title}
      </h4>
      {!showPoster && (
        <p className={compact
          ? 'font-serif text-[11px] leading-snug text-ink/80 max-h-[100px] overflow-y-auto pl-1'
          : 'mx-2 mb-2 border-t border-ink/20 pt-3 font-serif text-sm wrap-anywhere'}>
          {description}
        </p>
      )}
    </>
  );
}
