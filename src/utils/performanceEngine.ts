import {
  EmotionalState,
  EmotionName,
  PerformanceControls,
  PhysicalCondition,
  PronunciationRule,
  QaCheckMetric,
  QaEvaluationReport,
  SituationalContextId,
  TtsModelId,
  VocalIdentity,
} from '../types/voice';

export const EMOTION_OPTIONS: Array<{ id: EmotionName; label: string; group: string }> = [
  { id: 'neutral', label: 'Neutral', group: 'Baseline' },
  { id: 'calm', label: 'Calm', group: 'Baseline' },
  { id: 'composed', label: 'Composed', group: 'Baseline' },
  { id: 'authoritative', label: 'Authoritative', group: 'Control' },
  { id: 'reassuring', label: 'Reassuring', group: 'Warmth' },
  { id: 'determined', label: 'Determined', group: 'Control' },
  { id: 'curious', label: 'Curious', group: 'Inquiry' },
  { id: 'confused', label: 'Confused', group: 'Inquiry' },
  { id: 'suspicious', label: 'Suspicious', group: 'Tension' },
  { id: 'uneasy', label: 'Uneasy', group: 'Tension' },
  { id: 'nervous', label: 'Nervous', group: 'Tension' },
  { id: 'anxious', label: 'Anxious', group: 'Tension' },
  { id: 'hesitant', label: 'Hesitant', group: 'Tension' },
  { id: 'frightened', label: 'Frightened', group: 'Fear' },
  { id: 'startled', label: 'Startled', group: 'Fear' },
  { id: 'distressed', label: 'Distressed', group: 'Fear' },
  { id: 'frustrated', label: 'Frustrated', group: 'Conflict' },
  { id: 'irritated', label: 'Irritated', group: 'Conflict' },
  { id: 'angry', label: 'Angry', group: 'Conflict' },
  { id: 'restrained_anger', label: 'Restrained Anger', group: 'Conflict' },
  { id: 'exhausted', label: 'Exhausted', group: 'Weariness' },
  { id: 'disappointed', label: 'Disappointed', group: 'Weariness' },
  { id: 'sorrowful', label: 'Sorrowful', group: 'Weariness' },
  { id: 'detached', label: 'Detached', group: 'Cold' },
  { id: 'solemn', label: 'Solemn', group: 'Gravity' },
  { id: 'cynical', label: 'Cynical', group: 'Edge' },
  { id: 'sarcastic', label: 'Sarcastic', group: 'Edge' },
  { id: 'amused', label: 'Amused', group: 'Lightness' },
  { id: 'relieved', label: 'Relieved', group: 'Warmth' },
  { id: 'compassionate', label: 'Compassionate', group: 'Warmth' },
  { id: 'hopeful', label: 'Hopeful', group: 'Warmth' },
  { id: 'excited', label: 'Excited', group: 'Energy' },
  { id: 'embarrassed', label: 'Embarrassed', group: 'Vulnerability' },
];

export const PHYSICAL_STATE_OPTIONS: Array<{ id: PhysicalCondition; label: string; actingCue: string }> = [
  { id: 'rested', label: 'Rested & Steady', actingCue: 'clear vocal support and steady breath' },
  { id: 'tired', label: 'Tired', actingCue: 'slightly lower vocal energy and unhurried tired phrasing' },
  { id: 'sleep_deprived', label: 'Sleep-Deprived', actingCue: 'heavy, frayed focus with quiet tired pauses' },
  { id: 'breathless', label: 'Breathless / Winded', actingCue: 'audible shallow breaths between shorter phrases' },
  { id: 'drowsy', label: 'Drowsy', actingCue: 'soft, unhurried, half-awake vocal weight' },
  { id: 'dry_throat', label: 'Dry Throat', actingCue: 'tight, slightly parched articulation and quiet restraint' },
  { id: 'hoarse', label: 'Hoarse', actingCue: 'worn, slightly strained vocal cords with gentle rasp' },
  { id: 'whispering', label: 'Whispering', actingCue: 'hushed, low-volume breathy speech keeping voice hidden' },
  { id: 'soft_spoken', label: 'Soft-Spoken', actingCue: 'quiet, intimate projection never raising volume' },
  { id: 'under_stress', label: 'Speaking Under Stress', actingCue: 'tightened chest tension while forcing measured clarity' },
  { id: 'emotionally_overwhelmed', label: 'Emotionally Overwhelmed', actingCue: 'fragile cadence holding back emotion mid-sentence' },
  { id: 'recovering_composure', label: 'Recovering Composure', actingCue: 'shaken breath slowly steadying back into control' },
  { id: 'difficulty_finding_words', label: 'Difficulty Finding Words', actingCue: 'thoughtful hesitations and searching mid-sentence pauses' },
];

export const SITUATIONAL_CONTEXT_OPTIONS: Array<{ id: SituationalContextId; label: string; actingCue: string }> = [
  { id: 'routine_research_log', label: 'Recording a routine research log', actingCue: 'speaking candidly into a field recorder as part of daily procedure' },
  { id: 'interviewing_entity', label: 'Interviewing an anomalous entity', actingCue: 'patient, attentive interviewer keeping careful composure across the table' },
  { id: 'unexpected_observation', label: 'Reporting an unexpected observation', actingCue: 'reacting aloud in real time to something that should not be happening' },
  { id: 'professional_under_pressure', label: 'Remaining professional under pressure', actingCue: 'deliberately holding professional calm despite rising external threat' },
  { id: 'confidential_briefing', label: 'Delivering a confidential briefing', actingCue: 'closed-door direct seriousness with zero wasted ornament' },
  { id: 'speaking_to_frightened_colleague', label: 'Speaking to a frightened colleague', actingCue: 'grounding someone nearby with quiet human steadiness' },
  { id: 'archival_statement', label: 'Recording an archival statement', actingCue: 'clear, dignified statement recorded for future review' },
  { id: 'discussing_unexplained_phenomenon', label: 'Quietly discussing an unexplained phenomenon', actingCue: 'low, earnest conversational inquiry grappling with impossible facts' },
  { id: 'official_administrative_announcement', label: 'Official administrative announcement', actingCue: 'clean, neutral institutional authority meant to be understood clearly' },
  { id: 'unreliable_radio_connection', label: 'Unreliable radio connection', actingCue: 'crisp, disciplined tactical phrases pitched to cut through interference' },
  { id: 'field_reconnaissance', label: 'Field reconnaissance report', actingCue: 'alert, observant quiet voice reporting live surroundings' },
  { id: 'interrogation_response', label: 'Interrogation / Questioning', actingCue: 'guarded, tense exchange weighing every word carefully' },
  { id: 'late_night_private_reflection', label: 'Late-night private reflection', actingCue: 'intimate, unguarded quiet speech after hours' },
  { id: 'emergency_evacuation_protocol', label: 'Emergency evacuation protocol', actingCue: 'calm, unpanicked institutional gravity conveying serious danger clearly' },
];

export const DEFAULT_PRONUNCIATION_RULES: PronunciationRule[] = [
  { id: 'rule_scp', term: 'SCP', spokenAs: 'S-C-P', caseSensitive: true, enabled: true },
  { id: 'rule_mtf', term: 'MTF', spokenAs: 'M-T-F', caseSensitive: true, enabled: true },
  { id: 'rule_goc', term: 'GOC', spokenAs: 'G-O-C', caseSensitive: true, enabled: true },
  { id: 'rule_raisa', term: 'RAISA', spokenAs: 'Rye-sah', caseSensitive: true, enabled: true },
  { id: 'rule_o5', term: 'O5', spokenAs: 'O-Five', caseSensitive: true, enabled: true },
  { id: 'rule_dclass', term: 'D-Class', spokenAs: 'D Class', caseSensitive: false, enabled: true },
  { id: 'rule_pa', term: 'PA', spokenAs: 'P-A', caseSensitive: true, enabled: true },
  { id: 'rule_keter', term: 'Keter', spokenAs: 'Keh-ter', caseSensitive: false, enabled: false },
];

/**
 * Compiles the 5-layer Performance Architecture (Identity + Emotion + Physical + Context + AI Direction Controls)
 * into a concise, model-compatible Gemini 3.8 TTS `speechMetadata.style` string.
 * Note: Acoustic environment (Layer E) is kept strictly separate in the Web Audio DSP pipeline!
 */
export function compileSpeechMetadataStyle(
  identity: VocalIdentity,
  emotion: EmotionalState,
  physical: PhysicalCondition,
  context: SituationalContextId,
  controls: PerformanceControls,
  sceneNote?: string
): string {
  const parts: string[] = [];

  // Layer A: Vocal Identity (important especially for prebuilt voices; custom prompted voices already carry core identity)
  if (!identity.voiceId.startsWith('voice_')) {
    parts.push(
      `${identity.perceivedAge} ${identity.accent} speaker, ${identity.timbre}, ${identity.articulation} articulation`
    );
  } else {
    parts.push(`${identity.articulation} natural human delivery`);
  }

  // Layer B: Emotional State & Nuanced Blend
  const primaryLabel = EMOTION_OPTIONS.find((e) => e.id === emotion.primary)?.label || emotion.primary;
  const secondaryLabel = emotion.secondary
    ? EMOTION_OPTIONS.find((e) => e.id === emotion.secondary)?.label || emotion.secondary
    : null;

  if (secondaryLabel && emotion.blendWeight >= 0.15) {
    parts.push(`emotionally ${primaryLabel.toLowerCase()} mixed with subtle ${secondaryLabel.toLowerCase()}`);
  } else {
    parts.push(`genuinely ${primaryLabel.toLowerCase()}`);
  }

  if (controls.emotionalRestraint >= 75) {
    parts.push('understated and tightly restrained without melodrama');
  } else if (controls.emotionalIntensity >= 70) {
    parts.push('visibly affected and emotionally charged');
  }

  // Layer C: Physical & Vocal State
  const physCue = PHYSICAL_STATE_OPTIONS.find((p) => p.id === physical)?.actingCue;
  if (physCue && physical !== 'rested') {
    parts.push(physCue);
  } else if (controls.fatigue >= 60) {
    parts.push('tired low-energy breathing');
  }

  // Layer D: Situational Context
  const ctxCue = SITUATIONAL_CONTEXT_OPTIONS.find((c) => c.id === context)?.actingCue;
  if (ctxCue) {
    parts.push(ctxCue);
  }

  // Nuanced delivery modifiers from 14 Performance Controls
  const modifiers: string[] = [];
  if (controls.conversationalNaturalness >= 75) {
    modifiers.push('conversational organic rhythm, realistic human imperfections');
  } else if (controls.conversationalNaturalness <= 30) {
    modifiers.push('clean even machine-like cadence');
  }

  if (controls.hesitation >= 55) {
    modifiers.push('natural searching hesitations');
  }
  if (controls.stress >= 60 && controls.composure >= 65) {
    modifiers.push('trying to stay composed under stress');
  } else if (controls.stress >= 70) {
    modifiers.push('tense anxious energy');
  }

  if (controls.pacingIntent <= 38) {
    modifiers.push('unhurried deliberate pacing');
  } else if (controls.pacingIntent >= 68) {
    modifiers.push('brisk alert pacing');
  }

  if (controls.breathiness >= 60 && physical !== 'whispering') {
    modifiers.push('soft breathy vocal closeness');
  }

  if (modifiers.length > 0) {
    parts.push(modifiers.join(', '));
  }

  if (sceneNote && sceneNote.trim()) {
    parts.push(sceneNote.trim());
  }

  return parts.join('. ').slice(0, 580);
}

/**
 * Applies active pronunciation dictionary rules strictly to matching terms without corrupting surrounding text.
 */
export function applyPronunciationDictionary(text: string, rules: PronunciationRule[]): string {
  let out = text;
  for (const rule of rules) {
    if (!rule.enabled || !rule.term.trim() || !rule.spokenAs.trim()) continue;
    const escaped = rule.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const flags = rule.caseSensitive ? 'g' : 'gi';
    // Match whole word/acronym boundaries, avoiding tags inside <...> or [...]
    const regex = new RegExp(`(?<!<[^>]*)\\b${escaped}\\b(?![^<]*>)`, flags);
    out = out.replace(regex, rule.spokenAs);
  }
  return out;
}

/**
 * Context-Sensitive Local Realism Helper (replaces old alternating breath insertion):
 * Only inserts a breath or short pause where clause length, stress, or fatigue justifies it,
 * and cleans up unsupported tags for Lite TTS.
 */
export function applyContextSensitiveRealism(
  text: string,
  emotion: EmotionName,
  physical: PhysicalCondition,
  model: TtsModelId
): string {
  if (model !== 'gemini-3.8-flash-tts') {
    // Lite model does not reliably render <breath> markup—use natural punctuation pauses instead
    return text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  }

  const trimmed = text.trim();
  if (!trimmed) return trimmed;

  // Split by sentence while preserving existing tags
  const sentences = trimmed.split(/(?<=[.!?])\s+/);
  const needsHeavyBreath = physical === 'breathless' || emotion === 'frightened' || emotion === 'distressed';
  const needsTiredExhale = physical === 'sleep_deprived' || physical === 'tired' || emotion === 'exhausted';
  const needsHesitation = physical === 'difficulty_finding_words' || emotion === 'confused' || emotion === 'hesitant';

  return sentences
    .map((sentence, idx) => {
      if (/<(breath|heavy breath|sigh|exhales|short pause|long pause|gasp|cough|throat-clearing)>/i.test(sentence)) {
        return sentence;
      }
      // Never robotically inject before every single sentence
      if (idx === 0 && (needsTiredExhale || physical === 'recovering_composure')) {
        return `<breath> ${sentence}`;
      }
      if (idx > 0 && sentence.length > 95) {
        if (needsHeavyBreath) return `<heavy breath> ${sentence}`;
        if (needsHesitation) return `<short pause> ${sentence}`;
        return `<breath> ${sentence}`;
      }
      return sentence;
    })
    .join(' ');
}

/**
 * Computes actual AudioBuffer signal telemetry and script QA metrics without fabricated scores.
 */
export function evaluateAudioAndScriptQa(
  buffer: AudioBuffer,
  rawScript: string,
  cleanTranscript: string,
  strippedTags: string[]
): QaEvaluationReport {
  const left = buffer.getChannelData(0);
  let peak = 0;
  let sumSq = 0;
  let clippingSamples = 0;

  for (let i = 0; i < left.length; i++) {
    const abs = Math.abs(left[i]);
    if (abs > peak) peak = abs;
    if (abs >= 0.995) clippingSamples++;
    sumSq += left[i] * left[i];
  }

  const rms = Math.sqrt(sumSq / Math.max(1, left.length));
  const peakDb = peak > 0 ? 20 * Math.log10(peak) : -96;
  const rmsDb = rms > 0 ? 20 * Math.log10(rms) : -96;

  const words = cleanTranscript.replace(/<[^>]+>/g, '').trim().split(/\s+/).filter(Boolean).length;
  const wpm = buffer.duration > 0 ? Math.round((words / buffer.duration) * 60) : 0;

  // Detect any leftover parenthetical stage instructions like (whispering) that Gemini treats as verbatim spoken text
  const parentheticals = rawScript.match(/\([^)]{3,40}\)/g) || [];
  const unwantedMarkupDetected = [...strippedTags, ...parentheticals];

  const checks: QaCheckMetric[] = [
    {
      id: 'clipping',
      label: 'Headroom & Anti-Clipping',
      passed: clippingSamples === 0 && peakDb <= -0.2,
      severity: clippingSamples > 12 ? 'fail' : clippingSamples > 0 ? 'warn' : 'pass',
      detail:
        clippingSamples === 0
          ? `Clean peak at ${peakDb.toFixed(1)} dBFS with zero clipped samples.`
          : `${clippingSamples} samples reached digital full-scale (peak ${peakDb.toFixed(1)} dBFS).`,
    },
    {
      id: 'loudness',
      label: 'Signal Presence (RMS)',
      passed: rmsDb > -38 && rmsDb < -8,
      severity: rmsDb <= -42 ? 'fail' : 'pass',
      detail: `Integrated RMS level ${rmsDb.toFixed(1)} dBFS over ${buffer.duration.toFixed(2)}s.`,
    },
    {
      id: 'pacing',
      label: 'Human Speech Cadence',
      passed: wpm >= 75 && wpm <= 195,
      severity: wpm === 0 ? 'fail' : wpm < 70 || wpm > 205 ? 'warn' : 'pass',
      detail: `${wpm} spoken words/min (${words} words in ${buffer.duration.toFixed(1)}s).`,
    },
    {
      id: 'markup',
      label: 'Verbatim Transcript Hygiene',
      passed: unwantedMarkupDetected.length === 0,
      severity: parentheticals.length > 0 ? 'warn' : 'pass',
      detail:
        unwantedMarkupDetected.length === 0
          ? 'No unsupported brackets or unspoken stage instructions detected in transcript.'
          : `Detected non-spoken cues: ${unwantedMarkupDetected.join(', ')}.`,
    },
  ];

  return {
    timestamp: Date.now(),
    peakDb: Number(peakDb.toFixed(2)),
    rmsDb: Number(rmsDb.toFixed(2)),
    clippingSamples,
    durationSeconds: Number(buffer.duration.toFixed(2)),
    estimatedWordsPerMinute: wpm,
    unwantedMarkupDetected,
    checks,
  };
}
