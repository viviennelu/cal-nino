import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SIMULATION_CONFIG, getDefaultSoundForCard } from '../data/defaultScenarios';
import {
  AlertPresentationMode,
  FloodStage,
  ScenarioCard,
  SimulationConfig,
  SimulationRuntime,
} from '../types/simulation';
import { playNotificationSound, unlockAudioContext } from '../utils/audio';
import { resetSharedVideoState } from '../utils/sharedVideo';
import {
  computeAlertQueue,
  computeObjectiveSequence,
  sortCardsChronologically,
} from '../utils/sequencing';
import { createId, getEffectiveUrgencyThresholds } from '../utils/time';
import { computeInterpolatedWaterLevel } from '../utils/water';

const CONFIG_STORAGE_KEY = 'flood_escape_room_config_v4';
const RUNTIME_STORAGE_KEY = 'flood_escape_room_runtime_v4';
const CHANNEL_NAME = 'flood_escape_room_sync_v4';

const INITIAL_RUNTIME: SimulationRuntime = {
  status: 'idle',
  accumulatedElapsedMs: 0,
  anchorEpochMs: null,
  triggeredCardIds: [],
  acknowledgedAlertIds: [],
  completedTaskIds: [],
  checkedItemsByCard: {},
  playedSoundCardIds: [],
};

function sortStagesAscending(stages: FloodStage[]): FloodStage[] {
  return [...stages].sort((a, b) => a.thresholdPercent - b.thresholdPercent);
}

function loadInitialConfig(): SimulationConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_SIMULATION_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SimulationConfig>;
    if (!parsed || typeof parsed.totalDurationSeconds !== 'number' || !Array.isArray(parsed.cards)) {
      return DEFAULT_SIMULATION_CONFIG;
    }
    return {
      title: parsed.title || DEFAULT_SIMULATION_CONFIG.title,
      locationLabel: parsed.locationLabel || DEFAULT_SIMULATION_CONFIG.locationLabel,
      totalDurationSeconds: Math.max(10, Math.min(3600, parsed.totalDurationSeconds)),
      cards: parsed.cards,
      floodStages:
        Array.isArray(parsed.floodStages) && parsed.floodStages.length > 0
          ? sortStagesAscending(parsed.floodStages)
          : DEFAULT_SIMULATION_CONFIG.floodStages,
      urgencyThresholds: parsed.urgencyThresholds,
      alertPresentationMode: parsed.alertPresentationMode === 'split' ? 'split' : 'overlay',
      globalMute: Boolean(parsed.globalMute),
    };
  } catch {
    return DEFAULT_SIMULATION_CONFIG;
  }
}

function loadInitialRuntime(): SimulationRuntime {
  try {
    const raw = localStorage.getItem(RUNTIME_STORAGE_KEY);
    if (!raw) return INITIAL_RUNTIME;
    const parsed = JSON.parse(raw) as Partial<SimulationRuntime>;
    if (!parsed || typeof parsed.status !== 'string') return INITIAL_RUNTIME;
    return {
      ...INITIAL_RUNTIME,
      ...parsed,
      acknowledgedAlertIds: parsed.acknowledgedAlertIds ?? [],
      completedTaskIds: parsed.completedTaskIds ?? [],
      checkedItemsByCard: parsed.checkedItemsByCard ?? {},
      playedSoundCardIds: parsed.playedSoundCardIds ?? [],
    };
  } catch {
    return INITIAL_RUNTIME;
  }
}

export function useSimulation() {
  const [config, setConfigState] = useState<SimulationConfig>(loadInitialConfig);
  const [runtime, setRuntimeState] = useState<SimulationRuntime>(loadInitialRuntime);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Brief emphasis notification when a new alert arrives behind an active unacknowledged alert
  const [incomingQueuedAlertId, setIncomingQueuedAlertId] = useState<string | null>(null);
  // Card IDs whose trigger alert sound is currently playing (so video waits until sound ends)
  const [playingAlertSoundCardIds, setPlayingAlertSoundCardIds] = useState<string[]>([]);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const prevTriggeredRef = useRef<string[]>(runtime.triggeredCardIds);
  const playedSoundSetRef = useRef<Set<string>>(new Set(runtime.playedSoundCardIds));

  // Keep local ref in sync if runtime resets or syncs from another tab
  useEffect(() => {
    playedSoundSetRef.current = new Set(runtime.playedSoundCardIds);
  }, [runtime.playedSoundCardIds]);

  const broadcast = useCallback((type: 'config' | 'runtime', payload: unknown) => {
    try {
      channelRef.current?.postMessage({ type, payload });
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  const setConfig = useCallback(
    (updater: SimulationConfig | ((prev: SimulationConfig) => SimulationConfig)) => {
      setConfigState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const normalized: SimulationConfig = {
          ...next,
          cards: next.cards,
          floodStages: sortStagesAscending(next.floodStages),
          alertPresentationMode: next.alertPresentationMode === 'split' ? 'split' : 'overlay',
          globalMute: Boolean(next.globalMute),
        };
        try {
          localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // Ignore storage quota errors
        }
        broadcast('config', normalized);
        return normalized;
      });
    },
    [broadcast]
  );

  const setRuntime = useCallback(
    (updater: SimulationRuntime | ((prev: SimulationRuntime) => SimulationRuntime)) => {
      setRuntimeState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        try {
          localStorage.setItem(RUNTIME_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        broadcast('runtime', next);
        return next;
      });
    },
    [broadcast]
  );

  // Sync across tabs via BroadcastChannel and storage events
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = ch;
      ch.onmessage = (event) => {
        if (!event.data) return;
        if (event.data.type === 'config') {
          setConfigState(event.data.payload);
        } else if (event.data.type === 'runtime') {
          setRuntimeState({
            ...INITIAL_RUNTIME,
            ...event.data.payload,
            playedSoundCardIds: event.data.payload?.playedSoundCardIds ?? [],
          });
        }
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === CONFIG_STORAGE_KEY && e.newValue) {
        try {
          setConfigState(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      } else if (e.key === RUNTIME_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setRuntimeState({
            ...INITIAL_RUNTIME,
            ...parsed,
            playedSoundCardIds: parsed?.playedSoundCardIds ?? [],
          });
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, []);

  // Shared 60fps simulation clock driving timer, water, and progress bar together
  useEffect(() => {
    if (runtime.status !== 'running' || runtime.anchorEpochMs === null) {
      return;
    }

    let rafId = 0;
    const tick = () => {
      setNowMs(Date.now());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(intervalId);
    };
  }, [runtime.status, runtime.anchorEpochMs]);

  const totalDurationMs = config.totalDurationSeconds * 1000;

  const elapsedMs = useMemo(() => {
    if (runtime.status === 'idle') return 0;
    if (runtime.status === 'completed') return totalDurationMs;
    if (runtime.status === 'paused' || runtime.anchorEpochMs === null) {
      return Math.min(totalDurationMs, runtime.accumulatedElapsedMs);
    }
    const delta = Math.max(0, nowMs - runtime.anchorEpochMs);
    return Math.min(totalDurationMs, runtime.accumulatedElapsedMs + delta);
  }, [runtime.status, runtime.accumulatedElapsedMs, runtime.anchorEpochMs, nowMs, totalDurationMs]);

  const remainingMs = Math.max(0, totalDurationMs - elapsedMs);
  const remainingSeconds =
    runtime.status === 'idle' ? config.totalDurationSeconds : Math.ceil(remainingMs / 1000);
  const progressPercent =
    totalDurationMs > 0 ? Math.min(100, (elapsedMs / totalDurationMs) * 100) : 0;

  // Helper to fire trigger sounds strictly once per card ID and signal when each finishes
  const fireSoundsForCards = useCallback(
    (cardIds: string[], cardsSnapshot: ScenarioCard[], globalMute: boolean | undefined) => {
      const newlyPlayed: string[] = [];
      for (const id of cardIds) {
        if (playedSoundSetRef.current.has(id)) continue;
        playedSoundSetRef.current.add(id);
        newlyPlayed.push(id);
        const card = cardsSnapshot.find((c) => c.id === id);
        if (!card) continue;
        const soundConfig = card.sound ?? getDefaultSoundForCard(card.type, card.priority);
        const willPlaySound =
          Boolean(soundConfig.enabled) && !globalMute && (soundConfig.volume ?? 0.6) > 0;

        if (willPlaySound) {
          setPlayingAlertSoundCardIds((prev) =>
            prev.includes(id) ? prev : [...prev, id]
          );
          void playNotificationSound(soundConfig, { globalMute }).finally(() => {
            setPlayingAlertSoundCardIds((prev) => prev.filter((item) => item !== id));
          });
        }
      }
      return newlyPlayed;
    },
    []
  );

  // Trigger scheduled cards strictly by simulation clock (independent of acknowledgments or completion)
  useEffect(() => {
    if (runtime.status !== 'running') return;

    if (remainingMs <= 0) {
      setRuntime((prev) => {
        if (prev.status === 'completed') return prev;
        return {
          ...prev,
          status: 'completed',
          accumulatedElapsedMs: totalDurationMs,
          anchorEpochMs: null,
        };
      });
      return;
    }

    const orderedCards = sortCardsChronologically(config.cards);
    const newlyTriggered: string[] = [];

    for (const card of orderedCards) {
      const clampedTriggerRemaining = Math.min(
        config.totalDurationSeconds,
        Math.max(0, card.triggerRemainingSeconds)
      );
      const triggerElapsedMs = (config.totalDurationSeconds - clampedTriggerRemaining) * 1000;
      if (elapsedMs >= triggerElapsedMs && !runtime.triggeredCardIds.includes(card.id)) {
        newlyTriggered.push(card.id);
      }
    }

    if (newlyTriggered.length > 0) {
      const newlyPlayed = fireSoundsForCards(newlyTriggered, config.cards, config.globalMute);

      setRuntime((prev) => {
        const mergedTriggered = Array.from(new Set([...prev.triggeredCardIds, ...newlyTriggered]));
        const mergedPlayed = Array.from(new Set([...prev.playedSoundCardIds, ...newlyPlayed]));
        return {
          ...prev,
          triggeredCardIds: mergedTriggered,
          playedSoundCardIds: mergedPlayed,
        };
      });
    }
  }, [
    runtime.status,
    runtime.triggeredCardIds,
    elapsedMs,
    remainingMs,
    totalDurationMs,
    config.cards,
    config.totalDurationSeconds,
    config.globalMute,
    fireSoundsForCards,
    setRuntime,
  ]);

  // Strict Sequential Objective Progression
  const objectiveSequence = useMemo(
    () =>
      computeObjectiveSequence(
        config.cards,
        runtime.triggeredCardIds,
        runtime.completedTaskIds
      ),
    [config.cards, runtime.triggeredCardIds, runtime.completedTaskIds]
  );

  // Highest-Priority Chronological Emergency Alert Queue
  const alertQueue = useMemo(
    () =>
      computeAlertQueue(
        config.cards,
        runtime.triggeredCardIds,
        runtime.acknowledgedAlertIds
      ),
    [config.cards, runtime.triggeredCardIds, runtime.acknowledgedAlertIds]
  );

  // When a new alert arrives while another alert is already active & unacknowledged,
  // briefly emphasize the incoming alert without overwriting the active one.
  useEffect(() => {
    const prevIds = prevTriggeredRef.current;
    const currentIds = runtime.triggeredCardIds;
    const addedIds = currentIds.filter((id) => !prevIds.includes(id));
    prevTriggeredRef.current = currentIds;

    if (runtime.status !== 'running' || addedIds.length === 0) return;

    const priorUnackedAlertExists = prevIds.some((id) => {
      const c = config.cards.find((card) => card.id === id);
      return Boolean(c && c.type !== 'action' && !runtime.acknowledgedAlertIds.includes(id));
    });

    const newlyAddedAlerts = addedIds
      .map((id) => config.cards.find((c) => c.id === id))
      .filter((c): c is ScenarioCard => Boolean(c && c.type !== 'action'));

    if (priorUnackedAlertExists && newlyAddedAlerts.length > 0) {
      setIncomingQueuedAlertId(newlyAddedAlerts[newlyAddedAlerts.length - 1].id);
    } else if (newlyAddedAlerts.length > 1) {
      setIncomingQueuedAlertId(newlyAddedAlerts[newlyAddedAlerts.length - 1].id);
    }
  }, [runtime.triggeredCardIds, runtime.status, runtime.acknowledgedAlertIds, config.cards]);

  useEffect(() => {
    if (!incomingQueuedAlertId) return;
    if (runtime.status === 'idle' || runtime.status === 'completed') {
      setIncomingQueuedAlertId(null);
      return;
    }
    const timerId = window.setTimeout(() => {
      setIncomingQueuedAlertId(null);
    }, 3200);
    return () => clearTimeout(timerId);
  }, [incomingQueuedAlertId, runtime.status]);

  const incomingQueuedAlert = useMemo(() => {
    if (!incomingQueuedAlertId) return null;
    if (alertQueue.activeAlert?.id === incomingQueuedAlertId) return null;
    if (runtime.acknowledgedAlertIds.includes(incomingQueuedAlertId)) return null;
    return config.cards.find((c) => c.id === incomingQueuedAlertId) ?? null;
  }, [incomingQueuedAlertId, alertQueue.activeAlert, runtime.acknowledgedAlertIds, config.cards]);

  const dismissIncomingAlertPulse = useCallback(() => {
    setIncomingQueuedAlertId(null);
  }, []);

  // Simulation controls
  const startSimulation = useCallback(() => {
    // Unlock audio context immediately on facilitator's Start gesture
    void unlockAudioContext();

    const startEpoch = Date.now();
    const orderedCards = sortCardsChronologically(config.cards);
    const immediateIds = orderedCards
      .filter((c) => c.triggerRemainingSeconds >= config.totalDurationSeconds)
      .map((c) => c.id);

    playedSoundSetRef.current = new Set();
    prevTriggeredRef.current = immediateIds;
    setIncomingQueuedAlertId(null);
    resetSharedVideoState();
    setNowMs(startEpoch);

    const newlyPlayed = fireSoundsForCards(immediateIds, config.cards, config.globalMute);

    setRuntime({
      status: 'running',
      accumulatedElapsedMs: 0,
      anchorEpochMs: startEpoch,
      triggeredCardIds: immediateIds,
      acknowledgedAlertIds: [],
      completedTaskIds: [],
      checkedItemsByCard: {},
      playedSoundCardIds: newlyPlayed,
    });
  }, [config.cards, config.totalDurationSeconds, config.globalMute, fireSoundsForCards, setRuntime]);

  const pauseSimulation = useCallback(() => {
    if (runtime.status !== 'running' || runtime.anchorEpochMs === null) return;
    const currentNow = Date.now();
    const currentElapsed = Math.min(
      totalDurationMs,
      runtime.accumulatedElapsedMs + Math.max(0, currentNow - runtime.anchorEpochMs)
    );
    setNowMs(currentNow);
    setRuntime((prev) => ({
      ...prev,
      status: 'paused',
      accumulatedElapsedMs: currentElapsed,
      anchorEpochMs: null,
    }));
  }, [runtime.status, runtime.anchorEpochMs, runtime.accumulatedElapsedMs, totalDurationMs, setRuntime]);

  const resumeSimulation = useCallback(() => {
    if (runtime.status !== 'paused') return;
    void unlockAudioContext();
    const resumeEpoch = Date.now();
    setNowMs(resumeEpoch);
    setRuntime((prev) => ({
      ...prev,
      status: 'running',
      anchorEpochMs: resumeEpoch,
    }));
  }, [runtime.status, setRuntime]);

  const resetSimulation = useCallback(() => {
    playedSoundSetRef.current = new Set();
    prevTriggeredRef.current = [];
    setIncomingQueuedAlertId(null);
    setPlayingAlertSoundCardIds([]);
    resetSharedVideoState();
    setNowMs(Date.now());
    setRuntime(INITIAL_RUNTIME);
  }, [setRuntime]);

  // Acknowledge Emergency Alert (never alters objective sequence or checklist progress)
  const acknowledgeAlert = useCallback(
    (alertId: string) => {
      setIncomingQueuedAlertId((prev) => (prev === alertId ? null : prev));
      setRuntime((prev) => ({
        ...prev,
        acknowledgedAlertIds: prev.acknowledgedAlertIds.includes(alertId)
          ? prev.acknowledgedAlertIds
          : [...prev.acknowledgedAlertIds, alertId],
      }));
    },
    [setRuntime]
  );

  // Explicitly Complete Active Objective (advances sequence immediately if next objective's time passed)
  const completeObjectiveCard = useCallback(
    (cardId: string) => {
      setRuntime((prev) => ({
        ...prev,
        completedTaskIds: prev.completedTaskIds.includes(cardId)
          ? prev.completedTaskIds
          : [...prev.completedTaskIds, cardId],
      }));
    },
    [setRuntime]
  );

  // Toggle individual checklist item on an action card
  const toggleChecklistItem = useCallback(
    (cardId: string, itemId: string) => {
      const card = config.cards.find((c) => c.id === cardId);
      setRuntime((prev) => {
        const currentChecked = prev.checkedItemsByCard[cardId] ?? [];
        const exists = currentChecked.includes(itemId);
        const nextChecked = exists
          ? currentChecked.filter((id) => id !== itemId)
          : [...currentChecked, itemId];

        const nextMap = {
          ...prev.checkedItemsByCard,
          [cardId]: nextChecked,
        };

        const totalItems = card?.checklistItems?.length ?? 0;
        const shouldAutoComplete =
          Boolean(card?.checklistEnabled) &&
          Boolean(card?.autoCompleteOnAllChecked) &&
          totalItems > 0 &&
          nextChecked.length >= totalItems;

        if (shouldAutoComplete) {
          return {
            ...prev,
            checkedItemsByCard: nextMap,
            completedTaskIds: prev.completedTaskIds.includes(cardId)
              ? prev.completedTaskIds
              : [...prev.completedTaskIds, cardId],
          };
        }

        return {
          ...prev,
          checkedItemsByCard: nextMap,
        };
      });
    },
    [config.cards, setRuntime]
  );

  const toggleGlobalMute = useCallback(() => {
    void unlockAudioContext();
    setConfig((prev) => {
      const nextMute = !prev.globalMute;
      if (nextMute) {
        setPlayingAlertSoundCardIds([]);
      }
      return {
        ...prev,
        globalMute: nextMute,
      };
    });
  }, [setConfig]);

  const setAlertPresentationMode = useCallback(
    (mode: AlertPresentationMode) => {
      setConfig((prev) => ({
        ...prev,
        alertPresentationMode: mode,
      }));
    },
    [setConfig]
  );

  // Admin scenario CRUD
  const addCard = useCallback(
    (card: Omit<ScenarioCard, 'id'>) => {
      const newCard: ScenarioCard = {
        ...card,
        id: createId('card'),
        sound: card.sound ?? getDefaultSoundForCard(card.type, card.priority),
      };
      setConfig((prev) => ({
        ...prev,
        cards: [...prev.cards, newCard],
      }));
      return newCard.id;
    },
    [setConfig]
  );

  const updateCard = useCallback(
    (cardId: string, patch: Partial<ScenarioCard>) => {
      setConfig((prev) => ({
        ...prev,
        cards: prev.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)),
      }));
    },
    [setConfig]
  );

  const duplicateCard = useCallback(
    (cardId: string) => {
      let duplicatedId = '';
      setConfig((prev) => {
        const index = prev.cards.findIndex((c) => c.id === cardId);
        if (index === -1) return prev;
        const source = prev.cards[index];
        duplicatedId = createId('card');
        const copy: ScenarioCard = {
          ...source,
          id: duplicatedId,
          title: `${source.title} (Copy)`,
          triggerRemainingSeconds: Math.max(0, source.triggerRemainingSeconds - 5),
          checklistItems: source.checklistItems?.map((item) => ({
            ...item,
            id: createId('item'),
          })),
          sound: source.sound ? { ...source.sound } : undefined,
        };
        const nextCards = [...prev.cards];
        nextCards.splice(index + 1, 0, copy);
        return { ...prev, cards: nextCards };
      });
      return duplicatedId;
    },
    [setConfig]
  );

  const deleteCard = useCallback(
    (cardId: string) => {
      setConfig((prev) => ({
        ...prev,
        cards: prev.cards.filter((c) => c.id !== cardId),
      }));
    },
    [setConfig]
  );

  const moveCard = useCallback(
    (cardId: string, direction: 'up' | 'down') => {
      setConfig((prev) => {
        const index = prev.cards.findIndex((c) => c.id === cardId);
        if (index === -1) return prev;
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= prev.cards.length) return prev;
        const nextCards = [...prev.cards];
        const [removed] = nextCards.splice(index, 1);
        nextCards.splice(targetIndex, 0, removed);
        return { ...prev, cards: nextCards };
      });
    },
    [setConfig]
  );

  const sortCardsByTimeline = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      cards: sortCardsChronologically(prev.cards),
    }));
  }, [setConfig]);

  const restoreDefaults = useCallback(() => {
    setConfig(DEFAULT_SIMULATION_CONFIG);
    resetSimulation();
  }, [setConfig, resetSimulation]);

  const currentFloodStage = useMemo(() => {
    const stages = sortStagesAscending(config.floodStages);
    if (stages.length === 0) return null;
    let active = stages[0];
    for (const stage of stages) {
      if (progressPercent >= stage.thresholdPercent) {
        active = stage;
      }
    }
    return active;
  }, [config.floodStages, progressPercent]);

  const currentFloodStageIndex = useMemo(() => {
    const stages = sortStagesAscending(config.floodStages);
    if (!currentFloodStage) return 0;
    return Math.max(0, stages.findIndex((s) => s.id === currentFloodStage.id));
  }, [config.floodStages, currentFloodStage]);

  const waterLevelPercent = useMemo(() => {
    if (runtime.status === 'idle') return 0;
    return computeInterpolatedWaterLevel(progressPercent, config.floodStages);
  }, [runtime.status, progressPercent, config.floodStages]);

  const urgencyThresholds = useMemo(
    () => getEffectiveUrgencyThresholds(config),
    [config]
  );

  return {
    config,
    setConfig,
    runtime,
    elapsedMs,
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
  };
}
