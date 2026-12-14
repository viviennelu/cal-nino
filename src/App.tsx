import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { ParticipantView } from './components/ParticipantView';
import { useSimulation } from './hooks/useSimulation';
import { AppViewMode } from './types/simulation';
import { unlockAudioContext } from './utils/audio';

export default function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>('admin');

  // On iPad/tablet browsers, unlock both Web Audio and the shared <video> element on first tap
  useEffect(() => {
    const unlockOnce = () => {
      void unlockAudioContext();
    };
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    window.addEventListener('pointerdown', unlockOnce, { once: true });
    window.addEventListener('keydown', unlockOnce, { once: true });
    return () => {
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);
  const {
    config,
    setConfig,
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
    dismissIncomingAlertPulse,
    startSimulation,
    pauseSimulation,
    resumeSimulation,
    resetSimulation,
    acknowledgeAlert,
    completeObjectiveCard,
    toggleChecklistItem,
    toggleGlobalMute,
    setAlertPresentationMode,
    addCard,
    updateCard,
    duplicateCard,
    deleteCard,
    moveCard,
    sortCardsByTimeline,
    restoreDefaults,
  } = useSimulation();

  if (viewMode === 'participant') {
    return (
      <ParticipantView
        config={config}
        runtime={runtime}
        remainingMs={remainingMs}
        remainingSeconds={remainingSeconds}
        progressPercent={progressPercent}
        waterLevelPercent={waterLevelPercent}
        urgencyThresholds={urgencyThresholds}
        currentFloodStage={currentFloodStage}
        currentFloodStageIndex={currentFloodStageIndex}
        objectiveSequence={objectiveSequence}
        alertQueue={alertQueue}
        incomingQueuedAlert={incomingQueuedAlert}
        playingAlertSoundCardIds={playingAlertSoundCardIds}
        onDismissIncomingAlertPulse={dismissIncomingAlertPulse}
        onStart={startSimulation}
        onPause={pauseSimulation}
        onResume={resumeSimulation}
        onReset={resetSimulation}
        onAcknowledgeAlert={acknowledgeAlert}
        onCompleteObjectiveCard={completeObjectiveCard}
        onToggleChecklistItem={toggleChecklistItem}
        onToggleGlobalMute={toggleGlobalMute}
        onSetAlertPresentationMode={setAlertPresentationMode}
        onReturnToAdmin={() => setViewMode('admin')}
      />
    );
  }

  return (
    <AdminDashboard
      config={config}
      runtime={runtime}
      remainingSeconds={remainingSeconds}
      progressPercent={progressPercent}
      objectiveSequence={objectiveSequence}
      alertQueue={alertQueue}
      onUpdateConfig={setConfig}
      onStart={startSimulation}
      onPause={pauseSimulation}
      onResume={resumeSimulation}
      onReset={resetSimulation}
      onToggleGlobalMute={toggleGlobalMute}
      onSetAlertPresentationMode={setAlertPresentationMode}
      onAddCard={addCard}
      onUpdateCard={updateCard}
      onDuplicateCard={duplicateCard}
      onDeleteCard={deleteCard}
      onMoveCard={moveCard}
      onSortByTimeline={sortCardsByTimeline}
      onRestoreDefaults={restoreDefaults}
      onOpenParticipantView={() => {
        void unlockAudioContext();
        setViewMode('participant');
      }}
    />
  );
}
