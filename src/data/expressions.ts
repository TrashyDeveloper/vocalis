import { SfxTokenType, TtsModelId } from '../types/voice';

export interface VocalExpressionItem {
  id: string;
  token: string;
  label: string;
  category: 'breathing' | 'hesitation_pauses' | 'emotion_reactions' | 'micro_delivery';
  description: string;
  nativeFlashTts: boolean;
  nativeLiteTts: boolean;
}

export interface AudioMixerSfxItem {
  id: SfxTokenType;
  token: string;
  label: string;
  category: 'intercom' | 'interference' | 'analog_deck';
  description: string;
}

export const VOCAL_EXPRESSIONS: VocalExpressionItem[] = [
  // Breathing
  {
    id: 'breath',
    token: '<breath>',
    label: 'Natural Inhalation',
    category: 'breathing',
    description: 'Audible preparatory intake before a difficult or deliberate clause.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'heavy_breath',
    token: '<heavy breath>',
    label: 'Heavy Breathing',
    category: 'breathing',
    description: 'Labored or winded breath under physical exertion or panic.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'exhales',
    token: '<exhales>',
    label: 'Steady Exhale',
    category: 'breathing',
    description: 'Quiet release of tension before regaining composure.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'sigh',
    token: '<sigh>',
    label: 'Tired / Resigned Sigh',
    category: 'breathing',
    description: 'Exhausted or resigned breath drop.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  // Hesitation & Pauses
  {
    id: 'short_pause',
    token: '<short pause>',
    label: 'Short Beat Pause',
    category: 'hesitation_pauses',
    description: 'Brief thoughtful beat while checking notes or choosing words.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'long_pause',
    token: '<long pause>',
    label: 'Long Silence Pause',
    category: 'hesitation_pauses',
    description: 'Extended silence after a disturbing observation.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'em_dash',
    token: '—',
    label: 'Mid-Thought Break (—)',
    category: 'hesitation_pauses',
    description: 'Natural conversational interruption or abrupt course shift.',
    nativeFlashTts: true,
    nativeLiteTts: true,
  },
  {
    id: 'ellipsis',
    token: '...',
    label: 'Trailing Hesitation (...)',
    category: 'hesitation_pauses',
    description: 'Uncertain trailing off when struggling to articulate.',
    nativeFlashTts: true,
    nativeLiteTts: true,
  },
  // Reactions & Involuntary Bursts
  {
    id: 'throat_clearing',
    token: '<throat-clearing>',
    label: 'Throat Clearing',
    category: 'emotion_reactions',
    description: 'Subtle vocal adjustment before an official log or briefing.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'cough',
    token: '<cough>',
    label: 'Dry Cough',
    category: 'emotion_reactions',
    description: 'Involuntary dry cough from dust, fatigue, or dry air.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'chuckle',
    token: '<chuckle>',
    label: 'Quiet Chuckle',
    category: 'emotion_reactions',
    description: 'Wry, dry, or nervous quiet laugh.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'laugh',
    token: '<laugh>',
    label: 'Nervous / Candid Laugh',
    category: 'emotion_reactions',
    description: 'Audible laugh burst (best matched with style context).',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'gasp',
    token: '<gasp>',
    label: 'Startled Gasp',
    category: 'emotion_reactions',
    description: 'Sharp intake of breath reacting to an unexpected event.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'tsk',
    token: '<tsk>',
    label: 'Irritated Tsk',
    category: 'emotion_reactions',
    description: 'Subtle disapproval or impatience.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  // Micro-delivery / Backchanneling
  {
    id: 'mhm',
    token: '|mhm|',
    label: 'Backchannel |mhm|',
    category: 'micro_delivery',
    description: 'Quiet acknowledgement interjection in dialogue.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
  {
    id: 'yeah',
    token: '|yeah|',
    label: 'Backchannel |yeah|',
    category: 'micro_delivery',
    description: 'Conversational agreement overlap.',
    nativeFlashTts: true,
    nativeLiteTts: false,
  },
];

export const AUDIO_MIXER_SFX: AudioMixerSfxItem[] = [
  {
    id: 'chime_start',
    token: '[CHIME_START]',
    label: 'Intercom Start Chime',
    category: 'intercom',
    description: 'Clean 4-tone SCP-inspired opening announcement chime (E4-A4-C#5-E5).',
  },
  {
    id: 'chime_end',
    token: '[CHIME_END]',
    label: 'Intercom End Chime',
    category: 'intercom',
    description: 'Descending 2-tone PA sign-off chime with relay release.',
  },
  {
    id: 'mic_click',
    token: '[MIC_CLICK]',
    label: 'PTT Relay Click',
    category: 'intercom',
    description: 'Mechanical push-to-talk switch key click.',
  },
  {
    id: 'bzztt',
    token: '[BZZTT]',
    label: 'Electrical Arc (Bzztt)',
    category: 'interference',
    description: 'Sharp 110Hz/220Hz electrical interference buzz mixed into timeline.',
  },
  {
    id: 'static',
    token: '[STATIC_BURST]',
    label: 'Radio Squelch Burst',
    category: 'interference',
    description: 'Short high-band carrier static discharge.',
  },
  {
    id: 'glitch',
    token: '[GLITCH]',
    label: 'Telemetry Buffer Glitch',
    category: 'interference',
    description: 'Digital buffer stutter burst for corrupted archival clips.',
  },
  {
    id: 'alarm',
    token: '[ALARM_PULSE]',
    label: 'Facility Klaxon Pulse',
    category: 'intercom',
    description: 'Descending warning klaxon pulse.',
  },
  {
    id: 'cassette_play',
    token: '[CASSETTE_PLAY]',
    label: 'Cassette Deck Play',
    category: 'analog_deck',
    description: '80s/90s spring-latch Play button engagement clunk.',
  },
  {
    id: 'cassette_stop',
    token: '[CASSETTE_STOP]',
    label: 'Cassette Deck Stop',
    category: 'analog_deck',
    description: 'Heavy mechanical Stop head disengagement snap.',
  },
  {
    id: 'radio_scan',
    token: '[RADIO_SCAN]',
    label: 'AM/FM Dial Sweep',
    category: 'analog_deck',
    description: 'Heterodyne tuner whistle + FM band static sweep.',
  },
];

export function isExpressionSupportedOnModel(item: VocalExpressionItem, model: TtsModelId): boolean {
  return model === 'gemini-3.8-flash-tts' ? item.nativeFlashTts : item.nativeLiteTts;
}
