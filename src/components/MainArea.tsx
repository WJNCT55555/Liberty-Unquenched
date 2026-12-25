import React from 'react';
import { shallowEqual, useGameActions, useGameSelector, useGameSnapshotWhen } from '../game/GameContext';
import { Card, CardType, GameEvent } from '../game/types';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { CardBody, getCardPoster } from './CardBody';
import { EventBoard } from './EventBoard';
import { EffectPreviewTooltip } from './EffectPreviewTooltip';
import { isOrganizationEstablished } from '../game/organizations';
import { getDrawPool, handLimit } from '../game/rules/cardDecks';
import { REGION_INFO, type RegionId } from '../game/regional/model';
import { regionalSponsors } from '../game/regional/assistance';
import {
  areCardViewModelsEqual,
  areEventModalViewModelsEqual,
  selectCardViewModel,
  selectEventModalViewModel,
  selectRegionalDrawBlock,
} from '../game/selectors';

/** Each card family has a distinct printed border. */
const CARD_PRINT_BORDERS: Record<CardType, string> = {
  Action: 'border-print-red',
  Government: 'border-print-purple',
  Military: 'border-print',
  Regional: 'border-print-regional',
};

const cardLabelColors = (type: CardType) =>
  type === 'Regional' ? 'bg-republic-yellow text-ink' : 'bg-ink text-paper';

const DECK_LABELS: Record<CardType, { zh: string; en: string }> = {
  Action: { zh: '行动', en: 'Action Deck' },
  Government: { zh: '政府', en: 'Gov Deck' },
  Military: { zh: '武装', en: 'Mil Deck' },
  Regional: { zh: '地区', en: 'Regional Deck' },
};

export const MainArea = () => {
  const state = useGameSelector((gameState) => ({
    language: gameState.language,
    phase: gameState.phase,
    actionsLeft: gameState.actionsLeft,
    currentEvent: gameState.currentEvent,
    pendingEvents: gameState.pendingEvents,
    civilWarStatus: gameState.civilWarStatus,
    organizations: gameState.organizations,
    hand: gameState.hand,
    difficulty: gameState.difficulty,
  }), shallowEqual);
  const { dispatch } = useGameActions();
  const isZh = state.language === 'zh';
  const [selectedDeckForChoice, setSelectedDeckForChoice] = React.useState<CardType | null>(null);
  const mainAreaRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    // A new phase or event starts at its first line. The entire pane scrolls
    // from the top-bar edge, without a second clipping edge below navigation.
    if (mainAreaRef.current) mainAreaRef.current.scrollTop = 0;
  }, [state.phase, state.currentEvent?.id]);

  return (
    <div ref={mainAreaRef} className="game-main-area flex-1 min-h-0 relative overflow-y-auto">
      <div className="game-main-content relative flex min-h-full flex-col">

        {/* Header for Phase */}
        <div className="game-phase-heading shrink-0 text-right" data-inline-event={Boolean(state.currentEvent)}>
          <h2 className="font-display text-2xl xl:text-3xl uppercase text-ink opacity-20 tracking-widest break-words">
            {state.phase === 'event'
              ? (isZh ? '事件阶段' : 'Event Phase')
              : state.phase === 'action'
                ? (isZh ? '行动阶段' : 'Action Phase')
                : (isZh ? '战争阶段' : 'War Phase')}
          </h2>
          {state.phase === 'action' && (
            <p className="font-typewriter text-lg font-bold text-cnt-red">
              {isZh ? `剩余行动点: ${state.actionsLeft}` : `Actions Remaining: ${state.actionsLeft}`}
            </p>
          )}
        </div>

        <AnimatePresence mode="wait">
          {state.currentEvent ? (
            <EventModal key={state.currentEvent.id} event={state.currentEvent} />
          ) : state.phase === 'event' && state.pendingEvents.length > 0 ? (
            <EventBoard key="event-board" />
          ) : state.phase === 'action' ? (
            <motion.div
              key="action"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="my-auto shrink-0 flex flex-col items-center gap-8 w-full"
            >
              <div className="flex flex-col items-center gap-12 w-full max-w-7xl">
                {/* Decks (Top Layer) */}
                <div className="flex flex-wrap gap-4 justify-center w-full max-w-4xl">
                  <DeckView type="Action" onSelectOpen={setSelectedDeckForChoice} />
                  <DeckView type="Government" onSelectOpen={setSelectedDeckForChoice} />
                  {(state.civilWarStatus !== 'not_started' || isOrganizationEstablished(state, 'DC')) && (
                    <DeckView type="Military" onSelectOpen={setSelectedDeckForChoice} />
                  )}
                  <DeckView type="Regional" onSelectOpen={setSelectedDeckForChoice} />
                </div>

                {/* Hand (Middle Layer) */}
                <div className="w-full flex justify-center">
                  <div className="flex flex-row flex-wrap justify-center gap-6">
                    {state.hand.map((card) => (
                      <CardView key={card.id} card={card} />
                    ))}
                    {/* Reserve the same space as the 9-unit button and 3-unit gap below each card. */}
                    {Array.from({ length: handLimit(state) - state.hand.length }).map((_, i) => (
                      <div key={`empty-${i}`} className="border-2 border-dashed border-ink opacity-20 w-48 min-h-72 mb-12 flex items-center justify-center">
                        <span className="font-typewriter text-sm uppercase tracking-widest text-center">
                          {isZh ? '空手牌槽' : 'Empty Slot'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {state.actionsLeft === 0 && (
                <button
                  onClick={() => dispatch({ type: 'NEXT_PHASE' })}
                  className="mt-8 px-8 py-4 bg-cnt-red text-paper font-display text-2xl uppercase tracking-widest border-print hover:bg-ink transition-colors"
                >
                  {isZh ? '结束回合' : 'End Turn'}
                </button>
              )}
            </motion.div>
          ) : state.phase === 'war' ? (
            <motion.div
              key="war-phase-prompt"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="my-auto shrink-0 flex flex-col items-center gap-6 text-center max-w-xl mx-auto"
            >
              <h3 className="font-display text-3xl uppercase text-cnt-red tracking-wider">
                {isZh ? '西班牙内战：战争阶段' : 'Spanish Civil War: War Phase'}
              </h3>
              <p className="font-serif text-lg leading-relaxed text-ink/80">
                {isZh
                  ? '内战前线已燃起硝烟。在此阶段，你需要打开战略形势图，下达军事指令、调动军队及扩建行省设施。'
                  : 'The front lines are ablaze. During this phase, you must access the Strategic Map View to issue military commands, relocate armies, and expand provincial infrastructure.'}
              </p>
              <button
                onClick={() => dispatch({ type: 'TOGGLE_MAP_VIEW' })}
                className="px-8 py-3 bg-ink text-paper hover:bg-cnt-red transition-colors font-display text-lg uppercase tracking-wider border-2 border-black font-semibold shadow-[2px_2px_0_0_rgba(30,28,26,1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
              >
                {isZh ? '打开战略形势图' : 'Open Strategic Map'}
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {selectedDeckForChoice && (
          <CardSelectorModal
            deckType={selectedDeckForChoice}
            onClose={() => setSelectedDeckForChoice(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

const EventModal: React.FC<{ event: GameEvent }> = ({ event }) => {
  const viewModel = useGameSelector(
    (state) => selectEventModalViewModel(state, event),
    areEventModalViewModelsEqual,
  );
  const { dispatch } = useGameActions();
  const { isZh } = viewModel;

  return (
    <motion.div 
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.9, opacity: 0 }}
      className="m-auto shrink-0 w-full bg-paper border-print p-8 max-w-2xl shadow-2xl relative z-10"
    >
      <div className="absolute top-0 left-0 w-full h-2 bg-cnt-red"></div>
      <h3 className="font-display text-4xl uppercase mb-4 text-ink leading-none">
        {viewModel.title}
      </h3>
      <div className="max-h-[40vh] overflow-y-auto mb-8 border-l-4 border-ink pl-4">
        <p className="font-serif text-xl leading-relaxed italic">
          {viewModel.description}
        </p>
        {viewModel.hasCustomContent && (
          <div className="mt-6">
            <EventCustomContent event={event} />
          </div>
        )}
      </div>
      
      <div className="flex flex-col gap-4">
        {viewModel.options.map(({ option, text, subtitle, isAvailable, unavailableReason, previewLines }, idx) => {
          return (
            <div key={`${event.id}-${idx}`} className="relative group">
            <button
              disabled={!isAvailable}
              onClick={() => dispatch({ type: 'RESOLVE_EVENT', payload: option.effect })}
              className={cn(
                "w-full text-left p-4 border transition-colors font-typewriter text-sm uppercase tracking-wider relative overflow-hidden",
                isAvailable 
                  ? "border-ink hover:bg-ink hover:text-paper" 
                  : "border-ink-light opacity-50 cursor-not-allowed"
              )}
            >
              <div className="relative z-10 flex flex-col">
                <span className="font-bold">
                  {text}
                </span>
                {subtitle && isAvailable && (
                  <span className="text-xs mt-1 normal-case font-serif italic opacity-80">
                    {subtitle}
                  </span>
                )}
                {!isAvailable && (
                  <span className="text-[10px] text-cnt-red mt-1 normal-case font-serif italic">
                    {unavailableReason}
                  </span>
                )}
              </div>
              {isAvailable && (
                <div className="absolute inset-0 bg-cnt-red transform -translate-x-full group-hover:translate-x-0 transition-transform duration-300 z-0 opacity-20"></div>
              )}
            </button>
            <EffectPreviewTooltip lines={previewLines} isZh={isZh} />
            </div>
          );
        })}
      </div>
    </motion.div>
  );
};

const EventCustomContent: React.FC<{ event: GameEvent }> = ({ event }) => {
  const state = useGameSnapshotWhen(Boolean(event.renderContent));
  const { dispatch } = useGameActions();
  if (!state || !event.renderContent) return null;
  return <>{event.renderContent(state, dispatch)}</>;
};

const DeckView: React.FC<{ type: CardType; onSelectOpen: (type: CardType) => void }> = ({ type, onSelectOpen }) => {
  const state = useGameSelector((gameState) => ({
    language: gameState.language,
    difficulty: gameState.difficulty,
    hand: gameState.hand,
    sandboxCardChoiceEnabled: gameState.sandboxCardChoiceEnabled,
    regionalBlock: type === 'Regional' ? selectRegionalDrawBlock(gameState) : null,
  }), shallowEqual);
  const { dispatch } = useGameActions();
  const isZh = state.language === 'zh';
  const canDraw = state.hand.length < handLimit(state) && !state.regionalBlock;
  const typeName = isZh ? `${DECK_LABELS[type].zh}卡牌` : DECK_LABELS[type].en;

  const getBgColor = () => {
    if (type === 'Action') return "bg-cnt-red border-ink text-paper";
    if (type === 'Government') return "bg-republic-purple border-republic-purple-dark text-paper";
    if (type === 'Regional') return "bg-republic-yellow border-ink text-ink";
    return "bg-cnt-black border-ink text-paper";
  };

  const handleClick = () => {
    if (state.sandboxCardChoiceEnabled) {
      onSelectOpen(type);
    } else {
      dispatch({ type: 'DRAW_CARD', payload: type });
    }
  };

  return (
    <button
      onClick={handleClick}
      disabled={!canDraw}
      className={cn(
        "w-[calc(25%-0.75rem)] min-w-32 max-w-48 aspect-[2/3] border-2 flex flex-col items-center justify-center p-3 transition-all relative overflow-hidden",
        getBgColor(),
        canDraw ? "hover:-translate-y-2 hover:shadow-xl cursor-pointer" : "opacity-70 cursor-not-allowed"
      )}
    >
      <div className="absolute inset-0 opacity-10 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4IiBoZWlnaHQ9IjgiPgo8cmVjdCB3aWR0aD0iOCIgaGVpZ2h0PSI4IiBmaWxsPSIjZmZmIj48L3JlY3Q+CjxwYXRoIGQ9Ik0wIDBMOCA4Wk04IDBMMCA4WiIgc3Ryb2tlPSIjMDAwIiBzdHJva2Utd2lkdGg9IjEiPjwvcGF0aD4KPC9zdmc+')]"></div>
      <span className="font-display text-2xl text-center relative z-10 leading-none">{typeName}</span>
      <span className="font-typewriter text-[11px] mt-4 uppercase tracking-wide relative z-10 text-center">
        {state.regionalBlock ?? (state.sandboxCardChoiceEnabled ? (isZh ? '自选卡牌' : 'Select Card') : (isZh ? '点击抽取' : 'Draw Card'))}
      </span>
      {type === 'Regional' && !state.regionalBlock && (
        <span className="font-serif text-xs mt-2 relative z-10">{isZh ? '全堆共享 5 个月冷却' : '5-month shared cooldown'}</span>
      )}
    </button>
  );
};

const CardView: React.FC<{ card: Card }> = ({ card }) => {
  const [requestedSponsor, setRequestedSponsor] = React.useState<RegionId>();
  const viewModel = useGameSelector(
    (state) => selectCardViewModel(state, card, requestedSponsor),
    areCardViewModelsEqual,
  );
  const { dispatch } = useGameActions();
  const { isZh, isPlayable, canDiscard, sponsors, sponsor, typeName, title, description } = viewModel;
  const disabled = !isPlayable && !canDiscard;

  return (
    <div role="group" aria-label={title} className="flex w-48 flex-col gap-3">
      <motion.div
        whileHover={isPlayable ? { y: -10, rotate: -2 } : {}}
        className={cn(
          "bg-paper p-2.5 flex flex-auto flex-col min-h-72 relative transition-opacity",
          CARD_PRINT_BORDERS[card.type],
          disabled && !sponsors.length && "opacity-50 cursor-not-allowed"
        )}
      >
        <div className="flex items-center justify-between gap-1">
          <span className={cn('font-typewriter text-[10px] uppercase tracking-widest px-2 py-1', cardLabelColors(card.type))}>
            {typeName}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-x-2 whitespace-nowrap">
            <span className="font-display text-base">{card.cost} AP</span>
            {card.resourceCost !== undefined && card.resourceCost > 0 && (
              <span className="font-typewriter text-xs text-yellow-700">{sponsor ? 0 : card.resourceCost} {isZh ? '资源' : 'Res'}</span>
            )}
            {card.armamentCost !== undefined && card.armamentCost > 0 && (
              <span className="font-typewriter text-xs text-gray-600">{card.armamentCost} {isZh ? '军备' : 'Arm'}</span>
            )}
          </div>
        </div>

        <CardBody poster={getCardPoster(card)} title={title} isZh={isZh} description={description} />

        {sponsors.length > 0 && (
          <label className="mt-3 flex flex-col gap-1 text-xs font-typewriter text-regional-green">
            {isZh ? '本地工会承办 · 每届一次' : 'Union aid · once per term'}
            <select
              className="p-1 w-full border border-regional-green bg-paper"
              value={sponsor ?? ''}
              onChange={event => setRequestedSponsor(sponsors.find(id => id === event.target.value))}
            >
              <option value="">{isZh ? '自行支付 1 资源' : 'Pay 1 resource'}</option>
              {sponsors.map(id => (
                <option key={id} value={id}>{REGION_INFO[id][isZh ? 'zh' : 'en']} −1</option>
              ))}
            </select>
          </label>
        )}
        {canDiscard && (
          <span className="mt-2 font-typewriter text-xs text-cnt-red">
            {isZh ? '当前没有可执行的方案' : 'No available options'}
          </span>
        )}
      </motion.div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => canDiscard
          ? dispatch({ type: 'DISCARD_UNAVAILABLE_REGIONAL_CARD', payload: card.id })
          : dispatch({ type: 'PLAY_CARD', payload: card, sponsor })}
        className="hand-play-button h-9 w-full shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {canDiscard ? (isZh ? '免费弃牌' : 'Discard for free') : (isZh ? '打出卡牌' : 'Play Card')}
      </button>
    </div>
  );
};

interface CardSelectorModalProps {
  deckType: CardType;
  onClose: () => void;
}

const CardSelectorModal: React.FC<CardSelectorModalProps> = ({ deckType, onClose }) => {
  const state = useGameSelector((gameState) => ({
    language: gameState.language,
    difficulty: gameState.difficulty,
    hand: gameState.hand,
    regionalBlock: deckType === 'Regional' ? selectRegionalDrawBlock(gameState) : null,
  }), shallowEqual);
  const { dispatch } = useGameActions();
  const isZh = state.language === 'zh';
  const [search, setSearch] = React.useState('');
  
  const deck = useGameSelector(gameState => getDrawPool(gameState, deckType, true).cards, shallowEqual);
  const playableIds = useGameSelector(gameState => deck
    .filter(card => gameState.actionsLeft >= card.cost
      && (gameState.resources >= (card.resourceCost ?? 0) || regionalSponsors(gameState, card).length > 0)
      && gameState.armaments >= (card.armamentCost ?? 0)
      && (!card.condition || card.condition(gameState)))
    .map(card => card.id), shallowEqual);

  const filteredCards = deck.filter(c => {
    const title = (isZh && c.titleZh ? c.titleZh : c.title).toLowerCase();
    const desc = (isZh && c.descriptionZh ? c.descriptionZh : c.description).toLowerCase();
    const query = search.toLowerCase();
    return title.includes(query) || desc.includes(query);
  });

  const handleSelect = (cardId: string) => {
    dispatch({ type: 'DRAW_SPECIFIC_CARD', payload: { cardId, deckType } });
    onClose();
  };

  const deckName = isZh
    ? `${DECK_LABELS[deckType].zh}牌库`
    : `${deckType} Deck`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 backdrop-blur-sm p-4 md:p-8"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, y: 10 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 10 }}
        className="bg-paper text-ink border-print p-6 md:p-8 max-w-5xl w-full relative max-h-[85vh] overflow-y-auto flex flex-col gap-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center border-b-2 border-ink pb-4">
          <div>
            <h3 className="font-display text-3xl uppercase text-cnt-red leading-none">
              {isZh ? `自选卡牌: ${deckName}` : `Select Card: ${deckName}`}
            </h3>
            <p className="font-mono text-xs opacity-60 mt-1">
              {isZh 
                ? `拥有 ${deck.length} 张可用卡片。手牌槽当前: ${state.hand.length}/${state.difficulty === 'hard' ? 3 : 4}` 
                : `Contains ${deck.length} available cards. Current hand: ${state.hand.length}/${state.difficulty === 'hard' ? 3 : 4}`}
            </p>
          </div>
          <button 
            onClick={onClose}
            className="px-3 py-1 border border-ink hover:bg-ink hover:text-paper font-typewriter text-xs uppercase"
          >
            {isZh ? '关闭' : 'Close'}
          </button>
        </div>

        {/* Search Bar */}
        <div className="w-full">
          <input
            type="text"
            placeholder={isZh ? '搜索卡牌名称或描述...' : 'Search card name or details...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-ink/5 border border-ink p-3 font-mono text-sm focus:outline-none focus:ring-1 focus:ring-cnt-red"
          />
        </div>

        {/* Card Grid */}
        <div className="flex-1 overflow-y-auto min-h-[40vh] max-h-[55vh] pr-2">
          {filteredCards.length === 0 ? (
            <div className="flex items-center justify-center h-48 border border-dashed border-ink/20 font-mono text-sm opacity-60">
              {isZh ? '没有找到符合搜索条件的卡片' : 'No matching cards found'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredCards.map(card => {
                const isPlayableNow = playableIds.includes(card.id);
                const poster = getCardPoster(card);

                return (
                  <div
                    key={card.id}
                    className={cn(
                      "bg-paper p-4 border flex flex-col justify-between aspect-[2/3] relative shadow-sm transition-all hover:shadow-md",
                      CARD_PRINT_BORDERS[card.type],
                      state.hand.length >= (state.difficulty === 'hard' ? 3 : 4) && "opacity-75"
                    )}
                  >
                    <div className={poster ? "flex flex-1 flex-col" : undefined}>
                      {/* Cost and Type */}
                      <div className="flex justify-between items-center mb-2">
                        <span className={cn('font-typewriter text-[9px] uppercase tracking-wider px-1 py-0.5', cardLabelColors(card.type))}>
                          {isZh ? DECK_LABELS[card.type].zh : card.type}
                        </span>
                        <div className="text-right flex flex-col font-mono text-[10px]">
                          <span className="font-bold">{card.cost} AP</span>
                          {card.condition && (
                            <span className={cn(
                              "text-[8px] tracking-wide",
                              isPlayableNow ? "text-green-700" : "text-cnt-red"
                            )}>
                              {isPlayableNow ? (isZh ? '条件合规' : 'Playable') : (isZh ? '条件不满足' : 'Locked')}
                            </span>
                          )}
                        </div>
                      </div>

                      <CardBody
                        compact
                        poster={poster}
                        title={isZh && card.titleZh ? card.titleZh : card.title}
                        isZh={isZh}
                        description={isZh && card.descriptionZh ? card.descriptionZh : card.description}
                      />
                    </div>

                    {/* Choose Button */}
                    <button
                      disabled={Boolean(state.regionalBlock)}
                      onClick={() => handleSelect(card.id)}
                      className="mt-4 w-full py-1.5 bg-ink text-paper text-center font-typewriter text-[10px] uppercase tracking-widest hover:bg-cnt-red hover:text-paper transition-colors"
                    >
                      {isZh ? '选择抽取' : 'Select'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
