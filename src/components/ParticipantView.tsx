import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Columns2,
  Layers,
  Lock,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AlertPresentationMode,
  FloodStage,
  ScenarioCard,
  SimulationConfig,
  SimulationRuntime,
  UrgencyThresholds,
} from '../types/simulation';
import { AlertQueueState, ObjectiveSequenceState } from '../utils/sequencing';
import { formatMMSSCentis } from '../utils/time';
import { CompletionScreen } from './CompletionScreen';
import { FloodProgressionBar } from './FloodProgressionBar';
import { FloodWaterBackdrop } from './FloodWaterBackdrop';
import { ScenarioCardView } from './ScenarioCardView';

interface ParticipantViewProps {
  config: SimulationConfig;
  runtime: SimulationRuntime;
  remainingMs: number;
  remainingSeconds: number;
  progressPercent: number;
  waterLevelPercent: number;
  urgencyThresholds: UrgencyThresholds;
  currentFloodStage: FloodStage | null;
  currentFloodStageIndex: number;
  objectiveSequence: ObjectiveSequenceState;
  alertQueue: AlertQueueState;
  incomingQueuedAlert: ScenarioCard | null;
  playingAlertSoundCardIds: string[];
  onDismissIncomingAlertPulse: () => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onCompleteObjectiveCard: (cardId: string) => void;
  onToggleChecklistItem: (cardId: string, itemId: string) => void;
  onToggleGlobalMute: () => void;
  onSetAlertPresentationMode: (mode: AlertPresentationMode) => void;
  onReturnToAdmin: () => void;
}

export const ParticipantView: React.FC<ParticipantViewProps> = ({
  config,
  runtime,
  remainingMs,
  remainingSeconds,
  progressPercent,
  waterLevelPercent,
  urgencyThresholds,
  currentFloodStage,
  currentFloodStageIndex,
  objectiveSequence,
  alertQueue,
  incomingQueuedAlert,
  playingAlertSoundCardIds,
  onDismissIncomingAlertPulse,
  onStart,
  onPause,
  onResume,
  onReset,
  onAcknowledgeAlert,
  onCompleteObjectiveCard,
  onToggleChecklistItem,
  onToggleGlobalMute,
  onSetAlertPresentationMode,
  onReturnToAdmin,
}) => {
  const [facilitatorMenuOpen, setFacilitatorMenuOpen] = useState(false);

  const timerDisplay = formatMMSSCentis(
    runtime.status === 'idle' ? config.totalDurationSeconds * 1000 : remainingMs
  );

  const presentationMode: AlertPresentationMode =
    config.alertPresentationMode === 'split' ? 'split' : 'overlay';
  const isMuted = Boolean(config.globalMute);

  // Progressive countdown urgency states (white -> amber -> red pulse -> final pulse)
  const getTimerUrgencyClasses = () => {
    if (runtime.status === 'idle') {
      return 'text-slate-100';
    }
    if (runtime.status === 'completed') {
      return 'text-red-500';
    }
    const isRunning = runtime.status === 'running';
    if (remainingSeconds <= urgencyThresholds.finalSeconds) {
      return `text-red-500 ${isRunning ? 'animate-timer-final' : ''}`;
    }
    if (remainingSeconds <= urgencyThresholds.criticalSeconds) {
      return `text-red-400 ${isRunning ? 'animate-timer-critical' : ''}`;
    }
    if (remainingSeconds <= urgencyThresholds.warningSeconds) {
      return 'text-amber-400';
    }
    return 'text-white';
  };

  const isActiveRun = runtime.status === 'running' || runtime.status === 'paused';
  const activeAlert = isActiveRun ? alertQueue.activeAlert : null;
  const activeObjective = isActiveRun ? objectiveSequence.activeObjective : null;
  const showSplitLayout = Boolean(activeAlert && activeObjective && presentationMode === 'split');
  const showOverlayAlert = Boolean(activeAlert && !showSplitLayout);

  const {
    completedCount,
    totalCount,
    remainingCount,
    progressPercent: objectiveProgressPercent,
    allCompleted,
  } = objectiveSequence;

  const timerOnlyStatusLabel = allCompleted
    ? 'All Objectives Complete'
    : totalCount > 0
    ? 'Awaiting Next Objective'
    : '';

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-[#090D14] text-slate-100">
      {/* Background Rising Water Animation (z-0, synchronized with shared simulation clock) */}
      <FloodWaterBackdrop
        waterLevelPercent={waterLevelPercent}
        status={runtime.status}
      />

      {/* Quiet Top Bar (z-40) */}
      <header className="relative z-40 px-6 pt-5 pb-2">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium tracking-wider uppercase text-slate-500">
            <span>{config.title}</span>
            {runtime.status === 'paused' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400">Paused</span>
              </>
            )}
            {runtime.status === 'idle' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400">Standby</span>
              </>
            )}
          </div>

          {/* Persistent Objective Progress + Global Audio + Discreet Facilitator Controls */}
          <div className="flex items-center gap-3">
            {totalCount > 0 && runtime.status !== 'completed' && (
              <div
                aria-label="Objective progress"
                className="hidden sm:flex items-center gap-2.5 rounded-md border border-slate-800/80 bg-[#0D131D]/75 px-3 py-1.5"
              >
                <span className="font-mono-tabular text-[11px] font-semibold tracking-wider uppercase text-slate-300">
                  Objectives: {completedCount} / {totalCount} Complete
                </span>
                <div className="h-1 w-14 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${objectiveProgressPercent}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleGlobalMute}
              aria-label={isMuted ? 'Unmute notification sounds' : 'Mute notification sounds'}
              title={isMuted ? 'Audio muted — click to unmute' : 'Audio enabled — click to mute'}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                isMuted
                  ? 'border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                  : 'border-slate-800/80 bg-[#0D131D]/70 text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              {isMuted ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setFacilitatorMenuOpen((prev) => !prev)}
                aria-expanded={facilitatorMenuOpen}
                aria-label="Facilitator controls"
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-900 hover:text-slate-300 transition-colors whitespace-nowrap"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Facilitator</span>
              </button>

              {facilitatorMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setFacilitatorMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-lg border border-slate-800 bg-[#101622] p-1.5 shadow-xl">
                    {runtime.status === 'idle' && (
                      <button
                        type="button"
                        onClick={() => {
                          onStart();
                          setFacilitatorMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-emerald-300 hover:bg-slate-800"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Start Simulation</span>
                      </button>
                    )}
                    {runtime.status === 'running' && (
                      <button
                        type="button"
                        onClick={() => {
                          onPause();
                          setFacilitatorMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-amber-300 hover:bg-slate-800"
                      >
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pause Simulation</span>
                      </button>
                    )}
                    {runtime.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() => {
                          onResume();
                          setFacilitatorMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-emerald-300 hover:bg-slate-800"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Resume Simulation</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onReset();
                        setFacilitatorMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Simulation</span>
                    </button>

                    <div className="my-1 border-t border-slate-800" />

                    <button
                      type="button"
                      onClick={() => {
                        onToggleGlobalMute();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isMuted ? (
                          <VolumeX className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        )}
                        <span>Notification Sound</span>
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-slate-400">
                        {isMuted ? 'Off' : 'On'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSetAlertPresentationMode(
                          presentationMode === 'overlay' ? 'split' : 'overlay'
                        );
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <span className="inline-flex items-center gap-2">
                        {presentationMode === 'overlay' ? (
                          <Layers className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                        ) : (
                          <Columns2 className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                        )}
                        <span>Alert Layout</span>
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-slate-400">
                        {presentationMode === 'overlay' ? 'Popup' : 'Split'}
                      </span>
                    </button>

                    <div className="my-1 border-t border-slate-800" />
                    <button
                      type="button"
                      onClick={() => {
                        setFacilitatorMenuOpen(false);
                        onReturnToAdmin();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-slate-300 hover:bg-slate-800"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Admin Setup</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Centered Stage */}
      <main className="relative z-20 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-6 py-5">
        {runtime.status === 'completed' ? (
          <CompletionScreen
            title={config.title}
            totalDurationSeconds={config.totalDurationSeconds}
            cards={config.cards}
            completedTaskIds={runtime.completedTaskIds}
            finalFloodStage={currentFloodStage}
            onRestartSimulation={onStart}
            onResetToStandby={onReset}
            onReturnToAdmin={onReturnToAdmin}
          />
        ) : showSplitLayout && activeAlert && activeObjective ? (
          /* Optional Split-Screen Mode: Alert dominates left/primary side, Active Objective stays accessible */
          <div className="flex w-full flex-col items-center gap-4">
            {/* Compact Always-Visible Timer */}
            <div
              className="rounded-2xl px-6 py-1.5 text-center"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(9,13,20,0.65) 0%, rgba(9,13,20,0.22) 60%, transparent 82%)',
              }}
            >
              <div
                className={`font-mono-tabular text-4xl sm:text-5xl font-bold leading-none tracking-tight drop-shadow-[0_2px_12px_rgba(9,13,20,0.85)] transition-colors duration-500 ${getTimerUrgencyClasses()}`}
              >
                <span>{timerDisplay.main}</span>
                <span className="text-[0.68em] opacity-85">.{timerDisplay.centis}</span>
              </div>
              {runtime.status === 'paused' && (
                <div className="mt-1 text-xs font-medium uppercase tracking-wider text-amber-400">
                  Simulation Paused
                </div>
              )}
            </div>

            <AnimatePresence>
              {incomingQueuedAlert && (
                <motion.div
                  key={`queued_${incomingQueuedAlert.id}`}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="flex w-full max-w-6xl items-center justify-between gap-3 rounded-lg border border-red-500/60 bg-[#221016]/95 px-4 py-2 text-xs text-red-100 shadow-lg"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-400 animate-pulse" aria-hidden="true" />
                    <span className="font-bold uppercase tracking-wider text-red-300 shrink-0">
                      New Alert Queued
                    </span>
                    <span className="truncate font-medium">{incomingQueuedAlert.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onDismissIncomingAlertPulse}
                    aria-label="Dismiss queued alert banner"
                    className="rounded p-1 text-red-300 hover:bg-red-500/20"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="grid w-full gap-5 lg:grid-cols-12 lg:items-stretch">
              <div className="lg:col-span-7">
                <ScenarioCardView
                  card={activeAlert}
                  interactive
                  variant="split"
                  queuedAlertsCount={alertQueue.queuedAlertsCount}
                  onAcknowledge={onAcknowledgeAlert}
                  pauseMedia={runtime.status === 'paused'}
                  waitForAlertSound={playingAlertSoundCardIds.includes(activeAlert.id)}
                />
              </div>
              <div className="lg:col-span-5">
                <ScenarioCardView
                  card={activeObjective}
                  interactive
                  variant="split"
                  isOccluded={
                    activeAlert.mediaType === 'video' && Boolean(activeAlert.mediaUrl?.trim())
                  }
                  checkedItemIds={runtime.checkedItemsByCard[activeObjective.id] ?? []}
                  onToggleChecklistItem={onToggleChecklistItem}
                  onCompleteObjective={onCompleteObjectiveCard}
                  statusHint={
                    objectiveSequence.activeObjectiveNumber
                      ? `Objective ${objectiveSequence.activeObjectiveNumber} of ${totalCount}`
                      : undefined
                  }
                />
              </div>
            </div>
          </div>
        ) : activeObjective ? (
          /* Active Sequential Objective (retained silently beneath alert overlay if one arrives) */
          <div
            className={`relative flex w-full flex-col items-center gap-4 transition-opacity duration-200 ${
              showOverlayAlert ? 'opacity-20 pointer-events-none select-none' : 'opacity-100'
            }`}
          >
            {/* Always-Visible Millisecond Countdown Timer */}
            <div
              className="rounded-2xl px-6 py-2 text-center"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(9,13,20,0.62) 0%, rgba(9,13,20,0.22) 60%, transparent 82%)',
              }}
            >
              <div
                className={`font-mono-tabular text-4xl sm:text-6xl font-bold leading-none tracking-tight drop-shadow-[0_2px_12px_rgba(9,13,20,0.85)] transition-colors duration-500 ${getTimerUrgencyClasses()}`}
              >
                <span>{timerDisplay.main}</span>
                <span className="text-[0.68em] opacity-85">.{timerDisplay.centis}</span>
              </div>
              {runtime.status === 'paused' && (
                <div className="mt-2 text-xs font-medium uppercase tracking-wider text-amber-400">
                  Simulation Paused
                </div>
              )}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeObjective.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full"
              >
                <ScenarioCardView
                  card={activeObjective}
                  interactive
                  checkedItemIds={runtime.checkedItemsByCard[activeObjective.id] ?? []}
                  onToggleChecklistItem={onToggleChecklistItem}
                  onCompleteObjective={onCompleteObjectiveCard}
                  pauseMedia={showOverlayAlert || runtime.status === 'paused'}
                  isOccluded={showOverlayAlert}
                  waitForAlertSound={playingAlertSoundCardIds.includes(activeObjective.id)}
                  statusHint={
                    objectiveSequence.activeObjectiveNumber
                      ? `Objective ${objectiveSequence.activeObjectiveNumber} of ${totalCount}`
                      : undefined
                  }
                />
              </motion.div>
            </AnimatePresence>

            {/* Mobile objective progress readout (non-competing) */}
            {totalCount > 0 && (
              <div className="sm:hidden font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Objectives: {completedCount} / {totalCount} Complete
              </div>
            )}
          </div>
        ) : (
          /* Pure Timer-First View with Millisecond Precision, Urgency States & Minimal Progress */
          <div
            className={`flex flex-col items-center rounded-3xl px-8 py-6 text-center transition-opacity duration-200 ${
              showOverlayAlert ? 'opacity-20 pointer-events-none select-none' : 'opacity-100'
            }`}
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(9,13,20,0.68) 0%, rgba(9,13,20,0.28) 58%, transparent 82%)',
            }}
          >
            <div
              className={`font-mono-tabular font-bold leading-none tracking-tight drop-shadow-[0_4px_20px_rgba(9,13,20,0.9)] transition-colors duration-500 ${getTimerUrgencyClasses()}`}
              style={{ fontSize: 'clamp(3.25rem, 12.5vw, 8.75rem)' }}
            >
              <span>{timerDisplay.main}</span>
              <span className="text-[0.68em] opacity-85">.{timerDisplay.centis}</span>
            </div>

            {/* Minimal Persistent Objective Progress Readout */}
            {totalCount > 0 && (
              <div className="mt-5 flex flex-col items-center gap-2">
                <div className="font-mono-tabular text-xs sm:text-sm font-medium uppercase tracking-widest text-slate-300">
                  {completedCount} of {totalCount} tasks complete · {remainingCount} remaining
                </div>
                <div className="h-1 w-44 overflow-hidden rounded-full bg-slate-800/90">
                  <div
                    className={`h-full transition-all duration-500 ${
                      allCompleted ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${objectiveProgressPercent}%` }}
                  />
                </div>
                {isActiveRun && timerOnlyStatusLabel && (
                  <div className="text-[11px] font-medium uppercase tracking-widest text-slate-500">
                    {timerOnlyStatusLabel}
                  </div>
                )}
              </div>
            )}

            {runtime.status === 'idle' && (
              <div className="mt-8">
                <button
                  type="button"
                  onClick={onStart}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-semibold uppercase tracking-wider text-slate-950 hover:bg-amber-400 transition-colors"
                >
                  <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Start Simulation</span>
                </button>
              </div>
            )}

            {runtime.status === 'paused' && (
              <div className="mt-6 flex items-center gap-4">
                <span className="text-sm font-medium uppercase tracking-wider text-amber-400">
                  Paused
                </span>
                <button
                  type="button"
                  onClick={onResume}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white hover:bg-slate-700 transition-colors"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resume</span>
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Default Highest-Priority Emergency Alert Foreground Popup Overlay */}
      <AnimatePresence>
        {showOverlayAlert && activeAlert && (
          <motion.div
            key="alert-overlay-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={activeAlert.title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-y-auto bg-[#06090F]/82 px-4 py-6 backdrop-blur-sm sm:px-6"
          >
            {/* Compact uninterrupted timer + objective counter pinned above the alert */}
            <div className="mb-4 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/80 bg-[#0B1019]/90 px-4 py-2">
              <div
                className={`font-mono-tabular text-xl sm:text-2xl font-bold leading-none tracking-tight ${getTimerUrgencyClasses()}`}
              >
                <span>{timerDisplay.main}</span>
                <span className="text-[0.72em] opacity-85">.{timerDisplay.centis}</span>
              </div>

              <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {totalCount > 0 && (
                  <span className="font-mono-tabular">
                    Objectives: {completedCount}/{totalCount}
                  </span>
                )}
                {alertQueue.queuedAlertsCount > 0 && (
                  <span className="font-mono-tabular text-red-300">
                    {alertQueue.queuedAlertsCount} more queued
                  </span>
                )}
              </div>
            </div>

            {/* Brief Emphasis Banner if a new alert arrives while this alert is still active */}
            <AnimatePresence>
              {incomingQueuedAlert && (
                <motion.div
                  key={`overlay_queued_${incomingQueuedAlert.id}`}
                  initial={{ opacity: 0, y: -10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="mb-3 flex w-full max-w-3xl items-center justify-between gap-3 rounded-lg border border-red-500/70 bg-[#251017] px-4 py-2.5 text-xs text-red-100 shadow-xl"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 text-red-400 animate-pulse"
                      aria-hidden="true"
                    />
                    <span className="font-bold uppercase tracking-wider text-red-300 shrink-0">
                      New Alert Received · Queued
                    </span>
                    <span className="truncate font-medium">{incomingQueuedAlert.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onDismissIncomingAlertPulse}
                    aria-label="Dismiss new alert notice"
                    className="rounded p-1 text-red-300 hover:bg-red-500/20"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Primary Active Emergency Alert Card */}
            <motion.div
              key={activeAlert.id}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full"
            >
              <ScenarioCardView
                card={activeAlert}
                interactive
                variant="alert_overlay"
                queuedAlertsCount={alertQueue.queuedAlertsCount}
                onAcknowledge={onAcknowledgeAlert}
                pauseMedia={runtime.status === 'paused'}
                waitForAlertSound={playingAlertSoundCardIds.includes(activeAlert.id)}
                statusHint={
                  alertQueue.queuedAlertsCount > 0
                    ? `Alert 1 of ${alertQueue.unacknowledgedAlerts.length}`
                    : undefined
                }
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Understated Bottom Flood Progression Line (synchronized with shared clock) */}
      <footer className="relative z-20 px-6 pb-6 pt-2">
        <div className="mx-auto max-w-4xl">
          <FloodProgressionBar
            stages={config.floodStages}
            currentStage={currentFloodStage}
            currentStageIndex={currentFloodStageIndex}
            progressPercent={progressPercent}
          />
        </div>
      </footer>
    </div>
  );
};
