import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Film,
  Info,
  Radio,
  Square,
} from 'lucide-react';
import { CardType, ScenarioCard } from '../types/simulation';
import {
  claimSharedVideoElement,
  pauseSharedVideoIfOwned,
  playSharedVideoUnmuted,
  releaseSharedVideoElement,
} from '../utils/sharedVideo';

interface ScenarioCardViewProps {
  card: ScenarioCard;
  interactive?: boolean;
  checkedItemIds?: string[];
  onToggleChecklistItem?: (cardId: string, itemId: string) => void;
  onAcknowledge?: (cardId: string) => void;
  onCompleteObjective?: (cardId: string) => void;
  statusHint?: string;
  pauseMedia?: boolean;
  /** True when a higher-priority overlay covers this card so the overlay keeps ownership of the shared video element. */
  isOccluded?: boolean;
  /** Delays unmuted video start until the card's alert sound finishes playing. */
  waitForAlertSound?: boolean;
  /** Visual layout variant: default centered, prominent alert overlay, or side-by-side split pane. */
  variant?: 'default' | 'alert_overlay' | 'split';
  /** Optional subtle note showing additional queued alerts when this card is an alert. */
  queuedAlertsCount?: number;
}

export const CARD_TYPE_KICKER: Record<CardType, string> = {
  action: 'Action Objective',
  breaking_news: 'Breaking News',
  hazard: 'Weather Alert',
  informational: 'Information Alert',
};

function getCardAppearance(card: ScenarioCard) {
  if (card.type === 'action') {
    return {
      isAlert: false,
      surface: 'border-amber-500/45 bg-[#12141C]',
      kicker: 'text-amber-400',
      button:
        'bg-amber-500 text-slate-950 hover:bg-amber-400 focus-visible:ring-amber-300',
      headerRule: 'border-amber-500/20',
      Icon: CheckCircle2,
    };
  }
  if (card.type === 'breaking_news' || card.priority === 'critical') {
    return {
      isAlert: true,
      surface:
        'border-red-500/75 bg-[#170F14] shadow-[0_0_60px_rgba(239,68,68,0.22)]',
      kicker: 'text-red-400',
      button:
        'bg-red-500 text-white hover:bg-red-400 focus-visible:ring-red-300',
      headerRule: 'border-red-500/30',
      Icon: card.type === 'breaking_news' ? Radio : AlertTriangle,
    };
  }
  if (card.type === 'hazard') {
    return {
      isAlert: true,
      surface:
        'border-amber-500/70 bg-[#171316] shadow-[0_0_50px_rgba(245,158,11,0.16)]',
      kicker: 'text-amber-400',
      button:
        'bg-amber-500 text-slate-950 hover:bg-amber-400 focus-visible:ring-amber-300',
      headerRule: 'border-amber-500/30',
      Icon: AlertTriangle,
    };
  }
  return {
    isAlert: true,
    surface:
      'border-sky-500/60 bg-[#0E1622] shadow-[0_0_40px_rgba(14,165,233,0.14)]',
    kicker: 'text-sky-400',
    button:
      'bg-sky-400 text-slate-950 hover:bg-sky-300 focus-visible:ring-sky-300',
    headerRule: 'border-sky-500/25',
    Icon: Info,
  };
}

export const ScenarioCardView: React.FC<ScenarioCardViewProps> = ({
  card,
  interactive = false,
  checkedItemIds = [],
  onToggleChecklistItem,
  onAcknowledge,
  onCompleteObjective,
  statusHint,
  pauseMedia = false,
  isOccluded = false,
  waitForAlertSound = false,
  variant = 'default',
  queuedAlertsCount = 0,
}) => {
  const ownerId = useId();
  const [mediaError, setMediaError] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const needsGestureRetryRef = useRef(false);
  const videoEndedRef = useRef(false);

  const cardKey = `${card.id}_${card.mediaUrl ?? ''}`;

  useEffect(() => {
    setMediaError(false);
    setVideoEnded(false);
    videoEndedRef.current = false;
    needsGestureRetryRef.current = false;
  }, [card.id, card.mediaUrl, card.mediaType]);

  const attemptSharedPlay = useCallback(() => {
    if (card.mediaType !== 'video' || mediaError || !card.mediaUrl?.trim() || isOccluded) return;
    if (pauseMedia || waitForAlertSound) {
      pauseSharedVideoIfOwned(ownerId);
      return;
    }
    if (videoEndedRef.current) return;

    playSharedVideoUnmuted(
      ownerId,
      () => {
        needsGestureRetryRef.current = true;
      },
      () => {
        needsGestureRetryRef.current = false;
      }
    );
  }, [
    card.mediaType,
    card.mediaUrl,
    mediaError,
    isOccluded,
    pauseMedia,
    waitForAlertSound,
    ownerId,
  ]);

  // Mount and bind the persistent unlocked <video> element (enables iPadOS/iOS unmuted autoplay)
  useEffect(() => {
    if (card.mediaType !== 'video' || mediaError || !card.mediaUrl?.trim() || isOccluded) {
      releaseSharedVideoElement(ownerId);
      return;
    }

    const container = videoContainerRef.current;
    if (!container) return;

    const video = claimSharedVideoElement(ownerId, container, cardKey, card.mediaUrl);
    if (!video) return;

    const onReady = () => {
      attemptSharedPlay();
    };
    const onEnded = () => {
      videoEndedRef.current = true;
      needsGestureRetryRef.current = false;
      setVideoEnded(true);
    };
    const onPlay = () => {
      videoEndedRef.current = false;
      needsGestureRetryRef.current = false;
      setVideoEnded(false);
    };
    const onError = () => {
      setMediaError(true);
    };

    video.addEventListener('loadedmetadata', onReady);
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('ended', onEnded);
    video.addEventListener('play', onPlay);
    video.addEventListener('error', onError);

    attemptSharedPlay();

    return () => {
      video.removeEventListener('loadedmetadata', onReady);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('error', onError);
    };
  }, [card.mediaType, card.mediaUrl, cardKey, mediaError, isOccluded, ownerId, attemptSharedPlay]);

  // Release (park offscreen without destroying) the shared <video> element on unmount
  useEffect(() => {
    return () => {
      releaseSharedVideoElement(ownerId);
    };
  }, [ownerId]);

  // Silent retry on next touch/click/key only if browser strictly refused unmuted autoplay
  useEffect(() => {
    if (card.mediaType !== 'video' || mediaError || isOccluded) return;
    const onGesture = () => {
      if (!needsGestureRetryRef.current) return;
      attemptSharedPlay();
    };
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('touchstart', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture);
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('touchstart', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, [card.mediaType, mediaError, isOccluded, attemptSharedPlay]);

  const appearance = getCardAppearance(card);
  const KickerIcon = appearance.Icon;
  const isAction = card.type === 'action';
  const checklistItems = card.checklistItems ?? [];
  const hasChecklist = isAction && Boolean(card.checklistEnabled) && checklistItems.length > 0;
  const checkedCount = hasChecklist
    ? checklistItems.filter((item) => checkedItemIds.includes(item.id)).length
    : 0;
  const hasMedia = card.mediaType !== 'none' && Boolean(card.mediaUrl?.trim());
  const isStackedAlertMedia =
    hasMedia && (variant === 'alert_overlay' || variant === 'split');

  const maxWidthClass =
    variant === 'split'
      ? 'max-w-none h-full'
      : variant === 'alert_overlay'
      ? hasMedia
        ? 'max-w-3xl'
        : 'max-w-2xl'
      : hasMedia
      ? 'max-w-4xl'
      : 'max-w-2xl';

  const mediaBlock = hasMedia ? (
    <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-black">
      {card.mediaType === 'image' && !mediaError && (
        <img
          src={card.mediaUrl}
          alt={card.title}
          referrerPolicy="no-referrer"
          onError={() => setMediaError(true)}
          className="aspect-video w-full object-cover"
        />
      )}

      {card.mediaType === 'video' && !mediaError && (
        <>
          <div
            ref={videoContainerRef}
            className="aspect-video w-full bg-black overflow-hidden"
          />
          {videoEnded && appearance.isAlert && (
            <div className="border-t border-slate-800 bg-[#0D131D]/95 px-3 py-1.5 text-center text-xs font-medium text-slate-300">
              Video finished — click Acknowledge Alert to continue
            </div>
          )}
        </>
      )}

      {mediaError && (
        <div className="flex aspect-video w-full flex-col items-center justify-center gap-1.5 bg-[#0D131E] px-4 text-center">
          <Film className="h-6 w-6 text-slate-500" aria-hidden="true" />
          <p className="text-xs font-medium text-slate-400">
            Media unavailable — follow dispatch text
          </p>
        </div>
      )}
    </div>
  ) : null;

  return (
    <article
      className={`mx-auto flex w-full flex-col justify-between rounded-xl border p-6 sm:p-8 transition-colors ${maxWidthClass} ${
        appearance.surface
      } ${appearance.isAlert ? 'border-2' : 'border'}`}
    >
      <div
        className={
          hasMedia && !isStackedAlertMedia
            ? 'grid gap-7 md:grid-cols-12 md:items-center'
            : 'flex flex-col gap-5'
        }
      >
        {/* Prominent stacked media first for Alert Overlays & Split Panes */}
        {isStackedAlertMedia && mediaBlock}

        <div className={hasMedia && !isStackedAlertMedia ? 'md:col-span-7' : ''}>
          {/* Unboxed category kicker */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 border-b pb-3 ${appearance.headerRule}`}
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold tracking-wider uppercase">
              <KickerIcon className={`h-4 w-4 shrink-0 ${appearance.kicker}`} aria-hidden="true" />
              <span className={appearance.kicker}>
                {CARD_TYPE_KICKER[card.type]}
              </span>
              {statusHint && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-300 font-medium normal-case tracking-normal">
                    {statusHint}
                  </span>
                </>
              )}
            </div>

            {hasChecklist && (
              <span className="font-mono-tabular text-xs sm:text-sm font-medium text-slate-300">
                {checkedCount}/{checklistItems.length} checked
              </span>
            )}

            {appearance.isAlert && queuedAlertsCount > 0 && (
              <span className="font-mono-tabular text-xs font-semibold uppercase tracking-wider text-red-300">
                +{queuedAlertsCount} more pending
              </span>
            )}
          </div>

          {/* Concise Title */}
          <h2
            className={`mt-3 font-display font-bold tracking-tight text-white text-balance ${
              appearance.isAlert && variant !== 'split'
                ? 'text-3xl sm:text-4xl'
                : 'text-2xl sm:text-3xl'
            }`}
          >
            {card.title || 'Untitled Scenario'}
          </h2>

          {/* Single brief supporting sentence */}
          <p className="mt-2 text-base sm:text-lg leading-relaxed text-slate-200">
            {card.description || 'Follow facilitator instructions.'}
          </p>

          {/* Optional Interactive Checklist for Action Cards */}
          {hasChecklist && (
            <ul className="mt-5 divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#0B0F17]">
              {checklistItems.map((item) => {
                const isChecked = checkedItemIds.includes(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!interactive}
                      onClick={() => onToggleChecklistItem?.(card.id, item.id)}
                      className={`flex min-h-[44px] w-full items-center gap-3.5 px-4 py-2.5 text-left transition-colors ${
                        interactive ? 'hover:bg-slate-800/40 cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      {isChecked ? (
                        <CheckSquare
                          className="h-5 w-5 shrink-0 text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <Square
                          className="h-5 w-5 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`text-base transition-colors ${
                          isChecked ? 'text-slate-400 line-through' : 'text-slate-100 font-medium'
                        }`}
                      >
                        {item.text}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Primary Button */}
          {interactive && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {isAction ? (
                <button
                  type="button"
                  onClick={() => onCompleteObjective?.(card.id)}
                  className={`inline-flex min-h-[48px] items-center justify-center rounded-lg px-7 py-3 text-sm sm:text-base font-semibold tracking-wide uppercase transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 ${appearance.button}`}
                >
                  Complete Objective
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAcknowledge?.(card.id)}
                  className={`inline-flex min-h-[48px] items-center justify-center rounded-lg px-8 py-3 text-sm sm:text-base font-bold tracking-wide uppercase transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 ${appearance.button}`}
                >
                  Acknowledge Alert
                </button>
              )}
            </div>
          )}
        </div>

        {/* Side-by-side media for default layout */}
        {hasMedia && !isStackedAlertMedia && (
          <div className="md:col-span-5">{mediaBlock}</div>
        )}
      </div>
    </article>
  );
};
