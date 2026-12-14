import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Columns2,
  Copy,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  MonitorPlay,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  derivePriorityFromType,
  getDefaultSoundForCard,
  PRESET_MEDIA_ASSETS,
  SOUND_PROFILE_OPTIONS,
} from '../data/defaultScenarios';
import {
  AlertPresentationMode,
  CardSoundConfig,
  CardType,
  ChecklistItem,
  MediaType,
  ObjectiveStatus,
  ScenarioCard,
  SimulationConfig,
  SimulationRuntime,
  SoundProfileId,
} from '../types/simulation';
import { playNotificationSound, unlockAudioContext } from '../utils/audio';
import { AlertQueueState, ObjectiveSequenceState } from '../utils/sequencing';
import {
  createId,
  formatMMSS,
  getEffectiveUrgencyThresholds,
  parseMMSS,
} from '../utils/time';
import { CARD_TYPE_KICKER, ScenarioCardView } from './ScenarioCardView';

interface AdminDashboardProps {
  config: SimulationConfig;
  runtime: SimulationRuntime;
  remainingSeconds: number;
  progressPercent: number;
  objectiveSequence: ObjectiveSequenceState;
  alertQueue: AlertQueueState;
  onUpdateConfig: (updater: SimulationConfig | ((prev: SimulationConfig) => SimulationConfig)) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onToggleGlobalMute: () => void;
  onSetAlertPresentationMode: (mode: AlertPresentationMode) => void;
  onAddCard: (card: Omit<ScenarioCard, 'id'>) => string;
  onUpdateCard: (cardId: string, patch: Partial<ScenarioCard>) => void;
  onDuplicateCard: (cardId: string) => string;
  onDeleteCard: (cardId: string) => void;
  onMoveCard: (cardId: string, direction: 'up' | 'down') => void;
  onSortByTimeline: () => void;
  onRestoreDefaults: () => void;
  onOpenParticipantView: () => void;
}

type AdminTab = 'builder' | 'stages';
type EditorPaneMode = 'edit' | 'preview';
type ListFilterMode = 'all' | 'objectives' | 'alerts';

const CARD_TYPE_OPTIONS: { value: CardType; label: string; group: 'objective' | 'alert' }[] = [
  { value: 'action', label: 'Action Objective', group: 'objective' },
  { value: 'hazard', label: 'Weather Alert', group: 'alert' },
  { value: 'breaking_news', label: 'Breaking News', group: 'alert' },
  { value: 'informational', label: 'Information Alert', group: 'alert' },
];

const OBJECTIVE_STATUS_BADGE: Record<ObjectiveStatus, { label: string; className: string }> = {
  completed: { label: 'Completed', className: 'text-emerald-400' },
  active: { label: 'Active', className: 'text-amber-300' },
  pending: { label: 'Pending (Waiting)', className: 'text-orange-400' },
  awaiting: { label: 'Awaiting', className: 'text-slate-500' },
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  config,
  runtime,
  remainingSeconds,
  progressPercent,
  objectiveSequence,
  alertQueue,
  onUpdateConfig,
  onStart,
  onPause,
  onResume,
  onReset,
  onToggleGlobalMute,
  onSetAlertPresentationMode,
  onAddCard,
  onUpdateCard,
  onDuplicateCard,
  onDeleteCard,
  onMoveCard,
  onSortByTimeline,
  onRestoreDefaults,
  onOpenParticipantView,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('builder');
  const [listFilter, setListFilter] = useState<ListFilterMode>('all');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(
    () => config.cards[0]?.id ?? null
  );
  const [paneMode, setPaneMode] = useState<EditorPaneMode>('edit');
  const [timestampInput, setTimestampInput] = useState<string>('');
  const [timestampError, setTimestampError] = useState<string>('');
  const [durationInput, setDurationInput] = useState<string>(() =>
    formatMMSS(config.totalDurationSeconds)
  );
  const [durationError, setDurationError] = useState<string>('');
  const [newChecklistText, setNewChecklistText] = useState<string>('');
  const [previewCheckedIds, setPreviewCheckedIds] = useState<string[]>([]);
  const [confirmRestore, setConfirmRestore] = useState(false);

  const isMuted = Boolean(config.globalMute);
  const presentationMode: AlertPresentationMode =
    config.alertPresentationMode === 'split' ? 'split' : 'overlay';

  const objectiveMetaById = useMemo(() => {
    const map = new Map<string, { sequenceNumber: number; status: ObjectiveStatus }>();
    for (const entry of objectiveSequence.orderedObjectives) {
      map.set(entry.card.id, {
        sequenceNumber: entry.sequenceNumber,
        status: entry.status,
      });
    }
    return map;
  }, [objectiveSequence.orderedObjectives]);

  const selectedCard = useMemo(
    () => config.cards.find((c) => c.id === selectedCardId) ?? config.cards[0] ?? null,
    [config.cards, selectedCardId]
  );

  useEffect(() => {
    if (selectedCard) {
      setTimestampInput(formatMMSS(selectedCard.triggerRemainingSeconds));
      setTimestampError('');
      setPreviewCheckedIds([]);
      setNewChecklistText('');
    }
  }, [selectedCard?.id, selectedCard?.triggerRemainingSeconds]);

  useEffect(() => {
    setDurationInput(formatMMSS(config.totalDurationSeconds));
  }, [config.totalDurationSeconds]);

  const handleCreateNewCard = (initialType: CardType = 'action') => {
    const fallbackRemaining = selectedCard
      ? Math.max(0, selectedCard.triggerRemainingSeconds - 15)
      : Math.floor(config.totalDurationSeconds / 2);

    const priority = derivePriorityFromType(initialType);
    const newId = onAddCard({
      triggerRemainingSeconds: Math.min(config.totalDurationSeconds, fallbackRemaining),
      type: initialType,
      title: initialType === 'action' ? 'New Action Objective' : 'New Weather Alert',
      description:
        initialType === 'action'
          ? 'Short description of the physical task to complete.'
          : 'Concise emergency warning for participants.',
      priority,
      mediaType: 'none',
      mediaUrl: '',
      checklistEnabled: false,
      checklistItems: [],
      autoCompleteOnAllChecked: false,
      sound: getDefaultSoundForCard(initialType, priority),
    });
    setSelectedCardId(newId);
    setPaneMode('edit');
  };

  const handleTimestampCommit = (raw: string) => {
    setTimestampInput(raw);
    if (!selectedCard) return;
    const parsed = parseMMSS(raw);
    if (parsed === null) {
      setTimestampError('Use MM:SS format (e.g., 01:30).');
      return;
    }
    if (parsed > config.totalDurationSeconds) {
      setTimestampError(
        `Must be at or under ${formatMMSS(config.totalDurationSeconds)}.`
      );
      return;
    }
    setTimestampError('');
    onUpdateCard(selectedCard.id, { triggerRemainingSeconds: parsed });
  };

  const handleStepTimestamp = (deltaSeconds: number) => {
    if (!selectedCard) return;
    const next = Math.max(
      0,
      Math.min(config.totalDurationSeconds, selectedCard.triggerRemainingSeconds + deltaSeconds)
    );
    onUpdateCard(selectedCard.id, { triggerRemainingSeconds: next });
    setTimestampInput(formatMMSS(next));
    setTimestampError('');
  };

  const handleDurationCommit = (raw: string) => {
    setDurationInput(raw);
    const parsed = parseMMSS(raw);
    if (parsed === null || parsed < 10 || parsed > 3600) {
      setDurationError('Enter 00:10 to 60:00 (MM:SS).');
      return;
    }
    setDurationError('');
    onUpdateConfig((prev) => ({
      ...prev,
      totalDurationSeconds: parsed,
    }));
  };

  const handleMediaFileUpload = (e: React.ChangeEvent<HTMLInputElement>, mediaType: MediaType) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCard) return;

    if (mediaType === 'image') {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          onUpdateCard(selectedCard.id, {
            mediaType: 'image',
            mediaUrl: reader.result,
          });
        }
      };
      reader.readAsDataURL(file);
    } else if (mediaType === 'video') {
      const objectUrl = URL.createObjectURL(file);
      onUpdateCard(selectedCard.id, {
        mediaType: 'video',
        mediaUrl: objectUrl,
      });
    }
    e.target.value = '';
  };

  const getEffectiveSound = (card: ScenarioCard): CardSoundConfig =>
    card.sound ?? getDefaultSoundForCard(card.type, card.priority);

  const handleUpdateSound = (patch: Partial<CardSoundConfig>) => {
    if (!selectedCard) return;
    const current = getEffectiveSound(selectedCard);
    onUpdateCard(selectedCard.id, {
      sound: { ...current, ...patch },
    });
  };

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCard) return;
    const objectUrl = URL.createObjectURL(file);
    handleUpdateSound({
      enabled: true,
      profile: 'custom',
      customUrl: objectUrl,
      customName: file.name,
    });
    e.target.value = '';
  };

  const handlePreviewSound = () => {
    if (!selectedCard) return;
    void unlockAudioContext();
    void playNotificationSound(getEffectiveSound(selectedCard), { force: true });
  };

  // Checklist editor helpers
  const handleAddChecklistItem = () => {
    if (!selectedCard) return;
    const trimmed = newChecklistText.trim();
    if (!trimmed) return;
    const items = selectedCard.checklistItems ?? [];
    onUpdateCard(selectedCard.id, {
      checklistEnabled: true,
      checklistItems: [...items, { id: createId('item'), text: trimmed }],
    });
    setNewChecklistText('');
  };

  const handleUpdateChecklistItem = (itemId: string, text: string) => {
    if (!selectedCard) return;
    const items = selectedCard.checklistItems ?? [];
    onUpdateCard(selectedCard.id, {
      checklistItems: items.map((item) => (item.id === itemId ? { ...item, text } : item)),
    });
  };

  const handleMoveChecklistItem = (itemId: string, direction: 'up' | 'down') => {
    if (!selectedCard) return;
    const items = [...(selectedCard.checklistItems ?? [])];
    const index = items.findIndex((i) => i.id === itemId);
    if (index === -1) return;
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= items.length) return;
    const [removed] = items.splice(index, 1);
    items.splice(target, 0, removed);
    onUpdateCard(selectedCard.id, { checklistItems: items });
  };

  const handleDeleteChecklistItem = (itemId: string) => {
    if (!selectedCard) return;
    const items = (selectedCard.checklistItems ?? []).filter((i) => i.id !== itemId);
    onUpdateCard(selectedCard.id, { checklistItems: items });
  };

  const sortedTimelineCards = useMemo(
    () => [...config.cards].sort((a, b) => b.triggerRemainingSeconds - a.triggerRemainingSeconds),
    [config.cards]
  );

  const alertCardsCount = useMemo(
    () => config.cards.filter((c) => c.type !== 'action').length,
    [config.cards]
  );

  const visibleListCards = useMemo(() => {
    if (listFilter === 'objectives') {
      return objectiveSequence.orderedObjectives.map((entry) => entry.card);
    }
    if (listFilter === 'alerts') {
      return sortedTimelineCards.filter((c) => c.type !== 'action');
    }
    return config.cards;
  }, [listFilter, objectiveSequence.orderedObjectives, sortedTimelineCards, config.cards]);

  return (
    <div className="min-h-screen bg-[#090D14] text-slate-100">
      {/* Top Bar: 3 clean zones */}
      <header className="border-b border-slate-800/90 bg-[#0D131D]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            Storm Operations
          </span>

          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('builder')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'builder'
                  ? 'border-amber-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Scenario Builder
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stages')}
              className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'stages'
                  ? 'border-amber-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Flood Stages
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenParticipantView}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              <MonitorPlay className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Participant Display</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-6 py-6">
        {activeTab === 'builder' && (
          <div className="space-y-6">
            {/* Duration + Live Simulation Controls */}
            <section className="flex flex-wrap items-center justify-between gap-6 rounded-xl border border-slate-800 bg-[#0F1520] px-5 py-4">
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <label
                    htmlFor="sim-duration"
                    className="block text-xs font-medium text-slate-400"
                  >
                    1. Simulation Duration
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      id="sim-duration"
                      type="text"
                      value={durationInput}
                      onChange={(e) => handleDurationCommit(e.target.value)}
                      className="font-mono-tabular w-24 rounded-md border border-slate-700 bg-[#090D14] px-2.5 py-1.5 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
                    />
                    {[120, 150, 180, 210].map((secs) => (
                      <button
                        key={secs}
                        type="button"
                        onClick={() => handleDurationCommit(formatMMSS(secs))}
                        className={`rounded-md border px-2.5 py-1.5 font-mono-tabular text-xs transition-colors ${
                          config.totalDurationSeconds === secs
                            ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                            : 'border-slate-700 bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {formatMMSS(secs)}
                      </button>
                    ))}
                  </div>
                  {durationError && (
                    <p className="mt-1 text-xs text-red-400">{durationError}</p>
                  )}
                </div>

                <div className="hidden h-10 w-px bg-slate-800 sm:block" aria-hidden="true" />

                <div>
                  <div className="text-xs font-medium text-slate-400">Live Clock</div>
                  <div className="mt-0.5 flex items-baseline gap-2.5">
                    <span className="font-mono-tabular text-2xl font-bold text-white">
                      {formatMMSS(remainingSeconds)}
                    </span>
                    <span className="text-xs text-slate-400 capitalize">{runtime.status}</span>
                  </div>
                </div>

                {runtime.status !== 'idle' && (
                  <>
                    <div className="hidden h-10 w-px bg-slate-800 md:block" aria-hidden="true" />
                    <div className="text-xs">
                      <div className="font-medium text-slate-400">Progress</div>
                      <div className="mt-1 flex items-center gap-3 font-mono-tabular">
                        <span className="text-amber-300">
                          {objectiveSequence.completedCount}/{objectiveSequence.totalCount} objectives
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={
                            alertQueue.unacknowledgedAlerts.length > 0
                              ? 'text-red-400'
                              : 'text-slate-400'
                          }
                        >
                          {alertQueue.unacknowledgedAlerts.length} active alert
                          {alertQueue.unacknowledgedAlerts.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onToggleGlobalMute}
                  title={isMuted ? 'Global audio muted' : 'Global audio enabled'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isMuted
                      ? 'border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                      : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {isMuted ? (
                    <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{isMuted ? 'Muted' : 'Audio On'}</span>
                </button>

                {runtime.status === 'idle' && (
                  <button
                    type="button"
                    onClick={onStart}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Start Simulation</span>
                  </button>
                )}
                {runtime.status === 'running' && (
                  <button
                    type="button"
                    onClick={onPause}
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                )}
                {runtime.status === 'paused' && (
                  <button
                    type="button"
                    onClick={onResume}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                )}
                {runtime.status === 'completed' && (
                  <button
                    type="button"
                    onClick={onStart}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Restart</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReset}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </section>

            {/* Timeline Bar Overview */}
            <div className="rounded-xl border border-slate-800 bg-[#0F1520] px-5 py-4">
              <div className="relative h-6 w-full rounded border border-slate-800 bg-[#090D14]">
                <div
                  className="absolute inset-y-0 left-0 bg-amber-500/15"
                  style={{ width: `${progressPercent}%` }}
                />
                {sortedTimelineCards.map((card) => {
                  const clampedRem = Math.min(
                    config.totalDurationSeconds,
                    Math.max(0, card.triggerRemainingSeconds)
                  );
                  const elapsedRatio =
                    config.totalDurationSeconds > 0
                      ? ((config.totalDurationSeconds - clampedRem) / config.totalDurationSeconds) *
                        100
                      : 0;
                  const isSelected = selectedCard?.id === card.id;

                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setSelectedCardId(card.id)}
                      title={`${formatMMSS(card.triggerRemainingSeconds)} — ${card.title}`}
                      style={{ left: `${Math.min(98, Math.max(2, elapsedRatio))}%` }}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-3.5 w-2 rounded-sm transition-transform ${
                        isSelected
                          ? 'scale-125 bg-amber-400 ring-1 ring-white z-10'
                          : card.type === 'action'
                          ? 'bg-amber-400/70 hover:bg-amber-300'
                          : 'bg-red-400/75 hover:bg-red-300'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-slate-500">
                <span>Start ({formatMMSS(config.totalDurationSeconds)})</span>
                <span>End (00:00)</span>
              </div>
            </div>

            {/* Two-Column Scenario List + Simplified Editor */}
            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              {/* Left: Scheduled Cards with Objective Sequence vs Alert Schedule views */}
              <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0F1520]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
                  <h2 className="font-display text-sm font-semibold text-white">
                    2. Scenario Timeline ({config.cards.length})
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onSortByTimeline}
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Sort
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCreateNewCard(listFilter === 'alerts' ? 'hazard' : 'action')
                      }
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-white transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{listFilter === 'alerts' ? 'Add Alert' : 'Add Card'}</span>
                    </button>
                  </div>
                </div>

                {/* Clear Filter Between Full Timeline, Strict Objective Sequence, and Alert Schedule */}
                <div className="flex items-center gap-1 border-b border-slate-800/80 bg-[#0B1019]/70 px-4 py-2">
                  {(
                    [
                      { id: 'all', label: `All (${config.cards.length})` },
                      {
                        id: 'objectives',
                        label: `Objectives (${objectiveSequence.totalCount})`,
                      },
                      { id: 'alerts', label: `Alerts (${alertCardsCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setListFilter(tab.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        listFilter === tab.id
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {listFilter === 'objectives' && (
                  <div className="border-b border-slate-800/80 bg-amber-500/5 px-4 py-2 text-[11px] leading-relaxed text-amber-200/85">
                    Objectives run strictly in order (#1 → #{objectiveSequence.totalCount}). If an
                    earlier objective is incomplete when the next one&apos;s timestamp passes, the
                    later objective stays Pending until the earlier one is completed.
                  </div>
                )}

                {listFilter === 'alerts' && (
                  <div className="border-b border-slate-800/80 bg-red-500/5 px-4 py-2 text-[11px] leading-relaxed text-red-200/85">
                    Emergency alerts take highest priority, interrupt active objectives without
                    losing checklist progress, and queue chronologically until acknowledged.
                  </div>
                )}

                {visibleListCards.length === 0 ? (
                  <div className="px-6 py-10 text-center">
                    <p className="text-sm text-slate-400">
                      {listFilter === 'objectives'
                        ? 'No action objectives scheduled.'
                        : listFilter === 'alerts'
                        ? 'No emergency alerts scheduled.'
                        : 'No cards scheduled.'}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        handleCreateNewCard(listFilter === 'alerts' ? 'hazard' : 'action')
                      }
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {listFilter === 'alerts' ? 'Add First Alert' : 'Add First Card'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-800/80">
                    {visibleListCards.map((card) => {
                      const rawIndex = config.cards.findIndex((c) => c.id === card.id);
                      const isSelected = selectedCard?.id === card.id;
                      const checklistCount =
                        card.type === 'action' && card.checklistEnabled
                          ? card.checklistItems?.length ?? 0
                          : 0;
                      const objMeta = objectiveMetaById.get(card.id);
                      const isAlertAcked =
                        card.type !== 'action' && runtime.acknowledgedAlertIds.includes(card.id);
                      const isAlertActive =
                        card.type !== 'action' && alertQueue.activeAlert?.id === card.id;
                      const isAlertQueued =
                        card.type !== 'action' &&
                        !isAlertActive &&
                        alertQueue.unacknowledgedAlerts.some((a) => a.id === card.id);
                      const soundEnabled = getEffectiveSound(card).enabled;

                      return (
                        <li
                          key={card.id}
                          className={isSelected ? 'bg-[#172030]' : 'hover:bg-[#131A27]'}
                        >
                          <div className="flex items-center justify-between gap-3 px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedCardId(card.id)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <span className="font-mono-tabular font-semibold text-amber-400">
                                  {formatMMSS(card.triggerRemainingSeconds)}
                                </span>
                                <span className="text-slate-600" aria-hidden="true">
                                  ·
                                </span>
                                <span
                                  className={
                                    card.type === 'action'
                                      ? 'font-medium text-amber-300'
                                      : card.type === 'breaking_news'
                                      ? 'font-semibold text-red-400'
                                      : card.type === 'hazard'
                                      ? 'font-semibold text-amber-400'
                                      : 'font-medium text-sky-400'
                                  }
                                >
                                  {objMeta
                                    ? `Objective #${objMeta.sequenceNumber}`
                                    : CARD_TYPE_KICKER[card.type]}
                                </span>
                                {checklistCount > 0 && (
                                  <>
                                    <span className="text-slate-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="font-mono-tabular text-slate-400">
                                      {checklistCount} steps
                                    </span>
                                  </>
                                )}
                                {soundEnabled && (
                                  <Bell
                                    className="h-3 w-3 text-slate-500"
                                    aria-label="Notification sound enabled"
                                  />
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-medium text-white">
                                  {card.title}
                                </span>
                                {runtime.status !== 'idle' && objMeta && (
                                  <span
                                    className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                                      OBJECTIVE_STATUS_BADGE[objMeta.status].className
                                    }`}
                                  >
                                    {OBJECTIVE_STATUS_BADGE[objMeta.status].label}
                                  </span>
                                )}
                                {runtime.status !== 'idle' && card.type !== 'action' && (
                                  <span
                                    className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                                      isAlertAcked
                                        ? 'text-emerald-400'
                                        : isAlertActive
                                        ? 'text-red-400'
                                        : isAlertQueued
                                        ? 'text-orange-400'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {isAlertAcked
                                      ? 'Acknowledged'
                                      : isAlertActive
                                      ? 'Active'
                                      : isAlertQueued
                                      ? 'Queued'
                                      : 'Scheduled'}
                                  </span>
                                )}
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onMoveCard(card.id, 'up')}
                                disabled={rawIndex <= 0}
                                aria-label="Move up"
                                className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onMoveCard(card.id, 'down')}
                                disabled={rawIndex === config.cards.length - 1}
                                aria-label="Move down"
                                className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const dup = onDuplicateCard(card.id);
                                  if (dup) setSelectedCardId(dup);
                                }}
                                aria-label="Duplicate card"
                                className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteCard(card.id);
                                  if (selectedCardId === card.id) setSelectedCardId(null);
                                }}
                                aria-label="Delete card"
                                className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Right: Card Editor & Interactive Participant Preview */}
              <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0F1520]">
                {selectedCard ? (
                  <>
                    <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-3.5">
                      <h2 className="font-display text-sm font-semibold text-white">
                        {paneMode === 'edit' ? '3. Edit Card' : '4. Participant Preview'}
                      </h2>

                      <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090D14] p-1">
                        <button
                          type="button"
                          onClick={() => setPaneMode('edit')}
                          className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                            paneMode === 'edit'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaneMode('preview')}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                            paneMode === 'preview'
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Preview</span>
                        </button>
                      </div>
                    </div>

                    {paneMode === 'preview' ? (
                      <div className="rounded-b-xl bg-[#090D14]/70 p-6">
                        <ScenarioCardView
                          card={selectedCard}
                          interactive
                          checkedItemIds={previewCheckedIds}
                          onToggleChecklistItem={(_, itemId) =>
                            setPreviewCheckedIds((prev) =>
                              prev.includes(itemId)
                                ? prev.filter((id) => id !== itemId)
                                : [...prev, itemId]
                            )
                          }
                          onAcknowledge={() => setPreviewCheckedIds([])}
                          onCompleteObjective={() => setPreviewCheckedIds([])}
                        />
                      </div>
                    ) : (
                      <div className="space-y-5 p-6">
                        {/* Card Type + Timestamp */}
                        <div className="grid gap-5 sm:grid-cols-12">
                          <div className="sm:col-span-7">
                            <label className="block text-xs font-medium text-slate-300">
                              Card Type
                            </label>
                            <div className="mt-1.5 grid grid-cols-2 gap-2">
                              {CARD_TYPE_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    const nextPriority = derivePriorityFromType(opt.value);
                                    const existingSound = selectedCard.sound;
                                    const shouldUpdateSound =
                                      !existingSound || existingSound.profile !== 'custom';
                                    onUpdateCard(selectedCard.id, {
                                      type: opt.value,
                                      priority: nextPriority,
                                      sound: shouldUpdateSound
                                        ? {
                                            ...getDefaultSoundForCard(opt.value, nextPriority),
                                            enabled: existingSound?.enabled ?? true,
                                            volume: existingSound?.volume ?? getDefaultSoundForCard(opt.value, nextPriority).volume,
                                          }
                                        : existingSound,
                                    });
                                  }}
                                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                                    selectedCard.type === opt.value
                                      ? opt.group === 'alert'
                                        ? 'border-red-400 bg-red-500/15 text-white'
                                        : 'border-amber-400 bg-amber-500/15 text-white'
                                      : 'border-slate-700 bg-[#090D14] text-slate-300 hover:border-slate-600'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span>{opt.label}</span>
                                    <span className="text-[10px] uppercase tracking-wider text-slate-500">
                                      {opt.group === 'alert' ? 'Alert' : 'Task'}
                                    </span>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="sm:col-span-5">
                            <label
                              htmlFor="card-timestamp"
                              className="block text-xs font-medium text-slate-300"
                            >
                              Display Timestamp (MM:SS left)
                            </label>
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <input
                                id="card-timestamp"
                                type="text"
                                value={timestampInput}
                                onChange={(e) => handleTimestampCommit(e.target.value)}
                                className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090D14] px-3 py-2 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleStepTimestamp(-5)}
                                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 font-mono-tabular text-xs text-slate-300 hover:bg-slate-700"
                              >
                                -5s
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStepTimestamp(5)}
                                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 font-mono-tabular text-xs text-slate-300 hover:bg-slate-700"
                              >
                                +5s
                              </button>
                            </div>
                            {timestampError && (
                              <p className="mt-1 text-xs text-red-400">{timestampError}</p>
                            )}
                          </div>
                        </div>

                        {/* Short Title */}
                        <div>
                          <div className="flex items-baseline justify-between">
                            <label
                              htmlFor="card-title"
                              className="block text-xs font-medium text-slate-300"
                            >
                              Short Title
                            </label>
                            <span className="text-[11px] text-slate-500">2–6 words</span>
                          </div>
                          <input
                            id="card-title"
                            type="text"
                            value={selectedCard.title}
                            onChange={(e) =>
                              onUpdateCard(selectedCard.id, { title: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                          />
                        </div>

                        {/* Short Description */}
                        <div>
                          <div className="flex items-baseline justify-between">
                            <label
                              htmlFor="card-description"
                              className="block text-xs font-medium text-slate-300"
                            >
                              Short Description
                            </label>
                            <span className="text-[11px] text-slate-500">5–15 words</span>
                          </div>
                          <textarea
                            id="card-description"
                            rows={2}
                            value={selectedCard.description}
                            onChange={(e) =>
                              onUpdateCard(selectedCard.id, { description: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                          />
                        </div>

                        {/* Action Card Checklist Configuration */}
                        {selectedCard.type === 'action' && (
                          <div className="border-t border-slate-800 pt-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs font-medium text-slate-300">
                                  Action Completion Mode
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Single button or multi-step interactive checklist
                                </div>
                              </div>

                              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090D14] p-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCard(selectedCard.id, { checklistEnabled: false })
                                  }
                                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                                    !selectedCard.checklistEnabled
                                      ? 'bg-slate-800 text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Single Action
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const existing: ChecklistItem[] =
                                      selectedCard.checklistItems ?? [];
                                    onUpdateCard(selectedCard.id, {
                                      checklistEnabled: true,
                                      checklistItems:
                                        existing.length > 0
                                          ? existing
                                          : [{ id: createId('item'), text: 'First step' }],
                                    });
                                  }}
                                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                                    selectedCard.checklistEnabled
                                      ? 'bg-slate-800 text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  Checklist
                                </button>
                              </div>
                            </div>

                            {selectedCard.checklistEnabled && (
                              <div className="mt-3 space-y-3 rounded-lg border border-slate-800 bg-[#0B1019] p-4">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-medium text-slate-300">
                                    Checklist Items ({selectedCard.checklistItems?.length ?? 0})
                                  </span>
                                  <span className="text-[11px] text-slate-500">1–5 words each</span>
                                </div>

                                {(selectedCard.checklistItems ?? []).length > 0 && (
                                  <ul className="space-y-2">
                                    {(selectedCard.checklistItems ?? []).map((item, idx, arr) => (
                                      <li key={item.id} className="flex items-center gap-1.5">
                                        <input
                                          type="text"
                                          value={item.text}
                                          onChange={(e) =>
                                            handleUpdateChecklistItem(item.id, e.target.value)
                                          }
                                          placeholder="Checklist item"
                                          className="flex-1 rounded-md border border-slate-700 bg-[#090D14] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleMoveChecklistItem(item.id, 'up')}
                                          disabled={idx === 0}
                                          aria-label="Move item up"
                                          className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                                        >
                                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleMoveChecklistItem(item.id, 'down')}
                                          disabled={idx === arr.length - 1}
                                          aria-label="Move item down"
                                          className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                                        >
                                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteChecklistItem(item.id)}
                                          aria-label="Remove item"
                                          className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                      </li>
                                    ))}
                                  </ul>
                                )}

                                {/* Add Checklist Item */}
                                <div className="flex items-center gap-2 pt-1">
                                  <input
                                    type="text"
                                    value={newChecklistText}
                                    onChange={(e) => setNewChecklistText(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddChecklistItem();
                                      }
                                    }}
                                    placeholder="Add checklist item (e.g., Drinking water)..."
                                    className="flex-1 rounded-md border border-slate-700 bg-[#090D14] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleAddChecklistItem}
                                    className="inline-flex items-center gap-1 rounded-md bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
                                  >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Add</span>
                                  </button>
                                </div>

                                <label className="flex items-center gap-2.5 pt-1 text-xs text-slate-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(selectedCard.autoCompleteOnAllChecked)}
                                    onChange={(e) =>
                                      onUpdateCard(selectedCard.id, {
                                        autoCompleteOnAllChecked: e.target.checked,
                                      })
                                    }
                                    className="h-4 w-4 rounded border-slate-600 bg-[#090D14] accent-amber-500"
                                  />
                                  <span>
                                    Auto-complete objective when all checklist items are checked
                                  </span>
                                </label>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Optional Media Attachment */}
                        <div className="border-t border-slate-800 pt-4">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs font-medium text-slate-300">
                              Optional Media
                            </span>
                            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090D14] p-1">
                              {(['none', 'image', 'video'] as MediaType[]).map((type) => (
                                <button
                                  key={type}
                                  type="button"
                                  onClick={() => {
                                    const currentUrl = selectedCard.mediaUrl || '';
                                    const isLikelyImageUrl =
                                      currentUrl.startsWith('data:image/') ||
                                      /\.(jpe?g|png|gif|webp)(\?.*)?$/i.test(currentUrl);
                                    onUpdateCard(selectedCard.id, {
                                      mediaType: type,
                                      mediaUrl:
                                        type === 'none' || (type === 'video' && isLikelyImageUrl)
                                          ? ''
                                          : currentUrl,
                                    });
                                  }}
                                  className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                                    selectedCard.mediaType === type
                                      ? 'bg-slate-800 text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {type}
                                </button>
                              ))}
                            </div>
                          </div>

                          {selectedCard.mediaType !== 'none' && (
                            <div className="mt-3 space-y-3 rounded-lg border border-slate-800 bg-[#0B1019] p-3.5">
                              {selectedCard.mediaType === 'image' && (
                                <div className="flex flex-wrap gap-2">
                                  {PRESET_MEDIA_ASSETS.map((asset) => (
                                    <button
                                      key={asset.id}
                                      type="button"
                                      onClick={() =>
                                        onUpdateCard(selectedCard.id, {
                                          mediaType: 'image',
                                          mediaUrl: asset.url,
                                        })
                                      }
                                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                        selectedCard.mediaUrl === asset.url
                                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                                          : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                                      }`}
                                    >
                                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>{asset.label}</span>
                                    </button>
                                  ))}
                                </div>
                              )}

                              <div className="flex flex-wrap gap-2">
                                <input
                                  type="text"
                                  value={selectedCard.mediaUrl || ''}
                                  placeholder={
                                    selectedCard.mediaType === 'video'
                                      ? 'Paste video URL or upload a file'
                                      : 'Select a preset, paste image URL, or upload'
                                  }
                                  onChange={(e) =>
                                    onUpdateCard(selectedCard.id, { mediaUrl: e.target.value })
                                  }
                                  className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-[#090D14] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                                />
                                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
                                  {selectedCard.mediaType === 'video' ? (
                                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                  <span>Upload</span>
                                  <input
                                    type="file"
                                    accept={
                                      selectedCard.mediaType === 'video' ? 'video/*' : 'image/*'
                                    }
                                    onChange={(e) =>
                                      handleMediaFileUpload(e, selectedCard.mediaType)
                                    }
                                    className="hidden"
                                  />
                                </label>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Notification Sound Configuration */}
                        {(() => {
                          const sound = getEffectiveSound(selectedCard);
                          return (
                            <div className="border-t border-slate-800 pt-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <span className="text-xs font-medium text-slate-300">
                                    Notification Sound
                                  </span>
                                  <div className="text-[11px] text-slate-500">
                                    Plays once when this card first triggers
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={handlePreviewSound}
                                    disabled={!sound.enabled}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                                  >
                                    <Play className="h-3 w-3" aria-hidden="true" />
                                    <span>Preview</span>
                                  </button>

                                  <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090D14] p-1">
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateSound({ enabled: true })}
                                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                        sound.enabled
                                          ? 'bg-slate-800 text-white'
                                          : 'text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      On
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateSound({ enabled: false })}
                                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                        !sound.enabled
                                          ? 'bg-slate-800 text-white'
                                          : 'text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      Off
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {sound.enabled && (
                                <div className="mt-3 space-y-3 rounded-lg border border-slate-800 bg-[#0B1019] p-3.5">
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <div>
                                      <label
                                        htmlFor="card-sound-profile"
                                        className="block text-[11px] font-medium text-slate-400"
                                      >
                                        Sound Profile
                                      </label>
                                      <select
                                        id="card-sound-profile"
                                        value={sound.profile}
                                        onChange={(e) =>
                                          handleUpdateSound({
                                            profile: e.target.value as SoundProfileId,
                                          })
                                        }
                                        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                                      >
                                        {SOUND_PROFILE_OPTIONS.map((opt) => (
                                          <option key={opt.id} value={opt.id}>
                                            {opt.label}
                                          </option>
                                        ))}
                                        {sound.customUrl && (
                                          <option value="custom">
                                            Custom: {sound.customName || 'Uploaded Audio'}
                                          </option>
                                        )}
                                      </select>
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                                        <label htmlFor="card-sound-volume">Volume</label>
                                        <span className="font-mono-tabular text-slate-300">
                                          {Math.round(sound.volume * 100)}%
                                        </span>
                                      </div>
                                      <input
                                        id="card-sound-volume"
                                        type="range"
                                        min={0}
                                        max={100}
                                        step={5}
                                        value={Math.round(sound.volume * 100)}
                                        onChange={(e) =>
                                          handleUpdateSound({
                                            volume: Number(e.target.value) / 100,
                                          })
                                        }
                                        className="mt-2 w-full accent-amber-500 cursor-pointer"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
                                      <Music className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>
                                        {sound.customName
                                          ? 'Replace Custom Audio'
                                          : 'Upload Custom Audio'}
                                      </span>
                                      <input
                                        type="file"
                                        accept="audio/*"
                                        onChange={handleAudioFileUpload}
                                        className="hidden"
                                      />
                                    </label>

                                    {sound.customUrl && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const fallback = getDefaultSoundForCard(
                                            selectedCard.type,
                                            selectedCard.priority
                                          );
                                          handleUpdateSound({
                                            profile: fallback.profile,
                                            customUrl: undefined,
                                            customName: undefined,
                                          });
                                        }}
                                        className="text-xs text-slate-400 hover:text-red-400"
                                      >
                                        Clear custom file
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-10 text-center text-sm text-slate-400">
                    Select a card on the left or click Add Card.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'stages' && (
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="rounded-xl border border-slate-800 bg-[#0F1520] p-6 space-y-4">
              <h1 className="font-display text-lg font-semibold text-white">
                Simulation Title & Reset
              </h1>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="sim-title" className="block text-xs text-slate-400">
                    Display Label
                  </label>
                  <input
                    id="sim-title"
                    type="text"
                    value={config.title}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="flex items-end justify-end">
                  {!confirmRestore ? (
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(true)}
                      className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
                    >
                      Restore Default Sample
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreDefaults();
                          setConfirmRestore(false);
                        }}
                        className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500"
                      >
                        Confirm Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRestore(false)}
                        className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-4">
                <div className="text-xs font-medium text-slate-300">
                  Emergency Alert Presentation Layout
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Choose how emergency alerts appear when an action objective is active.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onSetAlertPresentationMode('overlay')}
                    className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                      presentationMode === 'overlay'
                        ? 'border-amber-400 bg-amber-500/10 text-white'
                        : 'border-slate-700 bg-[#090D14] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <Layers className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-semibold">Full-Screen Popup (Default)</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Alert overlays the screen until acknowledged while objective state is preserved underneath.
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetAlertPresentationMode('split')}
                    className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                      presentationMode === 'split'
                        ? 'border-amber-400 bg-amber-500/10 text-white'
                        : 'border-slate-700 bg-[#090D14] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <Columns2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <div>
                      <div className="text-xs font-semibold">Split-Screen (Optional)</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Alert and video dominate one side while the current objective checklist remains visible.
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F1520] p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Flood Progression Stages
                  </h2>
                  <p className="text-xs text-slate-400">
                    Configure milestones and background water level height (%) as time elapses.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      floodStages: [
                        ...prev.floodStages,
                        {
                          id: createId('stage'),
                          label: 'New stage',
                          description: '',
                          thresholdPercent: 90,
                          waterLevelPercent: 80,
                        },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Stage</span>
                </button>
              </div>

              <div className="divide-y divide-slate-800">
                {config.floodStages.map((stage, idx) => {
                  const defaultWater =
                    config.floodStages.length <= 1
                      ? 0
                      : Math.round((idx / config.floodStages.length) * 85);
                  const waterLevel = stage.waterLevelPercent ?? defaultWater;
                  const triggerRemaining = Math.round(
                    config.totalDurationSeconds * (1 - stage.thresholdPercent / 100)
                  );

                  return (
                    <div key={stage.id} className="grid gap-3 py-3 sm:grid-cols-12 sm:items-center">
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] text-slate-500">Stage Label</label>
                        <input
                          type="text"
                          value={stage.label}
                          onChange={(e) =>
                            onUpdateConfig((prev) => ({
                              ...prev,
                              floodStages: prev.floodStages.map((s) =>
                                s.id === stage.id ? { ...s, label: e.target.value } : s
                              ),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-slate-500">
                          Start (% Elapsed · {formatMMSS(triggerRemaining)} left)
                        </label>
                        <div className="mt-1 flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={stage.thresholdPercent}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(99, Number(e.target.value) || 0));
                              onUpdateConfig((prev) => ({
                                ...prev,
                                floodStages: prev.floodStages.map((s) =>
                                  s.id === stage.id ? { ...s, thresholdPercent: val } : s
                                ),
                              }));
                            }}
                            className="font-mono-tabular w-20 rounded-lg border border-slate-700 bg-[#090D14] px-2.5 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                          />
                          <span className="text-xs text-slate-400">%</span>
                        </div>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] text-slate-500">
                          Water Height (%)
                        </label>
                        <div className="mt-1 flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={90}
                            value={waterLevel}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(90, Number(e.target.value) || 0));
                              onUpdateConfig((prev) => ({
                                ...prev,
                                floodStages: prev.floodStages.map((s) =>
                                  s.id === stage.id ? { ...s, waterLevelPercent: val } : s
                                ),
                              }));
                            }}
                            className="font-mono-tabular w-20 rounded-lg border border-slate-700 bg-[#090D14] px-2.5 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                          />
                          <span className="text-xs text-slate-400">%</span>
                        </div>
                      </div>
                      <div className="sm:col-span-1 flex justify-end sm:pt-4">
                        <button
                          type="button"
                          disabled={config.floodStages.length <= 1}
                          onClick={() =>
                            onUpdateConfig((prev) => ({
                              ...prev,
                              floodStages: prev.floodStages.filter((s) => s.id !== stage.id),
                            }))
                          }
                          aria-label="Remove stage"
                          className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Countdown Urgency Thresholds */}
            {(() => {
              const effective = getEffectiveUrgencyThresholds(config);
              const updateThreshold = (
                key: 'warningSeconds' | 'criticalSeconds' | 'finalSeconds',
                val: number
              ) => {
                onUpdateConfig((prev) => {
                  const base = getEffectiveUrgencyThresholds(prev);
                  return {
                    ...prev,
                    urgencyThresholds: {
                      ...base,
                      [key]: Math.max(1, Math.min(prev.totalDurationSeconds, val)),
                    },
                  };
                });
              };
              return (
                <div className="rounded-xl border border-slate-800 bg-[#0F1520] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">
                        Countdown Urgency Thresholds
                      </h2>
                      <p className="text-xs text-slate-400">
                        Remaining seconds when timer shifts to Amber (Warning), Red pulse (Critical),
                        and Final emphasis.
                      </p>
                    </div>
                    {config.urgencyThresholds && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig((prev) => ({ ...prev, urgencyThresholds: undefined }))
                        }
                        className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        Use Auto Defaults
                      </button>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs text-amber-400">
                        Warning (Amber · sec left)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={config.totalDurationSeconds}
                        value={effective.warningSeconds}
                        onChange={(e) =>
                          updateThreshold('warningSeconds', Number(e.target.value) || 30)
                        }
                        className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-red-400">
                        Critical (Red Pulse · sec left)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={config.totalDurationSeconds}
                        value={effective.criticalSeconds}
                        onChange={(e) =>
                          updateThreshold('criticalSeconds', Number(e.target.value) || 15)
                        }
                        className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-red-500">
                        Final Countdown (sec left)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={config.totalDurationSeconds}
                        value={effective.finalSeconds}
                        onChange={(e) =>
                          updateThreshold('finalSeconds', Number(e.target.value) || 10)
                        }
                        className="font-mono-tabular mt-1 w-full rounded-lg border border-slate-700 bg-[#090D14] px-3 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </main>
    </div>
  );
};
