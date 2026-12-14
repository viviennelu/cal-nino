import { ObjectiveStatus, ScenarioCard } from '../types/simulation';

/**
 * Returns cards ordered chronologically by trigger timestamp (highest remaining time first).
 * Array.prototype.sort is stable in ES2019+, preserving Admin ordering on ties.
 */
export function sortCardsChronologically(cards: ScenarioCard[]): ScenarioCard[] {
  return [...cards].sort((a, b) => b.triggerRemainingSeconds - a.triggerRemainingSeconds);
}

export interface SequencedObjectiveEntry {
  card: ScenarioCard;
  sequenceNumber: number; // 1-based position in the objective sequence
  status: ObjectiveStatus;
}

export interface ObjectiveSequenceState {
  orderedObjectives: SequencedObjectiveEntry[];
  /** Currently active objective (strictly the FIRST incomplete objective whose time has arrived). */
  activeObjective: ScenarioCard | null;
  activeObjectiveNumber: number | null;
  /** Objectives whose scheduled time has passed but an earlier objective is still incomplete. */
  pendingObjectives: ScenarioCard[];
  /** Objectives whose scheduled time has not yet arrived. */
  awaitingObjectives: ScenarioCard[];
  completedCount: number;
  totalCount: number;
  remainingCount: number;
  progressPercent: number;
  allCompleted: boolean;
}

/**
 * Computes strict sequential objective state:
 * - Only ONE objective can be active at a time.
 * - Objective N+1 NEVER replaces Objective N just because its scheduled time passed.
 * - Once Objective N is explicitly completed, Objective N+1 activates immediately if its
 *   scheduled time has already passed (triggered), or waits in timer-first view if not.
 */
export function computeObjectiveSequence(
  cards: ScenarioCard[],
  triggeredCardIds: string[],
  completedTaskIds: string[]
): ObjectiveSequenceState {
  const orderedActionCards = sortCardsChronologically(
    cards.filter((c) => c.type === 'action')
  );

  const triggeredSet = new Set(triggeredCardIds);
  const completedSet = new Set(completedTaskIds);

  let activeObjective: ScenarioCard | null = null;
  let activeObjectiveNumber: number | null = null;
  let foundFirstIncomplete = false;
  const pendingObjectives: ScenarioCard[] = [];
  const awaitingObjectives: ScenarioCard[] = [];
  let completedCount = 0;

  const orderedObjectives: SequencedObjectiveEntry[] = orderedActionCards.map((card, idx) => {
    const sequenceNumber = idx + 1;

    if (completedSet.has(card.id)) {
      completedCount += 1;
      return { card, sequenceNumber, status: 'completed' };
    }

    const isTriggered = triggeredSet.has(card.id);

    if (!foundFirstIncomplete) {
      foundFirstIncomplete = true;
      if (isTriggered) {
        activeObjective = card;
        activeObjectiveNumber = sequenceNumber;
        return { card, sequenceNumber, status: 'active' };
      }
      awaitingObjectives.push(card);
      return { card, sequenceNumber, status: 'awaiting' };
    }

    // Later incomplete objective: never active until earlier objectives are complete
    if (isTriggered) {
      pendingObjectives.push(card);
      return { card, sequenceNumber, status: 'pending' };
    }

    awaitingObjectives.push(card);
    return { card, sequenceNumber, status: 'awaiting' };
  });

  const totalCount = orderedActionCards.length;
  const remainingCount = Math.max(0, totalCount - completedCount);
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    orderedObjectives,
    activeObjective,
    activeObjectiveNumber,
    pendingObjectives,
    awaitingObjectives,
    completedCount,
    totalCount,
    remainingCount,
    progressPercent,
    allCompleted: totalCount > 0 && remainingCount === 0,
  };
}

export interface AlertQueueState {
  /** Chronological list of all triggered, unacknowledged alerts. */
  unacknowledgedAlerts: ScenarioCard[];
  /** Oldest unacknowledged alert; stays on top until explicitly acknowledged. */
  activeAlert: ScenarioCard | null;
  /** Number of additional unacknowledged alerts waiting behind activeAlert. */
  queuedAlertsCount: number;
}

/**
 * Computes the emergency alert queue strictly in chronological arrival order.
 * New alerts never overwrite or discard an unacknowledged active alert.
 */
export function computeAlertQueue(
  cards: ScenarioCard[],
  triggeredCardIds: string[],
  acknowledgedAlertIds: string[]
): AlertQueueState {
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const acknowledgedSet = new Set(acknowledgedAlertIds);

  const triggeredAlerts: ScenarioCard[] = [];
  for (const id of triggeredCardIds) {
    const card = cardById.get(id);
    if (card && card.type !== 'action' && !acknowledgedSet.has(card.id)) {
      triggeredAlerts.push(card);
    }
  }

  // Ensure chronological stability if triggered together
  const unacknowledgedAlerts = sortCardsChronologically(triggeredAlerts);
  const activeAlert = unacknowledgedAlerts[0] ?? null;

  return {
    unacknowledgedAlerts,
    activeAlert,
    queuedAlertsCount: Math.max(0, unacknowledgedAlerts.length - 1),
  };
}
