import {
  AlertPriority,
  CardSoundConfig,
  CardType,
  FloodStage,
  ScenarioCard,
  SimulationConfig,
  SoundProfileId,
} from '../types/simulation';

export const SOUND_PROFILE_OPTIONS: {
  id: Exclude<SoundProfileId, 'custom'>;
  label: string;
  description: string;
}[] = [
  {
    id: 'weather_warning',
    label: 'Weather Warning',
    description: 'Restrained dual-tone alert pulse',
  },
  {
    id: 'critical_alert',
    label: 'Critical Alert',
    description: 'Urgent two-pulse emergency tone',
  },
  {
    id: 'breaking_news',
    label: 'Breaking News',
    description: 'Brief broadcast-style three-note sting',
  },
  {
    id: 'objective_chime',
    label: 'Objective Chime',
    description: 'Short, subtle task notification chime',
  },
  {
    id: 'subtle_pulse',
    label: 'Subtle Pulse',
    description: 'Soft informational notification ping',
  },
];

export function getDefaultSoundForCard(
  type: CardType,
  priority: AlertPriority
): CardSoundConfig {
  if (type === 'action') {
    return { enabled: true, profile: 'objective_chime', volume: 0.5 };
  }
  if (type === 'breaking_news') {
    return { enabled: true, profile: 'breaking_news', volume: 0.7 };
  }
  if (type === 'hazard') {
    return priority === 'critical'
      ? { enabled: true, profile: 'critical_alert', volume: 0.75 }
      : { enabled: true, profile: 'weather_warning', volume: 0.7 };
  }
  return { enabled: true, profile: 'subtle_pulse', volume: 0.45 };
}

export const PRESET_MEDIA_ASSETS = [
  {
    id: 'radar_storm_cell',
    label: 'El Niño Doppler Radar',
    type: 'image' as const,
    url: '/src/assets/images/radar_storm_cell_1796186935657.jpg',
  },
  {
    id: 'urban_drainage_flood',
    label: 'Storm Drain Runoff',
    type: 'image' as const,
    url: '/src/assets/images/urban_drainage_flood_1796186936508.jpg',
  },
];

export function derivePriorityFromType(type: CardType): AlertPriority {
  switch (type) {
    case 'breaking_news':
      return 'critical';
    case 'action':
    case 'hazard':
      return 'warning';
    case 'informational':
    default:
      return 'normal';
  }
}

export const DEFAULT_FLOOD_STAGES: FloodStage[] = [
  {
    id: 'stage_1',
    label: 'Storm approaching',
    description: 'Initial heavy weather advisories active.',
    thresholdPercent: 0,
    waterLevelPercent: 0,
  },
  {
    id: 'stage_2',
    label: 'Heavy rainfall',
    description: 'Sustained downpour increasing surface runoff.',
    thresholdPercent: 20,
    waterLevelPercent: 14,
  },
  {
    id: 'stage_3',
    label: 'Drainage overwhelmed',
    description: 'Local storm drains reaching capacity.',
    thresholdPercent: 45,
    waterLevelPercent: 34,
  },
  {
    id: 'stage_4',
    label: 'Rising water',
    description: 'Low-lying areas experiencing pooling water.',
    thresholdPercent: 70,
    waterLevelPercent: 58,
  },
  {
    id: 'stage_5',
    label: 'Flood emergency',
    description: 'Active flood conditions across vulnerable zones.',
    thresholdPercent: 86,
    waterLevelPercent: 76,
  },
];

export const DEFAULT_SCENARIO_CARDS: ScenarioCard[] = [
  {
    id: 'card_1',
    triggerRemainingSeconds: 150, // 02:30
    type: 'breaking_news',
    title: 'Severe Storm Approaching',
    description: 'Heavy rainfall and flooding are expected soon. Prepare your household.',
    priority: 'warning',
    mediaType: 'image',
    mediaUrl: '/src/assets/images/radar_storm_cell_1796186935657.jpg',
    sound: { enabled: true, profile: 'breaking_news', volume: 0.7 },
  },
  {
    id: 'card_2',
    triggerRemainingSeconds: 130, // 02:10
    type: 'action',
    title: 'Pack Your Go-Bag',
    description: 'Gather the following essentials:',
    priority: 'warning',
    mediaType: 'none',
    checklistEnabled: true,
    autoCompleteOnAllChecked: false,
    sound: { enabled: true, profile: 'objective_chime', volume: 0.5 },
    checklistItems: [
      { id: 'item_1', text: 'Drinking water' },
      { id: 'item_2', text: 'Nonperishable food' },
      { id: 'item_3', text: 'First-aid kit' },
      { id: 'item_4', text: 'Medication' },
      { id: 'item_5', text: 'Flashlight' },
      { id: 'item_6', text: 'Important documents' },
    ],
  },
  {
    id: 'card_3',
    triggerRemainingSeconds: 100, // 01:40
    type: 'breaking_news',
    title: 'Flash Flood Warning',
    description: 'Heavy rainfall is overwhelming local drainage systems.',
    priority: 'critical',
    mediaType: 'image',
    mediaUrl: '/src/assets/images/urban_drainage_flood_1796186936508.jpg',
    sound: { enabled: true, profile: 'weather_warning', volume: 0.75 },
  },
  {
    id: 'card_4',
    triggerRemainingSeconds: 75, // 01:15
    type: 'action',
    title: 'Clear the Drains',
    description: 'Remove leaves and debris from nearby storm drains.',
    priority: 'warning',
    mediaType: 'none',
    checklistEnabled: false,
    sound: { enabled: true, profile: 'objective_chime', volume: 0.5 },
  },
  {
    id: 'card_5',
    triggerRemainingSeconds: 45, // 00:45
    type: 'action',
    title: 'Deploy Sandbags',
    description: 'Protect vulnerable entry points from incoming water.',
    priority: 'warning',
    mediaType: 'none',
    checklistEnabled: false,
    sound: { enabled: true, profile: 'objective_chime', volume: 0.5 },
  },
  {
    id: 'card_6',
    triggerRemainingSeconds: 20, // 00:20
    type: 'hazard',
    title: 'Water Levels Rising',
    description: 'Low-lying areas are at increasing risk of flooding.',
    priority: 'critical',
    mediaType: 'none',
    sound: { enabled: true, profile: 'critical_alert', volume: 0.75 },
  },
];

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  title: 'Flood Preparedness Simulation',
  locationLabel: 'El Niño Storm Response',
  totalDurationSeconds: 150, // 2 minutes 30 seconds
  cards: DEFAULT_SCENARIO_CARDS,
  floodStages: DEFAULT_FLOOD_STAGES,
  alertPresentationMode: 'overlay',
  globalMute: false,
};
