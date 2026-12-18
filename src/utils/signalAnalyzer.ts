import {
  ClipSignalMetrics,
  SceneQaAuditReport,
  SceneQaCheckItem,
  SharedBusSettings,
  TimelineClip,
  TimelineTrack,
} from '../types/voice';

/**
 * Genuine Web Audio Signal Analyzer:
 * Extracts real waveform peaks, RMS/peak loudness, leading/trailing digital silence,
 * speech onset/end boundaries, clipping detection, and non-destructive loudness matching.
 */
export function analyzeAudioBuffer(
  buffer: AudioBuffer,
  waveformBins = 140,
  targetDialogueRmsDb = -18.5
): ClipSignalMetrics {
  const sampleRate = buffer.sampleRate || 48000;
  const numChannels = buffer.numberOfChannels || 1;
  const length = buffer.length || 1;
  const left = buffer.getChannelData(0);
  const right = numChannels > 1 ? buffer.getChannelData(1) : left;

  let peakAbs = 0;
  let sumSq = 0;
  let clippingSamples = 0;

  for (let i = 0; i < length; i++) {
    const mono = 0.5 * (left[i] + right[i]);
    const abs = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (abs > peakAbs) peakAbs = abs;
    if (abs >= 0.992) clippingSamples++;
    sumSq += mono * mono;
  }

  const rms = Math.sqrt(sumSq / length);
  const peakDb = peakAbs > 1e-6 ? 20 * Math.log10(peakAbs) : -96;
  const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
  const crestFactorDb = Math.max(0, peakDb - rmsDb);

  // Measure speech/sound activity envelope in 10ms frames to preserve quiet breaths while trimming dead padding
  const frameSize = Math.max(1, Math.floor(sampleRate * 0.01));
  const numFrames = Math.ceil(length / frameSize);
  const silenceThresh = Math.max(0.0022, rms * 0.075); // adaptive threshold (~-53 dBFS or -22 dB below clip RMS)

  let firstActiveFrame = 0;
  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(length, start + frameSize);
    let fPeak = 0;
    for (let i = start; i < end; i++) {
      const a = Math.abs(left[i]);
      if (a > fPeak) fPeak = a;
    }
    if (fPeak > silenceThresh) {
      firstActiveFrame = f;
      break;
    }
  }

  let lastActiveFrame = numFrames - 1;
  for (let f = numFrames - 1; f >= firstActiveFrame; f--) {
    const start = f * frameSize;
    const end = Math.min(length, start + frameSize);
    let fPeak = 0;
    for (let i = start; i < end; i++) {
      const a = Math.abs(left[i]);
      if (a > fPeak) fPeak = a;
    }
    if (fPeak > silenceThresh) {
      lastActiveFrame = f;
      break;
    }
  }

  // Keep subtle 45ms pre-roll and 80ms post-roll around actual breath/onset so syllables & breaths are NEVER clipped
  const rawLeadSec = (firstActiveFrame * frameSize) / sampleRate;
  const rawEndSec = Math.min(buffer.duration, ((lastActiveFrame + 1) * frameSize) / sampleRate);
  const leadingSilenceSec = Math.max(0, Number((rawLeadSec - 0.045).toFixed(3)));
  const trailingSilenceSec = Math.max(0, Number((buffer.duration - Math.min(buffer.duration, rawEndSec + 0.08)).toFixed(3)));

  // Extract real normalized waveform bins for timeline visualization
  const step = Math.max(1, Math.floor(length / waveformBins));
  const waveformPeaks: number[] = [];
  for (let b = 0; b < waveformBins; b++) {
    const start = b * step;
    const end = Math.min(length, start + step);
    let binPeak = 0;
    for (let i = start; i < end; i++) {
      const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      if (a > binPeak) binPeak = a;
    }
    waveformPeaks.push(Number(Math.min(1, binPeak).toFixed(3)));
  }

  // Gentle loudness matching trim (never brickwall-normalizes whispers into shouts; capped +/- 5.5 dB)
  let recommendedGainTrimDb = 0;
  if (rmsDb > -48 && rmsDb < -8) {
    const diff = targetDialogueRmsDb - rmsDb;
    // Apply 65% of diff so whisper-vs-shout dynamics remain believable
    recommendedGainTrimDb = Number(Math.max(-5.5, Math.min(5.5, diff * 0.65)).toFixed(2));
  }

  return {
    durationSec: Number(buffer.duration.toFixed(3)),
    sampleRate,
    channels: numChannels,
    peakDb: Number(peakDb.toFixed(2)),
    rmsDb: Number(rmsDb.toFixed(2)),
    crestFactorDb: Number(crestFactorDb.toFixed(2)),
    leadingSilenceSec,
    trailingSilenceSec,
    speechOnsetSec: Number(rawLeadSec.toFixed(3)),
    speechEndSec: Number(rawEndSec.toFixed(3)),
    clippingSamples,
    recommendedGainTrimDb,
    waveformPeaks,
  };
}

/**
 * Recalculates timeline start times & non-destructive trims cleanly after real audio durations arrive:
 * - Dialogue clips stay cleanly spaced with natural pauses (never overlapping intelligible speech unless flagged)
 * - Removes dead digital leading/trailing padding while keeping breaths intact
 * - Stretches continuous ambience layers across the full scene duration
 */
export function recalculateContinuousTimeline(
  clips: TimelineClip[],
  preserveOverlappingFoley = true
): TimelineClip[] {
  const result = clips.map((c) => ({ ...c }));

  // Sort dialogue & intentional silence sequentially to verify zero unintended collisions
  const sequentialIds = new Set(
    result
      .filter(
        (c) =>
          c.trackId === 'dialogue_primary' ||
          c.trackId === 'dialogue_secondary' ||
          c.elementType === 'silence'
      )
      .sort((a, b) => a.startTimeSec - b.startTimeSec)
      .map((c) => c.id)
  );

  const orderedDialogue = result
    .filter((c) => sequentialIds.has(c.id))
    .sort((a, b) => a.startTimeSec - b.startTimeSec);

  let cursor = 0;
  let prevOriginalEnd = 0;

  for (let i = 0; i < orderedDialogue.length; i++) {
    const clip = orderedDialogue[i];
    const metrics = clip.signalMetrics;

    if (metrics && clip.elementType !== 'silence') {
      const trimIn = Math.min(metrics.leadingSilenceSec, Math.max(0, metrics.durationSec - 0.3));
      const trimOut = Math.max(trimIn + 0.15, metrics.durationSec - metrics.trailingSilenceSec);
      clip.trimStartSec = Number(trimIn.toFixed(3));
      clip.trimEndSec = Number(trimOut.toFixed(3));
      clip.durationSec = Number(Math.max(0.2, trimOut - trimIn).toFixed(3));
      if (clip.gainTrimDb === undefined) {
        clip.gainTrimDb = metrics.recommendedGainTrimDb;
      }
      // Micro-fade for seamless speech boundaries
      if (!clip.fadeInSec || clip.fadeInSec < 0.015) clip.fadeInSec = 0.02;
      if (!clip.fadeOutSec || clip.fadeOutSec < 0.02) clip.fadeOutSec = 0.03;
      if (!clip.fadeCurve) clip.fadeCurve = 'equal_power';
    }

    if (i === 0) {
      cursor = Math.max(0.35, clip.startTimeSec); // allow room tone breath-in before first speech
    } else {
      const plannedGap = Math.max(0.18, clip.startTimeSec - prevOriginalEnd);
      const naturalGap = Math.min(2.2, plannedGap);
      if (!clip.allowOverlap) {
        cursor = Math.max(cursor + naturalGap, clip.startTimeSec);
      }
    }

    prevOriginalEnd = clip.startTimeSec + clip.durationSec;
    clip.startTimeSec = Number(cursor.toFixed(3));
    cursor = clip.startTimeSec + clip.durationSec;
  }

  // Compute total scene length so continuous ambience beds cover the entire recording + reverb tail
  const maxDialogueEnd = orderedDialogue.reduce(
    (m, c) => Math.max(m, c.startTimeSec + c.durationSec),
    10
  );
  const maxAnyEnd = result.reduce(
    (m, c) => Math.max(m, c.startTimeSec + c.durationSec),
    maxDialogueEnd
  );
  const fullSceneDuration = Number((maxAnyEnd + 1.8).toFixed(2));

  result.forEach((c) => {
    if (
      (c.trackId === 'environmental_ambience' || c.elementType === 'ambience') &&
      c.loop !== false
    ) {
      c.startTimeSec = 0;
      c.loop = true;
      c.durationSec = fullSceneDuration;
      c.fadeInSec = Math.max(0.8, c.fadeInSec || 1.2);
      c.fadeOutSec = Math.max(1.2, c.fadeOutSec || 1.8);
      c.fadeCurve = 'equal_power';
    } else if (!sequentialIds.has(c.id)) {
      if (c.signalMetrics && c.elementType !== 'ambience') {
        c.durationSec = Math.min(c.durationSec, c.signalMetrics.durationSec);
        if (!c.fadeCurve) c.fadeCurve = 'equal_power';
        if (c.fadeInSec < 0.015) c.fadeInSec = 0.03;
        if (c.fadeOutSec < 0.02) c.fadeOutSec = 0.08;
      }
      if (!preserveOverlappingFoley && c.startTimeSec > fullSceneDuration) {
        c.startTimeSec = Math.max(0, fullSceneDuration - c.durationSec);
      }
    }
  });

  return result;
}

/**
 * Post-Production Scene Quality Audit (§16):
 * Separates objective signal/DSP measurements from continuity checks on the final rendered master AudioBuffer.
 */
export function runSceneQualityAudit(
  renderedMaster: AudioBuffer,
  clips: TimelineClip[],
  tracks: TimelineTrack[],
  busSettings: SharedBusSettings
): SceneQaAuditReport {
  const sampleRate = renderedMaster.sampleRate || 48000;
  const len = renderedMaster.length || 1;
  const left = renderedMaster.getChannelData(0);
  const right = renderedMaster.numberOfChannels > 1 ? renderedMaster.getChannelData(1) : left;

  let peakAbs = 0;
  let sumSq = 0;
  let clippingSamples = 0;
  let boundaryClickJumps = 0;

  for (let i = 0; i < len; i++) {
    const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (a > peakAbs) peakAbs = a;
    if (a >= 0.992) clippingSamples++;
    const mono = 0.5 * (left[i] + right[i]);
    sumSq += mono * mono;
    if (i > 0) {
      const delta = Math.abs(left[i] - left[i - 1]);
      if (delta > 0.55) boundaryClickJumps++;
    }
  }

  const rmsDb = Math.sqrt(sumSq / len) > 1e-6 ? 20 * Math.log10(Math.sqrt(sumSq / len)) : -96;
  const peakDb = peakAbs > 1e-6 ? 20 * Math.log10(peakAbs) : -96;

  // Check tail silence (verify reverb tail wasn't cut off mid-decay)
  const tailSamples = Math.min(len, Math.floor(sampleRate * 0.15));
  let tailPeak = 0;
  for (let i = len - tailSamples; i < len; i++) {
    tailPeak = Math.max(tailPeak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const tailDb = tailPeak > 1e-6 ? 20 * Math.log10(tailPeak) : -96;

  // Check dialogue loudness consistency across clips
  const dialogueRmsValues = clips
    .filter(
      (c) =>
        (c.trackId === 'dialogue_primary' || c.trackId === 'dialogue_secondary') &&
        c.status === 'ready' &&
        c.signalMetrics
    )
    .map((c) => (c.signalMetrics!.rmsDb + (c.gainTrimDb || 0)));

  const dialogueSpreadDb =
    dialogueRmsValues.length >= 2
      ? Math.max(...dialogueRmsValues) - Math.min(...dialogueRmsValues)
      : 0;

  // Check accidental dialogue overlaps
  const dlgClips = clips
    .filter(
      (c) =>
        (c.trackId === 'dialogue_primary' || c.trackId === 'dialogue_secondary') &&
        c.status === 'ready' &&
        !c.allowOverlap
    )
    .sort((a, b) => a.startTimeSec - b.startTimeSec);
  let dialogueCollisions = 0;
  for (let i = 1; i < dlgClips.length; i++) {
    const prevEnd = dlgClips[i - 1].startTimeSec + dlgClips[i - 1].durationSec;
    if (dlgClips[i].startTimeSec < prevEnd - 0.04) dialogueCollisions++;
  }

  // Check ambience continuity coverage
  const hasAmbience = clips.some(
    (c) => (c.trackId === 'environmental_ambience' || c.elementType === 'ambience') && c.status === 'ready'
  );
  const continuousFloorActive =
    hasAmbience || busSettings.continuousRoomToneLevel > 0.005 || busSettings.deviceNoiseFloorLevel > 0.005;

  // Check non-zero micro-fades on clips
  const unfadedClips = clips.filter(
    (c) => c.status === 'ready' && ((c.fadeInSec || 0) < 0.008 || (c.fadeOutSec || 0) < 0.008)
  ).length;

  const checks: SceneQaCheckItem[] = [
    {
      id: 'clipping',
      category: 'technical',
      label: 'Headroom & Clipping Prevention',
      status: clippingSamples === 0 && peakDb <= -0.2 ? 'pass' : clippingSamples < 12 ? 'warn' : 'fail',
      detail:
        clippingSamples === 0
          ? `Zero clipped samples. Master peak held at ${peakDb.toFixed(1)} dBFS.`
          : `Detected ${clippingSamples} near-0dBFS sample peaks.`,
      measuredValue: `${peakDb.toFixed(1)} dBFS`,
    },
    {
      id: 'clicks',
      category: 'technical',
      label: 'Boundary Click & Transient Scan',
      status: boundaryClickJumps === 0 && unfadedClips === 0 ? 'pass' : 'warn',
      detail:
        boundaryClickJumps === 0 && unfadedClips === 0
          ? 'No steep waveform discontinuities; all active clips use protective micro-fades.'
          : `${boundaryClickJumps} sharp transient jumps; ${unfadedClips} clip(s) have fades < 8ms.`,
      measuredValue: `${boundaryClickJumps} jumps`,
    },
    {
      id: 'reverb_tail',
      category: 'technical',
      label: 'Reverb Tail & Ending Decay',
      status: tailDb < -34 ? 'pass' : 'warn',
      detail:
        tailDb < -34
          ? `Natural ending decay down to ${tailDb.toFixed(1)} dBFS (no abrupt cutoff).`
          : `Ending energy at ${tailDb.toFixed(1)} dBFS — consider increasing fade-out or master tail.`,
      measuredValue: `${tailDb.toFixed(1)} dBFS`,
    },
    {
      id: 'dialogue_loudness',
      category: 'continuity',
      label: 'Dialogue Loudness Balance',
      status: dialogueSpreadDb <= 6.5 ? 'pass' : 'warn',
      detail:
        dialogueRmsValues.length < 2
          ? 'Fewer than 2 dialogue clips analyzed.'
          : `RMS variance across dialogue turns is ${dialogueSpreadDb.toFixed(1)} dB after gain staging.`,
      measuredValue: `${dialogueSpreadDb.toFixed(1)} dB spread`,
    },
    {
      id: 'dialogue_collisions',
      category: 'continuity',
      label: 'Dialogue Intelligibility & Spacing',
      status: dialogueCollisions === 0 ? 'pass' : 'fail',
      detail:
        dialogueCollisions === 0
          ? 'No unintended overlaps between separate dialogue turns.'
          : `${dialogueCollisions} dialogue clip pair(s) overlap unexpectedly.`,
      measuredValue: `${dialogueCollisions} overlaps`,
    },
    {
      id: 'shared_space',
      category: 'continuity',
      label: 'Shared Acoustic Environment & Device Bus',
      status: busSettings.sharedReverbEnabled && continuousFloorActive ? 'pass' : 'warn',
      detail:
        busSettings.sharedReverbEnabled && continuousFloorActive
          ? `Continuous room tone/ambience active across shared ${busSettings.sharedRoomProfile} reverb & ${busSettings.devicePerspectiveId} perspective.`
          : 'Enable Shared Room Reverb and an Ambience/Room Tone layer so pauses remain grounded.',
      measuredValue: busSettings.sharedReverbEnabled ? 'Shared Bus ON' : 'Per-Clip Only',
    },
  ];

  // Ensure tracks param is referenced meaningfully (check if dialogue tracks are muted)
  const dlgMuted = tracks.some(
    (t) => (t.id === 'dialogue_primary' || t.id === 'dialogue_secondary') && t.mute
  );
  if (dlgMuted) {
    checks.push({
      id: 'muted_dialogue',
      category: 'technical',
      label: 'Muted Dialogue Bus Warning',
      status: 'warn',
      detail: 'One or more dialogue tracks are currently muted during render.',
    });
  }

  let score = 100;
  checks.forEach((c) => {
    if (c.status === 'warn') score -= 10;
    if (c.status === 'fail') score -= 24;
  });

  return {
    timestamp: Date.now(),
    overallScore: Math.max(0, score),
    renderedPeakDb: Number(peakDb.toFixed(2)),
    renderedRmsDb: Number(rmsDb.toFixed(2)),
    clippingSamples,
    totalDurationSec: Number(renderedMaster.duration.toFixed(2)),
    dialogueLoudnessSpreadDb: Number(dialogueSpreadDb.toFixed(2)),
    checks,
  };
}
