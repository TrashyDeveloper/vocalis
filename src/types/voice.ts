// Vocalis V4.0 — Comprehensive Workstation Type Architecture

export type GenerationMode = 'audition' | 'performance' | 'scene' | 'remaster';

export type WorkspaceSection =
  | 'scene-director'
  | 'multitrack'
  | 'studio'
  | 'voice-library'
  | 'character-designer'
  | 'performance-director'
  | 'sound-design'
  | 'scene-studio'
  | 'acoustic-lab'
  | 'sound-library'
  | 'mixing-mastering'
  | 'archives'
  | 'settings';

export type TtsModelId = 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';

export type VoiceSourceType = 'prebuilt' | 'library' | 'prompted' | 'replicated';

export interface VoiceCatalogEntry {
  id: string; // Real Gemini voice ID (e.g. 'Fenrir', 'algenib', 'en-gb-advisor-1', 'voice_abc123')
  displayName: string;
  type: VoiceSourceType;
  gender: 'male' | 'female' | 'neutral' | 'unknown';
  pitch: 'low' | 'medium' | 'high' | 'unknown';
  perceivedAge: 'young_adult' | 'adult' | 'middle_aged' | 'mature' | 'ageless';
  vocalWeight: 'light' | 'medium' | 'heavy';
  resonance: 'head' | 'balanced' | 'chest' | 'sub_bass';
  texture: 'smooth' | 'clear' | 'dry' | 'gravelly' | 'breathy' | 'raspy' | 'synthetic';
  accent: string;
  languageCode: string;
  regionCode?: string;
  expressiveness: 'restrained' | 'moderate' | 'dynamic';
  context: string;
  persona: string;
  description: string;
  suitability: string[];
  expireTime?: string;
  sampleAudioBase64?: string;
  sampleMimeType?: string;
  baseVoiceId?: string;
  promptUsed?: string;
  createdAt?: number;
}

// Layer A — Permanent Vocal Identity
export interface VocalIdentity {
  voiceId: string; // Real Gemini prebuilt, library, or custom 'voice_...' ID
  voiceLabel: string;
  perceivedAge: string;
  vocalRegister: 'bass' | 'baritone' | 'tenor' | 'alto' | 'mezzo' | 'soprano' | 'neutral';
  vocalWeight: 'light' | 'medium' | 'heavy';
  resonance: 'chest' | 'balanced' | 'throat' | 'nasal' | 'hollow' | 'head' | 'sub_bass';
  timbre: string;
  accent: string;
  languageCode: string;
  articulation: 'crisp' | 'conversational' | 'slurred' | 'clipped' | 'measured';
  naturalRasp: 'none' | 'subtle' | 'moderate' | 'heavy';
  vocalFry: 'none' | 'subtle' | 'noticeable';
  speakingHabits: string;
  characterName: string;
}

// Layer B — Emotional State
export type EmotionName =
  | 'neutral'
  | 'calm'
  | 'composed'
  | 'authoritative'
  | 'reassuring'
  | 'confused'
  | 'curious'
  | 'suspicious'
  | 'uneasy'
  | 'nervous'
  | 'anxious'
  | 'frightened'
  | 'startled'
  | 'distressed'
  | 'frustrated'
  | 'irritated'
  | 'angry'
  | 'restrained_anger'
  | 'exhausted'
  | 'disappointed'
  | 'sorrowful'
  | 'relieved'
  | 'excited'
  | 'amused'
  | 'sarcastic'
  | 'cynical'
  | 'detached'
  | 'solemn'
  | 'compassionate'
  | 'hopeful'
  | 'embarrassed'
  | 'hesitant'
  | 'determined';

export interface EmotionalState {
  primary: EmotionName;
  secondary?: EmotionName;
  blendWeight: number; // 0 to 1 influence of secondary
  intensity: number; // 0 to 1
}

// Layer C — Physical & Vocal State
export type PhysicalCondition =
  | 'rested'
  | 'tired'
  | 'sleep_deprived'
  | 'breathless'
  | 'drowsy'
  | 'dry_throat'
  | 'hoarse'
  | 'whispering'
  | 'soft_spoken'
  | 'under_stress'
  | 'emotionally_overwhelmed'
  | 'recovering_composure'
  | 'difficulty_finding_words';

// Layer D — Situational Context
export type SituationalContextId =
  | 'routine_research_log'
  | 'interviewing_entity'
  | 'unexpected_observation'
  | 'professional_under_pressure'
  | 'confidential_briefing'
  | 'speaking_to_frightened_colleague'
  | 'archival_statement'
  | 'discussing_unexplained_phenomenon'
  | 'official_administrative_announcement'
  | 'unreliable_radio_connection'
  | 'field_reconnaissance'
  | 'interrogation_response'
  | 'late_night_private_reflection'
  | 'emergency_evacuation_protocol';

// AI-Guided Performance Controls (mapped honestly to speechMetadata.style, distinct from Web Audio DSP)
export interface PerformanceControls {
  emotionalIntensity: number; // 0-100
  stress: number; // 0-100
  confidence: number; // 0-100
  composure: number; // 0-100
  energy: number; // 0-100
  fatigue: number; // 0-100
  breathiness: number; // 0-100
  urgency: number; // 0-100
  vocalProjection: number; // 0-100
  conversationalNaturalness: number; // 0-100
  hesitation: number; // 0-100
  articulationPrecision: number; // 0-100
  emotionalRestraint: number; // 0-100
  pacingIntent: number; // 0-100 (50 = natural conversational)
}

export type AcousticPresetId =
  | 'unprocessed'
  | 'studio_booth'
  | 'portable_recorder'
  | 'interview_room'
  | 'research_lab'
  | 'observation_chamber'
  | 'empty_office'
  | 'concrete_hallway'
  | 'underground_facility'
  | 'industrial_chamber'
  | 'facility_intercom'
  | 'handheld_radio'
  | 'telephone'
  | 'analog_cassette'
  | 'vintage_broadcast_radio'
  | 'cctv_mic'
  | 'archival_recording'
  | 'custom';

export type RoomImpulseProfile =
  | 'anechoic'
  | 'booth'
  | 'small_room'
  | 'lab'
  | 'office'
  | 'chamber'
  | 'concrete_corridor'
  | 'underground_vault'
  | 'industrial_hall';

export type MicColorationType =
  | 'flat_condenser'
  | 'warm_ribbon'
  | 'broadcast_dynamic'
  | 'mem_lapel'
  | 'intercom_horn'
  | 'handset_carbon'
  | 'cctv_pinhole'
  | 'cassette_electret';

export type BackgroundNoiseType =
  | 'none'
  | 'room_tone'
  | 'lab_hvac'
  | 'tape_hiss'
  | 'radio_carrier'
  | 'intercom_hum'
  | 'archival_crackle';

// Layer E — Independent Acoustic Processing Pipeline (17 Real Web Audio DSP Modules)
export interface AcousticSettings {
  preset: AcousticPresetId;
  bypassDSP: boolean; // True A/B comparison: raw unprocessed recording vs full DSP chain

  // Equalization (3-band + swept mid)
  bassBoost: number; // -12 to +12 dB (110 Hz lowshelf)
  midBoost: number; // -12 to +12 dB
  midFreq: number; // 400 to 4000 Hz
  trebleBoost: number; // -12 to +12 dB (7.5 kHz highshelf)

  // Dynamics & Gain Staging
  inputGainDb: number; // -12 to +12 dB
  compressorThreshold: number; // -40 to 0 dB
  compressorRatio: number; // 1 to 12
  deEsserAmount: number; // 0 to 1
  limiterEnabled: boolean;
  limiterCeilingDb: number; // -6 to -0.1 dB
  volume: number; // 0 to 1

  // Filtering & Bandwidth
  highpassFreq: number; // 20 to 800 Hz
  lowpassFreq: number; // 1800 to 20000 Hz
  radioBandpass: boolean; // Narrowband resonant radio midrange peak
  paBandpass: boolean; // Facility PA corridor acoustic shaping

  // Space & Time
  reverbAmount: number; // 0 to 1
  impulseProfile: RoomImpulseProfile;
  delayTimeMs: number; // 0 to 450 ms
  delayFeedback: number; // 0 to 0.65
  delayMix: number; // 0 to 0.6
  stereoPan: number; // -1 to +1
  distanceMeters: number; // 0.15 (close mic) to 8.0 (distant)

  // Analog, Tape & Coloration
  saturationDrive: number; // 0 to 1 (console/tube harmonic saturation)
  tapeSaturation: number; // 0 to 1
  wowFlutterAmount: number; // 0 to 1
  vintageRadioCassette: 'off' | 'cassette' | 'vintage_radio';
  micColoration: MicColorationType;
  backgroundNoiseType: BackgroundNoiseType;
  backgroundNoiseLevel: number; // 0 to 1

  // Timing & Pitch (decoupled via WSOLA time-stretcher!)
  playbackRate: number; // 0.7 to 1.35
  preservePitch: boolean; // true = change pace without altering vocal pitch

  // Intercom / Deck / Timeline Mechanics
  chimePrelude: boolean;
  chimeEnd: boolean;
  pttMicClick: boolean;
  cassetteMechanics: boolean;
}

export type CharacterCategory =
  | 'foundation_administration'
  | 'scientific_personnel'
  | 'facility_personnel'
  | 'fictional_organizations'
  | 'interview_narrative'
  | 'artificial_anomalous';

export interface CharacterEmotionPreset {
  id: string;
  label: string;
  emotion: EmotionalState;
  physicalState: PhysicalCondition;
  context: SituationalContextId;
  performance: Partial<PerformanceControls>;
  sampleLine: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  role: string;
  organization: string;
  category: CharacterCategory;
  summary: string;
  identity: VocalIdentity;
  defaultEmotion: EmotionalState;
  defaultPhysicalState: PhysicalCondition;
  defaultContext: SituationalContextId;
  defaultPerformance: PerformanceControls;
  defaultAcousticPreset: AcousticPresetId;
  acousticOverrides?: Partial<AcousticSettings>;
  emotionPresets: CharacterEmotionPreset[];
  isUserCreated?: boolean;
  tags: string[];
}

export type SfxTokenType =
  | 'chime_start'
  | 'chime_end'
  | 'mic_click'
  | 'bzztt'
  | 'static'
  | 'glitch'
  | 'alarm'
  | 'cassette_play'
  | 'cassette_stop'
  | 'radio_scan';

export interface TimelineSfxEvent {
  id: string;
  type: SfxTokenType;
  timeSeconds: number;
  label: string;
  sourceToken?: string;
}

export interface DialogueSegment {
  id: string;
  order: number;
  characterId: string;
  characterName: string;
  voiceId: string;
  dialogue: string;
  emotion: EmotionalState;
  physicalState: PhysicalCondition;
  context: SituationalContextId;
  performanceNote: string;
  performanceControls: PerformanceControls;
  pauseAfterMs: number;
  acousticPreset: AcousticPresetId;
  acousticOverrides?: Partial<AcousticSettings>;
  sfxCues: SfxTokenType[];
  volume: number; // 0 to 1.5
  mute: boolean;
  solo: boolean;
  // Synthesis state
  audioBlobKey?: string;
  duration?: number;
  modelUsed?: string;
  status: 'idle' | 'generating' | 'ready' | 'error';
  errorMessage?: string;
  compiledStyle?: string;
}

export interface PronunciationRule {
  id: string;
  term: string;
  spokenAs: string;
  caseSensitive: boolean;
  enabled: boolean;
}

export interface RecordedTake {
  id: string;
  projectId: string;
  folder: string;
  title: string;
  createdAt: number;
  mode: GenerationMode;
  text: string;
  compiledStyle: string;
  characterId: string;
  characterName: string;
  voiceId: string;
  modelUsed: string;
  source: 'gemini_neural' | 'browser_speech_preview';
  duration: number;
  sampleRate: number;
  audioBlobKey: string; // Stored in IndexedDB audioBlobs store (clean unprocessed source!)
  acousticSettings: AcousticSettings;
  sfxEvents: TimelineSfxEvent[];
  tags: string[];
  notes?: string;
  qaReport?: QaEvaluationReport;
}

export interface ProjectData {
  id: string;
  name: string;
  description: string;
  activeMode: GenerationMode;
  activeCharacterId: string;
  plainScript: string;
  dialogueMode: 'plain' | 'segments';
  segments: DialogueSegment[];
  folders: string[];
  pronunciationRules: PronunciationRule[];
  createdAt: number;
  updatedAt: number;
}

export interface QaCheckMetric {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  severity: 'pass' | 'warn' | 'fail';
}

export interface QaEvaluationReport {
  timestamp: number;
  peakDb: number;
  rmsDb: number;
  clippingSamples: number;
  durationSeconds: number;
  estimatedWordsPerMinute: number;
  unwantedMarkupDetected: string[];
  checks: QaCheckMetric[];
}

export interface DirectorAnalysisResult {
  sceneSummary: string;
  characterMotivation: string;
  recommendedEmotion: EmotionName;
  recommendedSecondaryEmotion?: EmotionName;
  recommendedPhysicalState: PhysicalCondition;
  recommendedContext: SituationalContextId;
  conciseSpeechStyle: string;
  performanceAdjustments: Partial<PerformanceControls>;
  recommendedAcousticPreset: AcousticPresetId;
  segmentProgression: Array<{
    phase: string;
    emotion: EmotionName;
    physicalState: PhysicalCondition;
    directionNote: string;
  }>;
  realismWarnings: string[];
}

// Backwards-compatible exports for existing references if needed
export interface VoiceArchetype {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  voiceName: string;
  timbreDescription: string;
  script: string;
  speechMetadataStyle: string;
  acousticPreset: AcousticPresetId;
  chimePrelude: boolean;
  chimeEnd?: boolean;
  pttMicClick: boolean;
  humanizeBreath: boolean;
  vintageRadioCassette?: 'off' | 'cassette' | 'vintage_radio';
  tapeHissAmount?: number;
  tapeFlutterAmount?: number;
  cassetteMechanics?: boolean;
  eq: { bass: number; mid: number; treble: number };
  pacingMultiplier: number;
  reverbAmount: number;
  paFilterEnabled: boolean;
  tags: string[];
}

// ============================================================================
// VOCALIS V5.0 — MULTI-PROVIDER CINEMATIC PRODUCTION & MULTITRACK ARCHITECTURE
// ============================================================================

export type AudioProviderId =
  | 'gemini_scene'
  | 'gemini_tts'
  | 'elevenlabs_sfx'
  | 'stable_audio'
  | 'local_dsp'
  | 'user_import';

export type ProductionWorkflowMode =
  | 'voice_only'
  | 'sfx_only'
  | 'complete_scene'
  | 'manual_production';

export type SessionSampleRate = 44100 | 48000;
export type SessionBitDepth = 16 | 24;

export interface ProviderStatusMap {
  geminiScene: { configured: boolean; model: string; label: string };
  geminiTts: { configured: boolean; models: string[]; nativeFormat: string; nativeSampleRate: number; label: string };
  elevenlabsSfx: { configured: boolean; models: string[]; maxDurationSec: number; preferredFormat: string; label: string };
  stableAudio: { configured: boolean; models: string[]; maxDurationSec: number; preferredFormat: string; label: string };
  localDsp: { configured: true; internalPrecision: string; exportSampleRates: number[]; exportBitDepths: number[]; label: string };
}

export type AcousticPerspectiveId =
  | 'studio_mic'
  | 'handheld_radio'
  | 'body_worn_mic'
  | 'portable_cassette'
  | 'digital_voice_recorder'
  | 'facility_intercom'
  | 'cctv_mic'
  | 'telephone'
  | 'laboratory_rig'
  | 'room_environment';

export type MultitrackTrackType =
  | 'dialogue_primary'
  | 'dialogue_secondary'
  | 'vocal_expressions'
  | 'foley_physical'
  | 'environmental_ambience'
  | 'mechanical_sounds'
  | 'radio_recording_fx'
  | 'anomalous_textures'
  | 'music_optional'
  | 'master_bus';

export type SoundAssetCategory =
  | 'foley_physical'
  | 'environmental_ambience'
  | 'mechanical_sounds'
  | 'recording_device'
  | 'human_vocal'
  | 'electronic_interference'
  | 'cinematic_texture'
  | 'anomalous_ambience';

export interface SoundAsset {
  id: string;
  name: string;
  category: SoundAssetCategory;
  prompt: string;
  provider: 'elevenlabs_sfx' | 'stable_audio' | 'local_dsp' | 'user_import';
  modelUsed: string;
  sourceFormat: string; // e.g. 'WAV (48 kHz 16-bit PCM)' or 'MP3 (192 kbps · 44.1 kHz)'
  sampleRate: number;
  channels: number;
  duration: number;
  audioBlobKey: string;
  favorite: boolean;
  loopable: boolean;
  isImported: boolean;
  promptHash?: string;
  tags: string[];
  createdAt: number;
}

export interface TimelineTrack {
  id: MultitrackTrackType;
  name: string;
  index: number;
  volume: number; // 0 to 1.5
  pan: number; // -1 to 1
  mute: boolean;
  solo: boolean;
  autoDuckOnDialogue: boolean;
  duckDepthDb: number; // e.g. -8 dB when dialogue plays
  defaultPerspective: AcousticPerspectiveId;
  isMaster?: boolean;
  reverbSend?: number; // 0 to 1 send to shared room reverb bus
  busId?: AudioBusId;
  automationPoints?: AutomationPoint[];
}

export interface TimelineClip {
  id: string;
  trackId: MultitrackTrackType;
  label: string;
  elementType:
    | 'dialogue'
    | 'vocal_expression'
    | 'foley'
    | 'ambience'
    | 'mechanical'
    | 'recording_artifact'
    | 'anomalous_texture'
    | 'silence'
    | 'transition'
    | 'music';
  provider: 'gemini_tts' | 'elevenlabs_sfx' | 'stable_audio' | 'local_dsp' | 'user_import';
  assetId?: string;
  audioBlobKey?: string;
  sourceFormat?: string;
  sourceSampleRate?: number;

  // Timing & fades
  startTimeSec: number;
  durationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve?: FadeCurveType;
  crossfadeSec: number;
  loop?: boolean;

  // Spatial & Mixing
  volume: number;
  gainTrimDb?: number;
  pan: number;
  distanceMeters: number;
  perspective: AcousticPerspectiveId;
  duckOnDialogue: boolean;
  reverbSend?: number;
  useSharedPerspective?: boolean;
  intentionalSilence?: boolean;
  allowOverlap?: boolean;
  automationPoints?: AutomationPoint[];
  signalMetrics?: ClipSignalMetrics;

  // Generation parameters
  speakerName?: string;
  voiceId?: string;
  spokenText?: string;
  emotion?: string;
  physicalState?: string;
  performanceStyle?: string;
  continuityState?: PerformanceContinuityState;
  soundPrompt?: string;
  localSfxToken?: string;

  // Status
  status: 'planned' | 'generating' | 'ready' | 'error' | 'silence';
  errorMessage?: string;
}

export interface ScenePlanElement {
  id: string;
  order: number;
  elementType: TimelineClip['elementType'];
  trackType: Exclude<MultitrackTrackType, 'master_bus'>;
  provider: 'gemini_tts' | 'elevenlabs_sfx' | 'stable_audio' | 'local_dsp';
  speakerName?: string;
  spokenText?: string;
  emotion?: string;
  physicalState?: string;
  performanceStyle?: string;
  soundPrompt?: string;
  localSfxToken?: string;
  startTimeSec: number;
  durationSec: number;
  volume: number;
  pan: number;
  distanceMeters: number;
  perspective: AcousticPerspectiveId;
  fadeInSec: number;
  fadeOutSec: number;
  duckOnDialogue: boolean;
  loop: boolean;
  allowOverlap?: boolean;
  intentionalSilence?: boolean;
  performanceContinuity?: PerformanceContinuityState;
  dependsOnId?: string;
  rationale: string;
}

export interface SceneProductionPlan {
  id: string;
  sceneTitle: string;
  rawScript: string;
  environmentSummary: string;
  recommendedPerspective: AcousticPerspectiveId;
  totalEstimatedDurationSec: number;
  detectedCharacters: Array<{
    name: string;
    role: string;
    trackSlot: 'dialogue_primary' | 'dialogue_secondary';
    vocalDirectionSummary: string;
    assignedVoiceId?: string;
  }>;
  mixingStrategySummary: string;
  elements: ScenePlanElement[];
  createdAt: number;
}

export interface MasterMixSettings {
  sampleRate: SessionSampleRate;
  bitDepth: SessionBitDepth;
  autoDuckingEnabled: boolean;
  dialoguePriorityBoostDb: number;
  ambienceDuckDepthDb: number;
  masterThresholdDb: number;
  masterRatio: number;
  limiterCeilingDb: number;
  masterBassDb: number;
  masterPresenceDb: number;
  masterAirDb: number;
}

// ============================================================================
// VOCALIS V6.0 — SEAMLESS POST-PRODUCTION, SHARED BUSES & SIGNAL INTELLIGENCE
// ============================================================================

export type ProductionQualityMode =
  | 'raw_assembly'
  | 'professional_production'
  | 'manual_studio';

export type FadeCurveType = 'linear' | 'equal_power' | 'exponential' | 's_curve';

export type AudioBusId =
  | 'dialogue_bus'
  | 'vocal_fx_bus'
  | 'foley_bus'
  | 'ambience_bus'
  | 'mechanical_bus'
  | 'radio_fx_bus'
  | 'master_perspective_bus';

export interface AutomationPoint {
  id: string;
  timeSec: number;
  volume: number; // 0 to 1.5 linear multiplier
  pan?: number; // -1 to 1
}

export interface ClipSignalMetrics {
  durationSec: number;
  sampleRate: number;
  channels: number;
  peakDb: number;
  rmsDb: number;
  crestFactorDb: number;
  leadingSilenceSec: number;
  trailingSilenceSec: number;
  speechOnsetSec: number;
  speechEndSec: number;
  clippingSamples: number;
  recommendedGainTrimDb: number;
  waveformPeaks: number[]; // 0..1 normalized envelope bins for real timeline rendering
}

export interface TrackAutomationPatch {
  fadeCurve?: FadeCurveType;
  reverbSend?: number; // 0 to 1 send to shared room convolver
  busId?: AudioBusId;
  automationPoints?: AutomationPoint[];
}

export interface ClipPostProductionExtensions {
  fadeCurve?: FadeCurveType;
  gainTrimDb?: number; // Non-destructive loudness leveling trim
  reverbSend?: number; // Override send to shared environmental reverb bus
  useSharedPerspective?: boolean; // Route through continuous recording device perspective
  intentionalSilence?: boolean; // True digital dropout / mic off vs conversational pause
  allowOverlap?: boolean;
  signalMetrics?: ClipSignalMetrics;
  automationPoints?: AutomationPoint[];
  continuityGroupId?: string;
}

export interface SharedBusSettings {
  // Shared Environmental Room Reverb (Bus 7)
  sharedReverbEnabled: boolean;
  sharedRoomProfile: RoomImpulseProfile;
  sharedReverbReturnLevel: number; // 0 to 1.2
  sharedReverbPreDelayMs: number; // 0 to 80 ms

  // Shared Persistent Recording Device Perspective (Bus 8)
  devicePerspectiveEnabled: boolean;
  devicePerspectiveId: AcousticPerspectiveId;
  continuousRoomToneLevel: number; // 0 to 0.4 subtle continuous room air bed
  deviceNoiseFloorLevel: number; // 0 to 0.5 continuous mic/tape/RF floor
  deviceSaturation: number; // 0 to 1
  deviceWowFlutter: number; // 0 to 1

  // Individual Bus Gains (0 to 1.5)
  busGains: Record<AudioBusId, number>;
}

export interface PerformanceContinuityState {
  emotion: EmotionName;
  confidence: number; // 0-100
  composure: number; // 0-100
  energy: number; // 0-100
  fatigue: number; // 0-100
  speakingIntensity: number; // 0-100
  speakingPace: number; // 0-100
  vocalProjection: number; // 0-100
}

export interface PostProductionClipDecision {
  clipId: string;
  startTimeSec: number;
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: FadeCurveType;
  gainTrimDb: number;
  reverbSend: number;
  pan: number;
  duckOnDialogue: boolean;
  reason: string;
}

export interface PostProductionPlan {
  id: string;
  summary: string;
  recommendedPerspective: AcousticPerspectiveId;
  recommendedRoomProfile: RoomImpulseProfile;
  pacingNotes: string;
  clipDecisions: PostProductionClipDecision[];
  ambienceAutomation: AutomationPoint[];
  createdAt: number;
}

export interface SceneQaCheckItem {
  id: string;
  category: 'technical' | 'continuity';
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  measuredValue?: string;
}

export interface SceneQaAuditReport {
  timestamp: number;
  overallScore: number; // 0-100 technical + continuity telemetry score
  renderedPeakDb: number;
  renderedRmsDb: number;
  clippingSamples: number;
  totalDurationSec: number;
  dialogueLoudnessSpreadDb: number;
  checks: SceneQaCheckItem[];
}

export interface TrackMeterReading {
  trackId: MultitrackTrackType;
  rmsDb: number;
  peakDb: number;
  peakHoldDb: number;
  gainReductionDb: number;
}


