import {
  AcousticSettings,
  AutomationPoint,
  BackgroundNoiseType,
  FadeCurveType,
  MasterMixSettings,
  MicColorationType,
  MultitrackTrackType,
  ProductionQualityMode,
  RoomImpulseProfile,
  SessionBitDepth,
  SfxTokenType,
  SharedBusSettings,
  TimelineClip,
  TimelineSfxEvent,
  TimelineTrack,
  TrackMeterReading,
} from '../types/voice';
import { DEFAULT_ACOUSTIC_SETTINGS } from '../data/acoustics';
import {
  DEFAULT_SHARED_BUS_SETTINGS,
  getPerspectiveSettings,
} from '../data/perspectives';

export type MultitrackStemMode =
  | 'master'
  | 'clean_dialogue'
  | 'processed_dialogue'
  | 'foley_mechanical'
  | 'ambience_textures';

export interface MultitrackRenderClip {
  clip: TimelineClip;
  buffer: AudioBuffer;
}

export interface SegmentMixInput {
  buffer: AudioBuffer;
  settings: AcousticSettings;
  volume: number;
  pauseAfterMs: number;
  sfxCues: SfxTokenType[];
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private analyser: AnalyserNode | null = null;

  // Live DSP Graph Nodes
  private inputGain: GainNode | null = null;
  private bypassDryGain: GainNode | null = null;
  private processedWetSwitchGain: GainNode | null = null;

  private micFilter1: BiquadFilterNode | null = null;
  private micFilter2: BiquadFilterNode | null = null;
  private highpassFilter: BiquadFilterNode | null = null;
  private lowpassFilter: BiquadFilterNode | null = null;
  private radioPeakFilter: BiquadFilterNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private trebleFilter: BiquadFilterNode | null = null;
  private deEsserFilter: BiquadFilterNode | null = null;
  private distanceLowpass: BiquadFilterNode | null = null;
  private saturationShaper: WaveShaperNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedbackGain: GainNode | null = null;
  private delayWetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbDryGain: GainNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private panner: StereoPannerNode | null = null;
  private masterGain: GainNode | null = null;

  // Tape / Background Noise Nodes
  private tapeDelayNode: DelayNode | null = null;
  private tapeLfoOsc1: OscillatorNode | null = null;
  private tapeLfoOsc2: OscillatorNode | null = null;
  private tapeLfoGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;

  private currentRawBuffer: AudioBuffer | null = null;
  private currentTimeStretchedBuffer: AudioBuffer | null = null;
  private lastStretchRate: number = 1.0;
  private lastPreservePitch: boolean = true;

  private startTime: number = 0;
  private pauseOffset: number = 0;
  private isPlaying: boolean = false;
  private isLooping: boolean = false;
  private activePlaybackId: number = 0;
  private scheduledTimers: number[] = [];
  private onEndedCallback: (() => void) | null = null;

  // V6.0 Multitrack Live Metering & Region Loop State
  private trackAnalysers = new Map<MultitrackTrackType, AnalyserNode>();
  private trackPeakHold = new Map<MultitrackTrackType, { peakDb: number; heldAt: number }>();
  private liveMasterComp: DynamicsCompressorNode | null = null;
  private multitrackStopFn: (() => void) | null = null;
  private multitrackPlaying = false;
  private multitrackStartTime = 0;
  private multitrackOffset = 0;
  private multitrackDuration = 0;
  private multitrackRegionLoop: { startSec: number; endSec: number } | null = null;
  private multitrackLoopTimer: number | null = null;

  public init(): AudioContext {
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioContextClass();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  public getContext(): AudioContext {
    return this.init();
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public setLoop(loop: boolean) {
    this.isLooping = loop;
    if (this.sourceNode) {
      this.sourceNode.loop = loop;
    }
  }

  public async decodeBase64Audio(base64Data: string): Promise<AudioBuffer> {
    const ctx = this.init();
    const binaryString = atob(base64Data);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return await ctx.decodeAudioData(bytes.buffer.slice(0));
  }

  public async decodeArrayBuffer(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.init();
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  }

  /**
   * Pitch-Preserving WSOLA (Waveform Similarity Overlap-Add) Time-Stretcher.
   * Changes duration (pace) cleanly without shifting pitch formants like playbackRate does.
   */
  public timeStretchBuffer(
    ctx: BaseAudioContext,
    input: AudioBuffer,
    speedFactor: number
  ): AudioBuffer {
    if (Math.abs(speedFactor - 1.0) < 0.01) {
      return input;
    }
    const clampedSpeed = Math.max(0.65, Math.min(1.5, speedFactor));
    const sampleRate = input.sampleRate;
    const channels = input.numberOfChannels;
    const outLength = Math.max(1, Math.floor(input.length / clampedSpeed));
    const outBuffer = ctx.createBuffer(channels, outLength, sampleRate);

    const winSize = Math.floor(sampleRate * 0.045); // ~45ms analysis window
    const halfWin = Math.floor(winSize / 2);
    const searchRadius = Math.floor(sampleRate * 0.012); // +/- 12ms similarity search

    // Precompute raised-cosine Hann window
    const hann = new Float32Array(winSize);
    for (let i = 0; i < winSize; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
    }

    for (let ch = 0; ch < channels; ch++) {
      const inData = input.getChannelData(ch);
      const outData = outBuffer.getChannelData(ch);
      const normAccum = new Float32Array(outLength);

      let outPos = 0;
      while (outPos < outLength) {
        const targetInPos = Math.floor(outPos * clampedSpeed);
        let bestInPos = targetInPos;

        // Cross-correlation alignment against previous overlap region to eliminate phase comb-filtering
        if (outPos > halfWin && targetInPos + winSize + searchRadius < input.length) {
          let bestCorr = -Infinity;
          const step = 4;
          for (let delta = -searchRadius; delta <= searchRadius; delta += step) {
            const cand = targetInPos + delta;
            if (cand < 0 || cand + halfWin >= input.length) continue;
            let corr = 0;
            for (let k = 0; k < halfWin; k += 4) {
              corr += outData[outPos + k] * inData[cand + k];
            }
            if (corr > bestCorr) {
              bestCorr = corr;
              bestInPos = cand;
            }
          }
        }

        for (let i = 0; i < winSize; i++) {
          const dstIdx = outPos + i;
          const srcIdx = bestInPos + i;
          if (dstIdx >= outLength || srcIdx >= input.length) break;
          outData[dstIdx] += inData[srcIdx] * hann[i];
          normAccum[dstIdx] += hann[i];
        }

        outPos += halfWin;
      }

      for (let i = 0; i < outLength; i++) {
        if (normAccum[i] > 0.001) {
          outData[i] /= normAccum[i];
        }
      }
    }

    return outBuffer;
  }

  /**
   * Calibrated Room Impulse Response generator with early acoustic reflections
   * and frequency-damped late reverberation tail per room architecture.
   */
  private createRoomImpulse(ctx: BaseAudioContext, profile: RoomImpulseProfile): AudioBuffer {
    const specs: Record<RoomImpulseProfile, { dur: number; decay: number; earlyTaps: number[]; airDamping: number }> = {
      anechoic: { dur: 0.05, decay: 12.0, earlyTaps: [], airDamping: 0.9 },
      booth: { dur: 0.25, decay: 6.5, earlyTaps: [0.004, 0.009], airDamping: 0.45 },
      small_room: { dur: 0.55, decay: 4.5, earlyTaps: [0.008, 0.015, 0.024], airDamping: 0.5 },
      lab: { dur: 0.8, decay: 3.8, earlyTaps: [0.009, 0.019, 0.031, 0.044], airDamping: 0.35 },
      office: { dur: 0.6, decay: 4.2, earlyTaps: [0.007, 0.016, 0.027], airDamping: 0.55 },
      chamber: { dur: 1.35, decay: 2.8, earlyTaps: [0.014, 0.028, 0.045, 0.068], airDamping: 0.3 },
      concrete_corridor: { dur: 1.85, decay: 2.4, earlyTaps: [0.018, 0.037, 0.062, 0.092, 0.125], airDamping: 0.25 },
      underground_vault: { dur: 2.4, decay: 2.0, earlyTaps: [0.022, 0.048, 0.079, 0.115], airDamping: 0.35 },
      industrial_hall: { dur: 3.1, decay: 1.75, earlyTaps: [0.031, 0.065, 0.105, 0.155, 0.21], airDamping: 0.4 },
    };

    const spec = specs[profile] || specs.booth;
    const sampleRate = ctx.sampleRate;
    const length = Math.max(64, Math.floor(sampleRate * spec.dur));
    const impulse = ctx.createBuffer(2, length, sampleRate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    // Seed early specular reflections
    spec.earlyTaps.forEach((tapSec, idx) => {
      const tapSample = Math.floor(tapSec * sampleRate);
      if (tapSample < length) {
        const amp = Math.pow(0.72, idx + 1) * 0.65;
        left[tapSample] += idx % 2 === 0 ? amp : amp * 0.7;
        right[tapSample] += idx % 2 === 1 ? amp : amp * 0.7;
      }
    });

    // Late diffuse tail with simple 1-pole air-absorption lowpass
    let lpL = 0;
    let lpR = 0;
    const damp = spec.airDamping;
    for (let i = 0; i < length; i++) {
      const n = i / length;
      const env = Math.pow(1 - n, spec.decay) * (i < sampleRate * 0.01 ? i / (sampleRate * 0.01) : 1);
      const wL = (Math.random() * 2 - 1) * env;
      const wR = (Math.random() * 2 - 1) * env;
      lpL = lpL * damp + wL * (1 - damp);
      lpR = lpR * damp + wR * (1 - damp);
      left[i] += lpL * 0.7;
      right[i] += lpR * 0.7;
    }

    return impulse;
  }

  private makeSaturationCurve(driveAmount: number): Float32Array {
    const nSamples = 8192;
    const curve = new Float32Array(nSamples);
    const drive = 1 + Math.max(0, Math.min(1, driveAmount)) * 4.5;
    const norm = Math.tanh(drive);
    for (let i = 0; i < nSamples; i++) {
      const x = (i * 2) / nSamples - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  private getMicColorationParams(mic: MicColorationType): { f1: number; g1: number; q1: number; f2: number; g2: number; q2: number } {
    switch (mic) {
      case 'warm_ribbon':
        return { f1: 180, g1: 2.2, q1: 0.8, f2: 5200, g2: -1.8, q2: 0.7 };
      case 'broadcast_dynamic':
        return { f1: 140, g1: 2.5, q1: 0.9, f2: 3800, g2: 2.8, q2: 1.1 };
      case 'mem_lapel':
        return { f1: 350, g1: -1.5, q1: 0.8, f2: 3200, g2: 2.5, q2: 1.0 };
      case 'intercom_horn':
        return { f1: 950, g1: 3.5, q1: 1.2, f2: 2600, g2: 3.0, q2: 1.4 };
      case 'handset_carbon':
        return { f1: 1100, g1: 4.5, q1: 1.4, f2: 2400, g2: 3.2, q2: 1.5 };
      case 'cctv_pinhole':
        return { f1: 650, g1: -3.0, q1: 1.0, f2: 2900, g2: 4.2, q2: 1.8 };
      case 'cassette_electret':
        return { f1: 240, g1: 2.0, q1: 0.8, f2: 4200, g2: -2.2, q2: 0.9 };
      case 'flat_condenser':
      default:
        return { f1: 250, g1: 0, q1: 0.7, f2: 4500, g2: 0, q2: 0.7 };
    }
  }

  private createNoiseBuffer(ctx: BaseAudioContext, type: BackgroundNoiseType, duration = 4.0): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const len = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(2, len, sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.05;
      b1 = 0.963 * b1 + white * 0.11;
      b2 = 0.57 * b2 + white * 0.3;
      const pink = (b0 + b1 + b2 + white * 0.5) * 0.12;
      const t = i / sampleRate;

      let sampleL = pink;
      let sampleR = pink * 0.75 + (Math.random() * 2 - 1) * 0.04;

      if (type === 'intercom_hum') {
        const hum60 = Math.sin(2 * Math.PI * 60 * t) * 0.06 + Math.sin(2 * Math.PI * 120 * t) * 0.03;
        sampleL = pink * 0.45 + hum60;
        sampleR = sampleL;
      } else if (type === 'lab_hvac') {
        const fanHum = Math.sin(2 * Math.PI * 95 * t) * 0.035;
        sampleL = pink * 0.9 + fanHum;
        sampleR = pink * 0.85 + fanHum;
      } else if (type === 'archival_crackle') {
        const crackle = Math.random() > 0.9965 ? (Math.random() * 2 - 1) * 0.45 : 0;
        sampleL = pink * 0.8 + crackle;
        sampleR = pink * 0.7 + crackle * 0.8;
      } else if (type === 'radio_carrier') {
        const carrier = Math.sin(2 * Math.PI * 1850 * t) * 0.008;
        sampleL = (Math.random() * 2 - 1) * 0.18 + carrier;
        sampleR = sampleL;
      }

      left[i] = sampleL;
      right[i] = sampleR;
    }

    return buffer;
  }

  private getNoiseGainLevel(type: BackgroundNoiseType, level: number): number {
    if (type === 'none' || level <= 0) return 0;
    const baseScale =
      type === 'room_tone'
        ? 0.028
        : type === 'lab_hvac'
        ? 0.032
        : type === 'intercom_hum'
        ? 0.035
        : type === 'tape_hiss'
        ? 0.045
        : type === 'radio_carrier'
        ? 0.055
        : 0.05;
    return level * baseScale;
  }

  /**
   * Builds the complete 17-module DSP processing graph inside either a live AudioContext
   * or an OfflineAudioContext (guaranteeing 1:1 parity between live playback and WAV export).
   */
  private buildDspChain(
    ctx: BaseAudioContext,
    settings: AcousticSettings,
    destination: AudioNode,
    totalDurationForNoise = 60
  ): {
    voiceInput: AudioNode;
    bypassDryGain?: GainNode;
    processedWetSwitchGain?: GainNode;
    nodes?: {
      inputGain: GainNode;
      mic1: BiquadFilterNode;
      mic2: BiquadFilterNode;
      hp: BiquadFilterNode;
      lp: BiquadFilterNode;
      radioPeak: BiquadFilterNode;
      bass: BiquadFilterNode;
      mid: BiquadFilterNode;
      treble: BiquadFilterNode;
      deEsser: BiquadFilterNode;
      distanceLp: BiquadFilterNode;
      shaper: WaveShaperNode;
      delayNode: DelayNode;
      delayFb: GainNode;
      delayWet: GainNode;
      convolver: ConvolverNode;
      dryGain: GainNode;
      wetGain: GainNode;
      comp: DynamicsCompressorNode;
      limiter: DynamicsCompressorNode;
      panner: StereoPannerNode;
      master: GainNode;
      tapeDelay?: DelayNode;
      lfo1?: OscillatorNode;
      lfo2?: OscillatorNode;
      lfoGain?: GainNode;
      noiseSrc?: AudioBufferSourceNode;
      noiseGain?: GainNode;
    };
  } {
    const now = ctx.currentTime;
    const voiceInput = ctx.createGain();

    // True A/B split node
    const bypassDryGain = ctx.createGain();
    const processedWetSwitchGain = ctx.createGain();
    bypassDryGain.gain.setValueAtTime(settings.bypassDSP ? 1 : 0, now);
    processedWetSwitchGain.gain.setValueAtTime(settings.bypassDSP ? 0 : 1, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(settings.volume ?? 0.9, now);
    masterGain.connect(destination);

    // Clean bypass path straight to master
    voiceInput.connect(bypassDryGain);
    bypassDryGain.connect(masterGain);

    // Module 1: Gain Staging
    const inputGain = ctx.createGain();
    inputGain.gain.setValueAtTime(Math.pow(10, (settings.inputGainDb || 0) / 20), now);

    // Module 2: Microphone Coloration (2-band capsule model)
    const micSpec = this.getMicColorationParams(settings.micColoration || 'flat_condenser');
    const mic1 = ctx.createBiquadFilter();
    mic1.type = 'peaking';
    mic1.frequency.setValueAtTime(micSpec.f1, now);
    mic1.Q.setValueAtTime(micSpec.q1, now);
    mic1.gain.setValueAtTime(micSpec.g1, now);

    const mic2 = ctx.createBiquadFilter();
    mic2.type = 'peaking';
    mic2.frequency.setValueAtTime(micSpec.f2, now);
    mic2.Q.setValueAtTime(micSpec.q2, now);
    mic2.gain.setValueAtTime(micSpec.g2, now);

    // Modules 3 & 4: High-pass & Low-pass Filtering
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(Math.max(20, settings.highpassFreq || 45), now);
    hp.Q.setValueAtTime(0.7, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(20000, settings.lowpassFreq || 18500), now);
    lp.Q.setValueAtTime(0.7, now);

    // Module 5: Radio Bandpass Resonator
    const radioPeak = ctx.createBiquadFilter();
    radioPeak.type = 'peaking';
    radioPeak.frequency.setValueAtTime(2200, now);
    radioPeak.Q.setValueAtTime(1.8, now);
    radioPeak.gain.setValueAtTime(settings.radioBandpass ? 4.5 : settings.paBandpass ? 1.5 : 0, now);

    // Module 6: 3-Band Parametric EQ (Bass, Swept Mid, Treble)
    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.setValueAtTime(110, now);
    bass.gain.setValueAtTime(settings.bassBoost || 0, now);

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.setValueAtTime(settings.midFreq || 1800, now);
    mid.Q.setValueAtTime(0.85, now);
    mid.gain.setValueAtTime(settings.midBoost || 0, now);

    const treble = ctx.createBiquadFilter();
    treble.type = 'highshelf';
    treble.frequency.setValueAtTime(7500, now);
    treble.gain.setValueAtTime(settings.trebleBoost || 0, now);

    // Module 7: De-esser (targeted 6.5 kHz dynamic sibilance taming)
    const deEsser = ctx.createBiquadFilter();
    deEsser.type = 'peaking';
    deEsser.frequency.setValueAtTime(6500, now);
    deEsser.Q.setValueAtTime(2.6, now);
    deEsser.gain.setValueAtTime(-(settings.deEsserAmount || 0) * 8.5, now);

    // Module 8: Distance Air-Absorption Filter
    const dist = Math.max(0.15, Math.min(8.0, settings.distanceMeters || 0.35));
    const distanceLp = ctx.createBiquadFilter();
    distanceLp.type = 'lowpass';
    const airCutoff = Math.max(3200, 20000 - Math.max(0, dist - 0.4) * 2100);
    distanceLp.frequency.setValueAtTime(airCutoff, now);
    distanceLp.Q.setValueAtTime(0.65, now);

    // Modules 9 & 10: Console Saturation + Tape Saturation
    const totalDrive = Math.min(1, (settings.saturationDrive || 0) * 0.7 + (settings.tapeSaturation || 0) * 0.85);
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.makeSaturationCurve(totalDrive) as any;
    shaper.oversample = '2x';

    // Connect linear front-end chain
    voiceInput.connect(inputGain);
    inputGain.connect(mic1);
    mic1.connect(mic2);
    mic2.connect(hp);
    hp.connect(lp);
    lp.connect(radioPeak);
    radioPeak.connect(bass);
    bass.connect(mid);
    mid.connect(treble);
    treble.connect(deEsser);
    deEsser.connect(distanceLp);
    distanceLp.connect(shaper);

    let stageOut: AudioNode = shaper;

    // Module 11: Wow & Flutter Tape Pitch Modulation
    let tapeDelay: DelayNode | undefined;
    let lfo1: OscillatorNode | undefined;
    let lfo2: OscillatorNode | undefined;
    let lfoGain: GainNode | undefined;

    if ((settings.wowFlutterAmount || 0) > 0.01) {
      tapeDelay = ctx.createDelay(0.06);
      tapeDelay.delayTime.setValueAtTime(0.015, now);

      lfo1 = ctx.createOscillator();
      lfo1.type = 'sine';
      lfo1.frequency.setValueAtTime(0.45, now);

      lfo2 = ctx.createOscillator();
      lfo2.type = 'sine';
      lfo2.frequency.setValueAtTime(5.5, now);

      lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime((settings.wowFlutterAmount || 0) * 0.0022, now);

      lfo1.connect(lfoGain);
      lfo2.connect(lfoGain);
      lfoGain.connect(tapeDelay.delayTime);

      lfo1.start(0);
      lfo2.start(0);

      stageOut.connect(tapeDelay);
      stageOut = tapeDelay;
    }

    // Module 12: Delay (Echo / Slapback)
    const delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.setValueAtTime(Math.max(0.001, (settings.delayTimeMs || 0) / 1000), now);
    const delayFb = ctx.createGain();
    delayFb.gain.setValueAtTime(Math.min(0.7, settings.delayFeedback || 0), now);
    const delayWet = ctx.createGain();
    delayWet.gain.setValueAtTime((settings.delayTimeMs || 0) > 2 ? settings.delayMix || 0 : 0, now);

    stageOut.connect(delayNode);
    delayNode.connect(delayFb);
    delayFb.connect(delayNode);
    delayNode.connect(delayWet);

    // Module 13: Convolution Room Reverb (scaled by Distance & Reverb Amount)
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createRoomImpulse(ctx, settings.impulseProfile || 'booth');

    const distWetBoost = Math.min(0.45, Math.max(0, dist - 0.5) * 0.06);
    const effectiveReverb = Math.min(1, (settings.reverbAmount || 0) + distWetBoost);

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(Math.max(0.35, 1 - effectiveReverb * 0.35), now);
    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(effectiveReverb * 0.55, now);

    stageOut.connect(dryGain);
    stageOut.connect(convolver);
    convolver.connect(wetGain);

    // Module 14: Compressor
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(settings.compressorThreshold ?? -18, now);
    comp.knee.setValueAtTime(14, now);
    comp.ratio.setValueAtTime(Math.max(1, settings.compressorRatio ?? 2.5), now);
    comp.attack.setValueAtTime(0.006, now);
    comp.release.setValueAtTime(0.22, now);

    dryGain.connect(comp);
    wetGain.connect(comp);
    delayWet.connect(comp);

    // Module 15: Background Noise Floor (Room Tone, HVAC, Tape Hiss, Radio Carrier)
    let noiseSrc: AudioBufferSourceNode | undefined;
    let noiseGain: GainNode | undefined;
    if (settings.backgroundNoiseType && settings.backgroundNoiseType !== 'none' && (settings.backgroundNoiseLevel || 0) > 0) {
      const nBuf = this.createNoiseBuffer(ctx, settings.backgroundNoiseType, 4.0);
      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = nBuf;
      noiseSrc.loop = true;

      const noiseBand = ctx.createBiquadFilter();
      noiseBand.type = settings.backgroundNoiseType === 'lab_hvac' || settings.backgroundNoiseType === 'intercom_hum' ? 'lowpass' : 'bandpass';
      noiseBand.frequency.setValueAtTime(
        settings.backgroundNoiseType === 'radio_carrier'
          ? 2400
          : settings.backgroundNoiseType === 'tape_hiss'
          ? 4200
          : 900,
        now
      );

      noiseGain = ctx.createGain();
      const targetN = this.getNoiseGainLevel(settings.backgroundNoiseType, settings.backgroundNoiseLevel);
      noiseGain.gain.setValueAtTime(targetN, now);

      noiseSrc.connect(noiseBand);
      noiseBand.connect(noiseGain);
      noiseGain.connect(comp);

      noiseSrc.start(0);
      if (ctx instanceof OfflineAudioContext) {
        noiseSrc.stop(totalDurationForNoise);
      }
    }

    // Module 16: Brickwall Safety Limiter
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(settings.limiterEnabled ? settings.limiterCeilingDb ?? -0.8 : 0, now);
    limiter.knee.setValueAtTime(0, now);
    limiter.ratio.setValueAtTime(settings.limiterEnabled ? 20 : 1, now);
    limiter.attack.setValueAtTime(0.001, now);
    limiter.release.setValueAtTime(0.05, now);

    // Module 17: Stereo Positioning
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, settings.stereoPan || 0)), now);

    comp.connect(limiter);
    limiter.connect(panner);
    panner.connect(processedWetSwitchGain);
    processedWetSwitchGain.connect(masterGain);

    return {
      voiceInput,
      bypassDryGain,
      processedWetSwitchGain,
      nodes: {
        inputGain,
        mic1,
        mic2,
        hp,
        lp,
        radioPeak,
        bass,
        mid,
        treble,
        deEsser,
        distanceLp,
        shaper,
        delayNode,
        delayFb,
        delayWet,
        convolver,
        dryGain,
        wetGain,
        comp,
        limiter,
        panner,
        master: masterGain,
        tapeDelay,
        lfo1,
        lfo2,
        lfoGain,
        noiseSrc,
        noiseGain,
      },
    };
  }

  // =========================================================================
  // SCHEDULED SFX GENERATORS (Work identically in Live & Offline contexts!)
  // =========================================================================

  public scheduleSfx(
    ctx: BaseAudioContext,
    destination: AudioNode,
    type: SfxTokenType,
    startTime: number
  ): number {
    switch (type) {
      case 'chime_start': {
        const notes = [
          { freq: 329.63, start: 0.0, dur: 0.28 },
          { freq: 440.0, start: 0.22, dur: 0.28 },
          { freq: 554.37, start: 0.44, dur: 0.32 },
          { freq: 659.25, start: 0.68, dur: 0.65 },
        ];
        notes.forEach((n) => {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const osc3 = ctx.createOscillator();
          const g = ctx.createGain();
          osc1.type = 'sine';
          osc1.frequency.setValueAtTime(n.freq, startTime + n.start);
          osc2.type = 'triangle';
          osc2.frequency.setValueAtTime(n.freq * 2, startTime + n.start);
          osc3.type = 'sine';
          osc3.frequency.setValueAtTime(n.freq * 2.76, startTime + n.start);
          g.gain.setValueAtTime(0, startTime + n.start);
          g.gain.linearRampToValueAtTime(0.18, startTime + n.start + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0005, startTime + n.start + n.dur);
          osc1.connect(g);
          osc2.connect(g);
          osc3.connect(g);
          g.connect(destination);
          osc1.start(startTime + n.start);
          osc2.start(startTime + n.start);
          osc3.start(startTime + n.start);
          osc1.stop(startTime + n.start + n.dur + 0.04);
          osc2.stop(startTime + n.start + n.dur + 0.04);
          osc3.stop(startTime + n.start + n.dur + 0.04);
        });
        return 1.25;
      }
      case 'chime_end': {
        const notes = [
          { freq: 659.25, start: 0.0, dur: 0.3 },
          { freq: 440.0, start: 0.25, dur: 0.62 },
        ];
        notes.forEach((n) => {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const g = ctx.createGain();
          osc1.type = 'sine';
          osc1.frequency.setValueAtTime(n.freq, startTime + n.start);
          osc2.type = 'triangle';
          osc2.frequency.setValueAtTime(n.freq * 2, startTime + n.start);
          g.gain.setValueAtTime(0, startTime + n.start);
          g.gain.linearRampToValueAtTime(0.16, startTime + n.start + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0005, startTime + n.start + n.dur);
          osc1.connect(g);
          osc2.connect(g);
          g.connect(destination);
          osc1.start(startTime + n.start);
          osc2.start(startTime + n.start);
          osc1.stop(startTime + n.start + n.dur + 0.04);
          osc2.stop(startTime + n.start + n.dur + 0.04);
        });
        this.scheduleSfx(ctx, destination, 'mic_click', startTime + 0.85);
        return 0.92;
      }
      case 'mic_click': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1550, startTime);
        osc.frequency.exponentialRampToValueAtTime(110, startTime + 0.024);
        g.gain.setValueAtTime(0, startTime);
        g.gain.linearRampToValueAtTime(0.08, startTime + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.032);
        osc.connect(g);
        g.connect(destination);
        osc.start(startTime);
        osc.stop(startTime + 0.04);
        return 0.05;
      }
      case 'bzztt': {
        const dur = 0.28;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const g = ctx.createGain();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(110, startTime);
        osc1.frequency.linearRampToValueAtTime(84, startTime + dur);
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(220, startTime);
        osc2.frequency.linearRampToValueAtTime(168, startTime + dur);

        const nBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const d = nBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = nBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1450, startTime);
        bp.Q.setValueAtTime(2.8, startTime);

        g.gain.setValueAtTime(0, startTime);
        g.gain.linearRampToValueAtTime(0.14, startTime + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

        osc1.connect(g);
        osc2.connect(g);
        nSrc.connect(bp);
        bp.connect(g);
        g.connect(destination);

        osc1.start(startTime);
        osc2.start(startTime);
        nSrc.start(startTime);
        osc1.stop(startTime + dur);
        osc2.stop(startTime + dur);
        nSrc.stop(startTime + dur);
        return dur;
      }
      case 'static': {
        const dur = 0.22;
        const nBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const d = nBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = nBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2600, startTime);
        bp.Q.setValueAtTime(2.0, startTime);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, startTime);
        g.gain.linearRampToValueAtTime(0.15, startTime + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);
        src.connect(bp);
        bp.connect(g);
        g.connect(destination);
        src.start(startTime);
        src.stop(startTime + dur);
        return dur;
      }
      case 'glitch': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1400, startTime);
        osc.frequency.setValueAtTime(450, startTime + 0.04);
        osc.frequency.setValueAtTime(1850, startTime + 0.09);
        osc.frequency.setValueAtTime(680, startTime + 0.14);
        g.gain.setValueAtTime(0, startTime);
        g.gain.linearRampToValueAtTime(0.12, startTime + 0.01);
        g.gain.setValueAtTime(0.1, startTime + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.21);
        osc.connect(g);
        g.connect(destination);
        osc.start(startTime);
        osc.stop(startTime + 0.22);
        return 0.22;
      }
      case 'alarm': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(940, startTime);
        osc.frequency.exponentialRampToValueAtTime(610, startTime + 0.36);
        g.gain.setValueAtTime(0, startTime);
        g.gain.linearRampToValueAtTime(0.14, startTime + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.38);
        osc.connect(g);
        g.connect(destination);
        osc.start(startTime);
        osc.stop(startTime + 0.4);
        return 0.4;
      }
      case 'cassette_play':
      case 'cassette_stop': {
        const isStop = type === 'cassette_stop';
        const thump = ctx.createOscillator();
        const tGain = ctx.createGain();
        thump.type = 'triangle';
        thump.frequency.setValueAtTime(isStop ? 140 : 185, startTime);
        thump.frequency.exponentialRampToValueAtTime(48, startTime + 0.05);
        tGain.gain.setValueAtTime(0, startTime);
        tGain.gain.linearRampToValueAtTime(0.2, startTime + 0.004);
        tGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.07);
        thump.connect(tGain);
        tGain.connect(destination);
        thump.start(startTime);
        thump.stop(startTime + 0.08);

        const snap = ctx.createOscillator();
        const sGain = ctx.createGain();
        snap.type = 'square';
        snap.frequency.setValueAtTime(isStop ? 1100 : 2400, startTime + 0.015);
        snap.frequency.exponentialRampToValueAtTime(260, startTime + 0.045);
        sGain.gain.setValueAtTime(0, startTime + 0.015);
        sGain.gain.linearRampToValueAtTime(0.12, startTime + 0.018);
        sGain.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.06);
        snap.connect(sGain);
        sGain.connect(destination);
        snap.start(startTime + 0.015);
        snap.stop(startTime + 0.07);
        return 0.1;
      }
      case 'radio_scan': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1400, startTime);
        osc.frequency.exponentialRampToValueAtTime(750, startTime + 0.15);
        osc.frequency.linearRampToValueAtTime(1200, startTime + 0.28);
        g.gain.setValueAtTime(0, startTime);
        g.gain.linearRampToValueAtTime(0.08, startTime + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.3);
        osc.connect(g);
        g.connect(destination);
        osc.start(startTime);
        osc.stop(startTime + 0.32);
        this.scheduleSfx(ctx, destination, 'static', startTime);
        return 0.34;
      }
    }
  }

  public async previewSfx(sfxType: SfxTokenType): Promise<void> {
    const ctx = this.init();
    const dur = this.scheduleSfx(ctx, ctx.destination, sfxType, ctx.currentTime + 0.01);
    await new Promise((r) => setTimeout(r, Math.ceil(dur * 1000) + 30));
  }

  public async renderLocalSfxToBuffer(
    sfxType: SfxTokenType,
    sampleRate = 48000
  ): Promise<{ buffer: AudioBuffer; wavBlob: Blob }> {
    // Estimate max duration per cue
    const durMap: Record<SfxTokenType, number> = {
      chime_start: 1.45,
      chime_end: 1.05,
      mic_click: 0.12,
      bzztt: 0.36,
      static: 0.3,
      glitch: 0.3,
      alarm: 0.48,
      cassette_play: 0.18,
      cassette_stop: 0.18,
      radio_scan: 0.42,
    };
    const dur = durMap[sfxType] || 0.5;
    const offline = new OfflineAudioContext(2, Math.ceil(dur * sampleRate), sampleRate);
    this.scheduleSfx(offline, offline.destination, sfxType, 0.01);
    const rendered = await offline.startRendering();
    return {
      buffer: rendered,
      wavBlob: this.audioBufferToWavBlob(rendered, 24),
    };
  }

  private getEffectivePlayableBuffer(ctx: AudioContext, rawBuffer: AudioBuffer, settings: AcousticSettings): AudioBuffer {
    const rate = settings.playbackRate || 1.0;
    const preserve = settings.preservePitch ?? true;
    if (
      this.currentRawBuffer === rawBuffer &&
      this.currentTimeStretchedBuffer &&
      Math.abs(this.lastStretchRate - rate) < 0.005 &&
      this.lastPreservePitch === preserve
    ) {
      return this.currentTimeStretchedBuffer;
    }

    this.currentRawBuffer = rawBuffer;
    this.lastStretchRate = rate;
    this.lastPreservePitch = preserve;

    if (preserve && Math.abs(rate - 1.0) >= 0.01) {
      this.currentTimeStretchedBuffer = this.timeStretchBuffer(ctx, rawBuffer, rate);
    } else {
      this.currentTimeStretchedBuffer = rawBuffer;
    }
    return this.currentTimeStretchedBuffer;
  }

  private activeLiveNodes: ReturnType<AudioEngine['buildDspChain']>['nodes'] | null = null;
  private activeBypassDryGain: GainNode | null = null;
  private activeProcessedSwitchGain: GainNode | null = null;

  /**
   * Computes exact timeline SFX cue schedule combining automatic switches (chimePrelude, pttMicClick, cassetteMechanics)
   * and any inline [SFX] markers extracted from the script text.
   */
  public buildTimelineSfxPlan(
    speechDurationSeconds: number,
    settings: AcousticSettings,
    inlineMarkers: Array<{ type: string; isStartOrEnd: 'start' | 'inline' | 'end'; charRatio: number }> = []
  ): { startDelay: number; endExtra: number; events: TimelineSfxEvent[] } {
    let startDelay = 0;
    const events: TimelineSfxEvent[] = [];

    if (settings.vintageRadioCassette === 'cassette' && settings.cassetteMechanics) {
      events.push({ id: 'auto_cass_play', type: 'cassette_play', timeSeconds: startDelay, label: 'Cassette Play' });
      startDelay += 0.12;
    } else if (settings.vintageRadioCassette === 'vintage_radio') {
      events.push({ id: 'auto_radio_scan', type: 'radio_scan', timeSeconds: startDelay, label: 'Radio Tune' });
      startDelay += 0.35;
    }

    if (settings.pttMicClick) {
      events.push({ id: 'auto_mic_in', type: 'mic_click', timeSeconds: startDelay, label: 'PTT Mic Key' });
      startDelay += 0.06;
    }

    if (settings.chimePrelude) {
      events.push({ id: 'auto_chime_start', type: 'chime_start', timeSeconds: startDelay, label: 'Intercom Start Chime' });
      startDelay += 1.28;
    }

    // Inline script markers
    inlineMarkers.forEach((m, idx) => {
      const validType = m.type as SfxTokenType;
      if (m.isStartOrEnd === 'start' && !events.some((e) => e.type === validType && e.timeSeconds < 0.5)) {
        events.push({ id: `inline_${idx}`, type: validType, timeSeconds: Math.max(0, startDelay - 0.15), label: validType });
      } else if (m.isStartOrEnd === 'end') {
        events.push({ id: `inline_${idx}`, type: validType, timeSeconds: startDelay + speechDurationSeconds + 0.06, label: validType });
      } else {
        const t = startDelay + m.charRatio * speechDurationSeconds;
        events.push({ id: `inline_${idx}`, type: validType, timeSeconds: t, label: validType });
      }
    });

    let endOffset = startDelay + speechDurationSeconds + 0.08;
    if (settings.chimeEnd) {
      events.push({ id: 'auto_chime_end', type: 'chime_end', timeSeconds: endOffset, label: 'Intercom End Chime' });
      endOffset += 0.95;
    } else if (settings.pttMicClick) {
      events.push({ id: 'auto_mic_out', type: 'mic_click', timeSeconds: endOffset, label: 'PTT Mic Release' });
      endOffset += 0.08;
    }

    if (settings.vintageRadioCassette === 'cassette' && settings.cassetteMechanics) {
      events.push({ id: 'auto_cass_stop', type: 'cassette_stop', timeSeconds: endOffset, label: 'Cassette Stop' });
      endOffset += 0.15;
    }

    return {
      startDelay,
      endExtra: Math.max(0, endOffset - (startDelay + speechDurationSeconds)),
      events,
    };
  }

  public async playBuffer(
    rawBuffer: AudioBuffer,
    settings: AcousticSettings,
    offsetSeconds = 0,
    inlineMarkers: Array<{ type: string; isStartOrEnd: 'start' | 'inline' | 'end'; charRatio: number }> = [],
    onEnded?: () => void
  ): Promise<void> {
    const ctx = this.init();
    this.stop();

    const playbackId = ++this.activePlaybackId;
    this.onEndedCallback = onEnded || null;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.82;
    this.analyser.connect(ctx.destination);

    const playable = this.getEffectivePlayableBuffer(ctx, rawBuffer, settings);
    const effectiveRate = settings.preservePitch ? 1.0 : settings.playbackRate || 1.0;
    const effectiveSpeechDuration = playable.duration / effectiveRate;

    const chain = this.buildDspChain(ctx, settings, this.analyser);
    this.activeLiveNodes = chain.nodes || null;
    this.activeBypassDryGain = chain.bypassDryGain || null;
    this.activeProcessedSwitchGain = chain.processedWetSwitchGain || null;

    const plan = offsetSeconds === 0
      ? this.buildTimelineSfxPlan(effectiveSpeechDuration, settings, inlineMarkers)
      : { startDelay: 0, endExtra: 0, events: [] };

    const speechStartTime = ctx.currentTime + plan.startDelay;

    // Schedule all timeline SFX events through the DSP chain (or clean bypass target)
    for (const ev of plan.events) {
      const targetTime = ctx.currentTime + ev.timeSeconds;
      const delayMs = Math.max(0, (targetTime - ctx.currentTime) * 1000);
      const timer = window.setTimeout(() => {
        if (this.activePlaybackId !== playbackId) return;
        this.scheduleSfx(ctx, chain.voiceInput, ev.type, Math.max(ctx.currentTime, targetTime));
      }, Math.max(0, delayMs - 30));
      this.scheduledTimers.push(timer);
    }

    this.sourceNode = ctx.createBufferSource();
    this.sourceNode.buffer = playable;
    this.sourceNode.playbackRate.setValueAtTime(effectiveRate, ctx.currentTime);
    this.sourceNode.loop = this.isLooping;
    this.sourceNode.connect(chain.voiceInput);

    this.startTime = speechStartTime - offsetSeconds / effectiveRate;
    this.pauseOffset = offsetSeconds;
    this.isPlaying = true;

    this.sourceNode.onended = () => {
      if (this.activePlaybackId !== playbackId) return;
      const finishDelay = Math.max(0, plan.endExtra * 1000);
      const finishTimer = window.setTimeout(() => {
        if (this.activePlaybackId !== playbackId) return;
        this.isPlaying = false;
        this.pauseOffset = 0;
        this.cleanupLiveNodes();
        if (this.onEndedCallback) this.onEndedCallback();
      }, finishDelay);
      this.scheduledTimers.push(finishTimer);
    };

    this.sourceNode.start(speechStartTime, Math.min(offsetSeconds, Math.max(0, playable.duration - 0.01)));
  }

  public pause(): number {
    if (!this.isPlaying || !this.ctx) return this.pauseOffset;
    const rate = this.sourceNode?.playbackRate.value || 1.0;
    const elapsed = Math.max(0, (this.ctx.currentTime - this.startTime) * rate);
    this.pauseOffset = elapsed;
    this.activePlaybackId++;
    this.clearTimers();
    this.stopSourceOnly();
    this.isPlaying = false;
    return this.pauseOffset;
  }

  public resume(
    settings: AcousticSettings,
    inlineMarkers: Array<{ type: string; isStartOrEnd: 'start' | 'inline' | 'end'; charRatio: number }> = [],
    onEnded?: () => void
  ) {
    if (!this.currentRawBuffer) return;
    this.playBuffer(this.currentRawBuffer, settings, this.pauseOffset, inlineMarkers, onEnded);
  }

  public stop() {
    this.activePlaybackId++;
    this.clearTimers();
    this.stopSourceOnly();
    this.pauseOffset = 0;
    this.isPlaying = false;
  }

  private clearTimers() {
    for (const id of this.scheduledTimers) {
      clearTimeout(id);
    }
    this.scheduledTimers = [];
  }

  private stopSourceOnly() {
    this.cleanupLiveNodes();
    if (this.sourceNode) {
      try {
        this.sourceNode.onended = null;
        this.sourceNode.stop();
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
  }

  private cleanupLiveNodes() {
    const n = this.activeLiveNodes;
    if (n) {
      try { n.lfo1?.stop(); } catch {}
      try { n.lfo2?.stop(); } catch {}
      try { n.noiseSrc?.stop(); } catch {}
      try { n.lfo1?.disconnect(); n.lfo2?.disconnect(); n.noiseSrc?.disconnect(); } catch {}
      this.activeLiveNodes = null;
    }
    this.activeBypassDryGain = null;
    this.activeProcessedSwitchGain = null;
  }

  public getPlaybackState(): {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
  } {
    const duration = this.currentTimeStretchedBuffer?.duration || this.currentRawBuffer?.duration || 0;
    if (!this.isPlaying || !this.ctx) {
      return { isPlaying: false, currentTime: Math.min(this.pauseOffset, duration), duration };
    }
    const rate = this.sourceNode?.playbackRate.value || 1.0;
    const elapsed = Math.max(0, (this.ctx.currentTime - this.startTime) * rate);
    return {
      isPlaying: true,
      currentTime: Math.min(elapsed, duration),
      duration,
    };
  }

  /**
   * Live real-time update of all continuous DSP parameters + instant A/B bypass toggle
   */
  public updateSettings(settings: AcousticSettings) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const n = this.activeLiveNodes;

    if (this.activeBypassDryGain && this.activeProcessedSwitchGain) {
      this.activeBypassDryGain.gain.setValueAtTime(settings.bypassDSP ? 1 : 0, now);
      this.activeProcessedSwitchGain.gain.setValueAtTime(settings.bypassDSP ? 0 : 1, now);
    }

    if (!n) return;
    n.master.gain.setValueAtTime(settings.volume ?? 0.9, now);
    n.inputGain.gain.setValueAtTime(Math.pow(10, (settings.inputGainDb || 0) / 20), now);
    n.bass.gain.setValueAtTime(settings.bassBoost || 0, now);
    n.mid.frequency.setValueAtTime(settings.midFreq || 1800, now);
    n.mid.gain.setValueAtTime(settings.midBoost || 0, now);
    n.treble.gain.setValueAtTime(settings.trebleBoost || 0, now);
    n.deEsser.gain.setValueAtTime(-(settings.deEsserAmount || 0) * 8.5, now);
    n.hp.frequency.setValueAtTime(Math.max(20, settings.highpassFreq || 45), now);
    n.lp.frequency.setValueAtTime(Math.min(20000, settings.lowpassFreq || 18500), now);
    n.radioPeak.gain.setValueAtTime(settings.radioBandpass ? 4.5 : settings.paBandpass ? 1.5 : 0, now);

    const dist = Math.max(0.15, Math.min(8.0, settings.distanceMeters || 0.35));
    n.distanceLp.frequency.setValueAtTime(Math.max(3200, 20000 - Math.max(0, dist - 0.4) * 2100), now);

    const effectiveReverb = Math.min(1, (settings.reverbAmount || 0) + Math.min(0.45, Math.max(0, dist - 0.5) * 0.06));
    n.dryGain.gain.setValueAtTime(Math.max(0.35, 1 - effectiveReverb * 0.35), now);
    n.wetGain.gain.setValueAtTime(effectiveReverb * 0.55, now);

    n.delayNode.delayTime.setValueAtTime(Math.max(0.001, (settings.delayTimeMs || 0) / 1000), now);
    n.delayFb.gain.setValueAtTime(Math.min(0.7, settings.delayFeedback || 0), now);
    n.delayWet.gain.setValueAtTime((settings.delayTimeMs || 0) > 2 ? settings.delayMix || 0 : 0, now);

    n.comp.threshold.setValueAtTime(settings.compressorThreshold ?? -18, now);
    n.comp.ratio.setValueAtTime(Math.max(1, settings.compressorRatio ?? 2.5), now);
    n.limiter.threshold.setValueAtTime(settings.limiterEnabled ? settings.limiterCeilingDb ?? -0.8 : 0, now);
    n.limiter.ratio.setValueAtTime(settings.limiterEnabled ? 20 : 1, now);
    n.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, settings.stereoPan || 0)), now);

    if (n.lfoGain) {
      n.lfoGain.gain.setValueAtTime((settings.wowFlutterAmount || 0) * 0.0022, now);
    }
    if (n.noiseGain) {
      n.noiseGain.gain.setValueAtTime(
        this.getNoiseGainLevel(settings.backgroundNoiseType, settings.backgroundNoiseLevel),
        now
      );
    }
    if (this.sourceNode && !settings.preservePitch) {
      this.sourceNode.playbackRate.setValueAtTime(settings.playbackRate || 1.0, now);
    }
  }

  /**
   * Offline WAV Render with 100% parity to the live 17-module DSP chain,
   * pitch-preserving WSOLA time-stretch, and all timeline SFX markers!
   */
  public async renderWavWithEffects(
    rawBuffer: AudioBuffer,
    settings: AcousticSettings,
    inlineMarkers: Array<{ type: string; isStartOrEnd: 'start' | 'inline' | 'end'; charRatio: number }> = []
  ): Promise<Blob> {
    const sampleRate = rawBuffer.sampleRate || 24000;
    const rate = settings.playbackRate || 1.0;

    // Create stretched buffer on a temporary dummy offline context if needed
    let playable = rawBuffer;
    if (settings.preservePitch && Math.abs(rate - 1.0) >= 0.01) {
      const dummy = new OfflineAudioContext(rawBuffer.numberOfChannels, 1, sampleRate);
      playable = this.timeStretchBuffer(dummy, rawBuffer, rate);
    }

    const effectiveRate = settings.preservePitch ? 1.0 : rate;
    const speechDuration = playable.duration / effectiveRate;
    const plan = this.buildTimelineSfxPlan(speechDuration, settings, inlineMarkers);
    const reverbTail = settings.bypassDSP ? 0.15 : 1.1;
    const totalDuration = plan.startDelay + speechDuration + plan.endExtra + reverbTail;
    const totalSamples = Math.max(1, Math.ceil(totalDuration * sampleRate));

    const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
    const chain = this.buildDspChain(offlineCtx, settings, offlineCtx.destination, totalDuration);

    for (const ev of plan.events) {
      this.scheduleSfx(offlineCtx, chain.voiceInput, ev.type, ev.timeSeconds);
    }

    const src = offlineCtx.createBufferSource();
    src.buffer = playable;
    src.playbackRate.value = effectiveRate;
    src.connect(chain.voiceInput);
    src.start(plan.startDelay);

    const rendered = await offlineCtx.startRendering();
    return this.audioBufferToWavBlob(rendered);
  }

  /**
   * Multi-Character Scene Stitcher:
   * Independently renders each DialogueSegment through its own AcousticSettings + volume + SFX cues,
   * applies smooth 20ms crossfades to eliminate boundary clicks, and inserts exact pause durations.
   */
  public async stitchSegmentsToMaster(
    segments: SegmentMixInput[]
  ): Promise<{ masterBuffer: AudioBuffer; wavBlob: Blob }> {
    if (segments.length === 0) {
      throw new Error('No ready segments to stitch.');
    }

    const sampleRate = segments[0].buffer.sampleRate || 24000;
    const renderedSegments: AudioBuffer[] = [];

    for (const seg of segments) {
      const s = seg.settings;
      const rate = s.playbackRate || 1.0;
      let playable = seg.buffer;
      if (s.preservePitch && Math.abs(rate - 1.0) >= 0.01) {
        const dummy = new OfflineAudioContext(seg.buffer.numberOfChannels, 1, sampleRate);
        playable = this.timeStretchBuffer(dummy, seg.buffer, rate);
      }

      const effRate = s.preservePitch ? 1.0 : rate;
      const speechDur = playable.duration / effRate;
      const segTail = s.bypassDSP ? 0.08 : 0.45;
      const preDelay = seg.sfxCues.includes('mic_click') || s.pttMicClick ? 0.06 : 0;
      const segDur = preDelay + speechDur + segTail;
      const offline = new OfflineAudioContext(2, Math.ceil(segDur * sampleRate), sampleRate);

      const segSettings = { ...s, volume: (s.volume ?? 0.9) * seg.volume };
      const chain = this.buildDspChain(offline, segSettings, offline.destination, segDur);

      if (seg.sfxCues.includes('mic_click') || s.pttMicClick) {
        this.scheduleSfx(offline, chain.voiceInput, 'mic_click', 0);
      }
      seg.sfxCues
        .filter((c) => c !== 'mic_click')
        .forEach((cue, i) => {
          const offset = cue === 'chime_end' || cue === 'cassette_stop' ? preDelay + speechDur + 0.04 : i * 0.25;
          this.scheduleSfx(offline, chain.voiceInput, cue, offset);
        });

      const src = offline.createBufferSource();
      src.buffer = playable;
      src.playbackRate.value = effRate;
      src.connect(chain.voiceInput);
      src.start(preDelay);

      renderedSegments.push(await offline.startRendering());
    }

    // Calculate total master length
    let totalSamples = 0;
    for (let i = 0; i < renderedSegments.length; i++) {
      totalSamples += renderedSegments[i].length;
      if (i < renderedSegments.length - 1) {
        totalSamples += Math.floor(((segments[i].pauseAfterMs || 350) / 1000) * sampleRate);
      }
    }

    const liveCtx = this.init();
    const masterBuffer = liveCtx.createBuffer(2, Math.max(1, totalSamples), sampleRate);
    const outL = masterBuffer.getChannelData(0);
    const outR = masterBuffer.getChannelData(1);

    const fadeSamples = Math.floor(0.018 * sampleRate);
    let cursor = 0;

    for (let i = 0; i < renderedSegments.length; i++) {
      const buf = renderedSegments[i];
      const inL = buf.getChannelData(0);
      const inR = buf.numberOfChannels > 1 ? buf.getChannelData(1) : inL;

      for (let s = 0; s < buf.length && cursor + s < totalSamples; s++) {
        let env = 1;
        if (s < fadeSamples) env = s / fadeSamples;
        else if (s > buf.length - fadeSamples) env = (buf.length - s) / fadeSamples;
        outL[cursor + s] += inL[s] * env;
        outR[cursor + s] += inR[s] * env;
      }

      cursor += buf.length;
      if (i < renderedSegments.length - 1) {
        cursor += Math.floor(((segments[i].pauseAfterMs || 350) / 1000) * sampleRate);
      }
    }

    // Normalize softly if summed tails exceeded -0.5 dB
    let maxAbs = 0;
    for (let i = 0; i < totalSamples; i++) {
      maxAbs = Math.max(maxAbs, Math.abs(outL[i]), Math.abs(outR[i]));
    }
    if (maxAbs > 0.94) {
      const scale = 0.94 / maxAbs;
      for (let i = 0; i < totalSamples; i++) {
        outL[i] *= scale;
        outR[i] *= scale;
      }
    }

    return {
      masterBuffer,
      wavBlob: this.audioBufferToWavBlob(masterBuffer),
    };
  }

  /**
   * Computes dialogue activity windows [start, end] across Primary & Secondary Dialogue tracks
   * so background ambience, music, and textures automatically duck around speech cleanly.
   */
  private computeDialogueActivityWindows(clips: MultitrackRenderClip[]): Array<{ start: number; end: number }> {
    const windows = clips
      .filter(
        ({ clip }) =>
          (clip.trackId === 'dialogue_primary' ||
            clip.trackId === 'dialogue_secondary' ||
            clip.elementType === 'dialogue') &&
          !clip.intentionalSilence &&
          clip.elementType !== 'silence'
      )
      .map(({ clip, buffer }) => {
        const trimIn = Math.max(0, clip.trimStartSec || 0);
        const rawEnd = clip.trimEndSec > 0 ? clip.trimEndSec : buffer.duration;
        const effectiveDur = Math.max(0.1, Math.min(clip.durationSec || rawEnd - trimIn, buffer.duration - trimIn));
        return {
          start: Math.max(0, clip.startTimeSec - 0.14),
          end: clip.startTimeSec + effectiveDur + 0.22,
        };
      })
      .sort((a, b) => a.start - b.start);

    const merged: Array<{ start: number; end: number }> = [];
    for (const w of windows) {
      const last = merged[merged.length - 1];
      if (last && w.start <= last.end) {
        last.end = Math.max(last.end, w.end);
      } else {
        merged.push({ ...w });
      }
    }
    return merged;
  }

  private buildFadeCurveSamples(
    curveType: FadeCurveType,
    direction: 'in' | 'out',
    fromVal: number,
    toVal: number,
    steps = 48
  ): Float32Array {
    const arr = new Float32Array(steps);
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      let k = t;
      if (curveType === 'equal_power') {
        k = direction === 'in' ? Math.sin(t * Math.PI * 0.5) : 1 - Math.cos(t * Math.PI * 0.5);
      } else if (curveType === 's_curve') {
        k = 0.5 * (1 - Math.cos(Math.PI * t));
      } else if (curveType === 'exponential') {
        k = direction === 'in' ? Math.pow(t, 2.2) : 1 - Math.pow(1 - t, 2.2);
      }
      arr[i] = Math.max(0.0001, fromVal + (toVal - fromVal) * k);
    }
    return arr;
  }

  private applyClipFadeEnvelope(
    gainParam: AudioParam,
    baseGain: number,
    fadeIn: number,
    fadeOut: number,
    fadeCurve: FadeCurveType,
    scheduleAt: number,
    actualDur: number,
    srcOffsetInsideClip: number
  ) {
    const safeBase = Math.max(0.0001, baseGain);
    const remainingFadeIn = Math.max(0, fadeIn - srcOffsetInsideClip);

    if (remainingFadeIn > 0.012) {
      const initialRatio = srcOffsetInsideClip > 0 ? srcOffsetInsideClip / Math.max(0.01, fadeIn) : 0;
      const startGain = Math.max(0.0001, safeBase * initialRatio);
      gainParam.setValueAtTime(startGain, scheduleAt);
      if (fadeCurve === 'linear') {
        gainParam.linearRampToValueAtTime(safeBase, scheduleAt + remainingFadeIn);
      } else {
        const samples = this.buildFadeCurveSamples(fadeCurve, 'in', startGain, safeBase);
        try {
          gainParam.setValueCurveAtTime(samples, scheduleAt, remainingFadeIn);
        } catch {
          gainParam.linearRampToValueAtTime(safeBase, scheduleAt + remainingFadeIn);
        }
      }
    } else {
      gainParam.setValueAtTime(safeBase, scheduleAt);
    }

    if (fadeOut > 0.012 && actualDur > remainingFadeIn + fadeOut + 0.01) {
      const fadeOutBegin = scheduleAt + actualDur - fadeOut;
      gainParam.setValueAtTime(safeBase, fadeOutBegin);
      if (fadeCurve === 'linear') {
        gainParam.linearRampToValueAtTime(0.0001, scheduleAt + actualDur);
      } else {
        const samples = this.buildFadeCurveSamples(fadeCurve, 'out', safeBase, 0.0001);
        try {
          gainParam.setValueCurveAtTime(samples, fadeOutBegin, fadeOut);
        } catch {
          gainParam.linearRampToValueAtTime(0.0001, scheduleAt + actualDur);
        }
      }
    }
  }

  private scheduleAutomationPoints(
    param: AudioParam,
    points: AutomationPoint[] | undefined,
    field: 'volume' | 'pan',
    baseValue: number,
    timelineOffsetSec: number,
    ctxNow: number,
    totalHorizonSec: number
  ) {
    if (!points || points.length === 0) return;
    const sorted = [...points].sort((a, b) => a.timeSec - b.timeSec);
    const getVal = (p: AutomationPoint): number => {
      if (field === 'pan') {
        return Math.max(-1, Math.min(1, typeof p.pan === 'number' ? p.pan : baseValue));
      }
      return Math.max(0, Math.min(2.0, (p.volume ?? 1) * baseValue));
    };

    // Compute value right at timelineOffsetSec
    let startVal = baseValue;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].timeSec <= timelineOffsetSec) {
        startVal = getVal(sorted[i]);
      } else {
        if (i > 0) {
          const prev = sorted[i - 1];
          const next = sorted[i];
          const span = Math.max(0.001, next.timeSec - prev.timeSec);
          const frac = (timelineOffsetSec - prev.timeSec) / span;
          startVal = getVal(prev) + (getVal(next) - getVal(prev)) * frac;
        }
        break;
      }
    }

    param.setValueAtTime(startVal, ctxNow);
    for (const pt of sorted) {
      if (pt.timeSec > timelineOffsetSec && pt.timeSec <= timelineOffsetSec + totalHorizonSec + 1) {
        const targetTime = ctxNow + (pt.timeSec - timelineOffsetSec);
        param.linearRampToValueAtTime(getVal(pt), targetTime);
      }
    }
  }

  private scheduleSeamlessClipPlayback(
    ctx: BaseAudioContext,
    destination: AudioNode,
    buffer: AudioBuffer,
    trimIn: number,
    trimEnd: number,
    playDur: number,
    srcOffsetInsideClip: number,
    scheduleAt: number,
    loop: boolean,
    activeSources: AudioScheduledSourceNode[]
  ) {
    const avail = Math.max(0.08, Math.min(buffer.duration, trimEnd > trimIn ? trimEnd : buffer.duration) - trimIn);
    if (!loop || playDur - srcOffsetInsideClip <= avail + 0.05) {
      const actualDur = Math.max(0.02, playDur - srcOffsetInsideClip);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(destination);
      const startOff = trimIn + (srcOffsetInsideClip % avail);
      src.start(scheduleAt, startOff, Math.min(actualDur, Math.max(0.02, buffer.duration - startOff)));
      activeSources.push(src);
      return;
    }

    // Tile overlapping equal-power crossfaded segments for seamless continuous ambience/room tone
    const overlap = Math.min(1.8, Math.max(0.25, avail * 0.22));
    const step = Math.max(0.12, avail - overlap);
    const totalNeeded = Math.max(0.1, playDur - srcOffsetInsideClip);
    let cursor = 0;

    while (cursor < totalNeeded - 0.01) {
      const sliceOffsetInFirst = cursor === 0 ? srcOffsetInsideClip % step : 0;
      const segDur = Math.min(avail - sliceOffsetInFirst, totalNeeded - cursor + (cursor + step < totalNeeded ? overlap * 0.5 : 0));
      if (segDur <= 0.03) break;

      const segGain = ctx.createGain();
      const segStartCtx = scheduleAt + cursor;
      const isFirst = cursor === 0;
      const isLast = cursor + step >= totalNeeded - 0.01;

      if (!isFirst && segDur > overlap) {
        const inCurve = this.buildFadeCurveSamples('equal_power', 'in', 0.0001, 1.0, 24);
        segGain.gain.setValueAtTime(0.0001, segStartCtx);
        try {
          segGain.gain.setValueCurveAtTime(inCurve, segStartCtx, Math.min(overlap, segDur * 0.45));
        } catch {
          segGain.gain.linearRampToValueAtTime(1.0, segStartCtx + Math.min(overlap, segDur * 0.45));
        }
      } else {
        segGain.gain.setValueAtTime(1.0, segStartCtx);
      }

      if (!isLast && segDur > overlap) {
        const fadeOutStart = segStartCtx + segDur - overlap;
        const outCurve = this.buildFadeCurveSamples('equal_power', 'out', 1.0, 0.0001, 24);
        try {
          segGain.gain.setValueCurveAtTime(outCurve, fadeOutStart, overlap);
        } catch {
          segGain.gain.linearRampToValueAtTime(0.0001, segStartCtx + segDur);
        }
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(segGain);
      segGain.connect(destination);
      src.start(segStartCtx, trimIn + sliceOffsetInFirst, Math.min(segDur, buffer.duration - (trimIn + sliceOffsetInFirst)));
      activeSources.push(src);

      cursor += step - sliceOffsetInFirst;
    }
  }

  /**
   * Builds a pure spectral/device-character coloration chain WITHOUT isolated reverb or noise floor
   * so secondary transmitted sources (e.g. walkie-talkie over a room recorder) retain shared acoustic continuity.
   */
  private buildLightweightPerspectiveColoration(
    ctx: BaseAudioContext,
    settings: AcousticSettings,
    distanceMeters: number,
    destination: AudioNode
  ): AudioNode {
    const now = ctx.currentTime;
    const input = ctx.createGain();

    const micSpec = this.getMicColorationParams(settings.micColoration || 'flat_condenser');
    const mic1 = ctx.createBiquadFilter();
    mic1.type = 'peaking';
    mic1.frequency.setValueAtTime(micSpec.f1, now);
    mic1.Q.setValueAtTime(micSpec.q1, now);
    mic1.gain.setValueAtTime(micSpec.g1, now);

    const mic2 = ctx.createBiquadFilter();
    mic2.type = 'peaking';
    mic2.frequency.setValueAtTime(micSpec.f2, now);
    mic2.Q.setValueAtTime(micSpec.q2, now);
    mic2.gain.setValueAtTime(micSpec.g2, now);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(Math.max(20, settings.highpassFreq || 45), now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(20000, settings.lowpassFreq || 18500), now);

    const radioPeak = ctx.createBiquadFilter();
    radioPeak.type = 'peaking';
    radioPeak.frequency.setValueAtTime(2150, now);
    radioPeak.Q.setValueAtTime(1.6, now);
    radioPeak.gain.setValueAtTime(settings.radioBandpass ? 4.2 : settings.paBandpass ? 1.5 : 0, now);

    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    const dist = Math.max(0.15, Math.min(8.0, distanceMeters || 0.4));
    distLp.frequency.setValueAtTime(Math.max(3600, 20000 - Math.max(0, dist - 0.5) * 2000), now);

    const drive = Math.min(1, (settings.saturationDrive || 0) * 0.65 + (settings.tapeSaturation || 0) * 0.75);
    input.connect(mic1);
    mic1.connect(mic2);
    mic2.connect(hp);
    hp.connect(lp);
    lp.connect(radioPeak);
    radioPeak.connect(distLp);

    if (drive > 0.02) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.makeSaturationCurve(drive) as any;
      shaper.oversample = '2x';
      distLp.connect(shaper);
      shaper.connect(destination);
    } else {
      distLp.connect(destination);
    }

    return input;
  }

  /**
   * Builds and schedules the complete 10-track scene graph into either an OfflineAudioContext (for 48kHz 24-bit mix/stems)
   * or a live AudioContext (for real-time multitrack auditioning).
   * Supports V6.0 Shared Environmental Reverb Bus, Shared Persistent Device Perspective,
   * Continuous Room Tone (respecting intentionalSilence dropouts), Adaptive Fade Curves, and Live AnalyserNode Meters.
   */
  private scheduleMultitrackGraph(
    ctx: BaseAudioContext,
    destination: AudioNode,
    tracks: TimelineTrack[],
    clips: MultitrackRenderClip[],
    mixSettings: MasterMixSettings,
    stemMode: MultitrackStemMode = 'master',
    offsetSeconds = 0,
    sharedBusSettings: SharedBusSettings = DEFAULT_SHARED_BUS_SETTINGS,
    qualityMode: ProductionQualityMode = 'professional_production',
    attachLiveMeters = false
  ): {
    totalDuration: number;
    stopAllSources: () => void;
  } {
    const activeSources: AudioScheduledSourceNode[] = [];
    const now = ctx.currentTime;

    if (attachLiveMeters) {
      this.trackAnalysers.clear();
      this.liveMasterComp = null;
    }

    const anySolo = tracks.some((t) => !t.isMaster && t.solo);
    const dialogueWindows = mixSettings.autoDuckingEnabled ? this.computeDialogueActivityWindows(clips) : [];

    // Identify intentional digital dropouts / silence clips where even room tone drops out
    const intentionalSilenceWindows = clips
      .filter(({ clip }) => Boolean(clip.intentionalSilence || clip.elementType === 'silence'))
      .map(({ clip }) => ({
        start: Math.max(0, clip.startTimeSec),
        end: Math.max(clip.startTimeSec + 0.05, clip.startTimeSec + (clip.durationSec || 0.5)),
      }))
      .sort((a, b) => a.start - b.start);

    // Compute total duration early for continuous room tone & device noise floor
    const includedClips = clips.filter(({ clip }) => {
      if (clip.elementType === 'silence' || clip.status === 'silence') return false;
      const track = tracks.find((t) => t.id === clip.trackId);
      if (!track || track.mute) return false;
      if (anySolo && !track.solo) return false;

      if (stemMode === 'clean_dialogue' || stemMode === 'processed_dialogue') {
        return clip.trackId === 'dialogue_primary' || clip.trackId === 'dialogue_secondary' || clip.trackId === 'vocal_expressions';
      }
      if (stemMode === 'foley_mechanical') {
        return clip.trackId === 'foley_physical' || clip.trackId === 'mechanical_sounds' || clip.trackId === 'radio_recording_fx';
      }
      if (stemMode === 'ambience_textures') {
        return clip.trackId === 'environmental_ambience' || clip.trackId === 'anomalous_textures' || clip.trackId === 'music_optional';
      }
      return true;
    });

    let maxEndSec = 0.5;
    includedClips.forEach(({ clip, buffer }) => {
      const trimIn = Math.max(0, clip.trimStartSec || 0);
      const avail = Math.max(0.05, buffer.duration - trimIn);
      const playDur = clip.loop ? Math.max(0.5, clip.durationSec || avail) : Math.min(clip.durationSec || avail, avail);
      maxEndSec = Math.max(maxEndSec, clip.startTimeSec + playDur);
    });
    const totalSceneDuration = maxEndSec + 1.25;

    // Master Bus Processing Chain
    const masterPreBus = ctx.createGain();
    const masterTrack = tracks.find((t) => t.id === 'master_bus');
    masterPreBus.gain.setValueAtTime(masterTrack && !masterTrack.mute ? masterTrack.volume : 0.95, now);

    const masterBass = ctx.createBiquadFilter();
    masterBass.type = 'lowshelf';
    masterBass.frequency.setValueAtTime(100, now);
    masterBass.gain.setValueAtTime(stemMode === 'clean_dialogue' ? 0 : mixSettings.masterBassDb || 0, now);

    const masterPresence = ctx.createBiquadFilter();
    masterPresence.type = 'peaking';
    masterPresence.frequency.setValueAtTime(2800, now);
    masterPresence.Q.setValueAtTime(0.8, now);
    masterPresence.gain.setValueAtTime(stemMode === 'clean_dialogue' ? 0 : mixSettings.masterPresenceDb || 0, now);

    const masterAir = ctx.createBiquadFilter();
    masterAir.type = 'highshelf';
    masterAir.frequency.setValueAtTime(9500, now);
    masterAir.gain.setValueAtTime(stemMode === 'clean_dialogue' ? 0 : mixSettings.masterAirDb || 0, now);

    const masterComp = ctx.createDynamicsCompressor();
    masterComp.threshold.setValueAtTime(stemMode === 'clean_dialogue' ? -6 : mixSettings.masterThresholdDb, now);
    masterComp.ratio.setValueAtTime(stemMode === 'clean_dialogue' ? 1.2 : mixSettings.masterRatio, now);
    masterComp.knee.setValueAtTime(12, now);
    if (attachLiveMeters) {
      this.liveMasterComp = masterComp;
    }

    const masterLimiter = ctx.createDynamicsCompressor();
    masterLimiter.threshold.setValueAtTime(mixSettings.limiterCeilingDb ?? -0.6, now);
    masterLimiter.ratio.setValueAtTime(20, now);
    masterLimiter.attack.setValueAtTime(0.001, now);
    masterLimiter.release.setValueAtTime(0.05, now);

    masterPreBus.connect(masterBass);
    masterBass.connect(masterPresence);
    masterPresence.connect(masterAir);
    masterAir.connect(masterComp);
    masterComp.connect(masterLimiter);

    if (attachLiveMeters && ctx instanceof AudioContext) {
      const masterMeter = ctx.createAnalyser();
      masterMeter.fftSize = 256;
      masterMeter.smoothingTimeConstant = 0.72;
      masterLimiter.connect(masterMeter);
      masterMeter.connect(destination);
      this.trackAnalysers.set('master_bus', masterMeter);
    } else {
      masterLimiter.connect(destination);
    }

    // Shared Bus Stage (Professional Production & Manual Studio)
    const useSharedAcousticSpace = qualityMode !== 'raw_assembly' && stemMode !== 'clean_dialogue';

    // Bus 8: Shared Persistent Recording Device Perspective Stage
    const sharedDeviceInput = ctx.createGain();
    sharedDeviceInput.gain.setValueAtTime(
      sharedBusSettings.busGains?.master_perspective_bus ?? 1.0,
      now
    );

    if (useSharedAcousticSpace && sharedBusSettings.devicePerspectiveEnabled) {
      const devSpec = getPerspectiveSettings(sharedBusSettings.devicePerspectiveId || 'digital_voice_recorder');
      const devMic = this.getMicColorationParams(devSpec.micColoration || 'flat_condenser');

      const dMic1 = ctx.createBiquadFilter();
      dMic1.type = 'peaking';
      dMic1.frequency.setValueAtTime(devMic.f1, now);
      dMic1.Q.setValueAtTime(devMic.q1, now);
      dMic1.gain.setValueAtTime(devMic.g1 * 0.75, now);

      const dMic2 = ctx.createBiquadFilter();
      dMic2.type = 'peaking';
      dMic2.frequency.setValueAtTime(devMic.f2, now);
      dMic2.Q.setValueAtTime(devMic.q2, now);
      dMic2.gain.setValueAtTime(devMic.g2 * 0.75, now);

      const dHp = ctx.createBiquadFilter();
      dHp.type = 'highpass';
      dHp.frequency.setValueAtTime(Math.max(22, devSpec.highpassFreq || 40), now);

      const dLp = ctx.createBiquadFilter();
      dLp.type = 'lowpass';
      dLp.frequency.setValueAtTime(Math.min(20000, devSpec.lowpassFreq || 17500), now);

      const dDrive = Math.min(1, sharedBusSettings.deviceSaturation ?? devSpec.saturationDrive ?? 0.12);
      const dShaper = ctx.createWaveShaper();
      dShaper.curve = this.makeSaturationCurve(dDrive * 0.65) as any;
      dShaper.oversample = '2x';

      sharedDeviceInput.connect(dMic1);
      dMic1.connect(dMic2);
      dMic2.connect(dHp);
      dHp.connect(dLp);
      dLp.connect(dShaper);

      let devTail: AudioNode = dShaper;
      const wowAmount = sharedBusSettings.deviceWowFlutter ?? devSpec.wowFlutterAmount ?? 0;
      if (wowAmount > 0.015) {
        const tapeDelay = ctx.createDelay(0.05);
        tapeDelay.delayTime.setValueAtTime(0.012, now);
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.55, now);
        const lfoG = ctx.createGain();
        lfoG.gain.setValueAtTime(wowAmount * 0.0018, now);
        lfo.connect(lfoG);
        lfoG.connect(tapeDelay.delayTime);
        lfo.start(0);
        activeSources.push(lfo);
        devTail.connect(tapeDelay);
        devTail = tapeDelay;
      }

      devTail.connect(masterPreBus);

      // Continuous Room Tone & Device Noise Floor spanning the entire scene (never cuts out between dialogue!)
      const remainingDur = Math.max(0.5, totalSceneDuration - offsetSeconds);
      if ((sharedBusSettings.continuousRoomToneLevel || 0) > 0.005) {
        const roomNoiseBuf = this.createNoiseBuffer(ctx, 'room_tone', 4.0);
        const roomNoiseSrc = ctx.createBufferSource();
        roomNoiseSrc.buffer = roomNoiseBuf;
        roomNoiseSrc.loop = true;

        const rGain = ctx.createGain();
        const rLevel = this.getNoiseGainLevel('room_tone', sharedBusSettings.continuousRoomToneLevel);
        rGain.gain.setValueAtTime(rLevel, now);

        // Drop out only during explicit intentional silence / recording cutouts
        intentionalSilenceWindows.forEach((win) => {
          const s = win.start - offsetSeconds;
          const e = win.end - offsetSeconds;
          if (e <= 0) return;
          rGain.gain.setValueAtTime(rLevel, now + Math.max(0, s));
          rGain.gain.linearRampToValueAtTime(0.0001, now + Math.max(0, s + 0.03));
          rGain.gain.setValueAtTime(0.0001, now + Math.max(0, e - 0.03));
          rGain.gain.linearRampToValueAtTime(rLevel, now + Math.max(0, e + 0.03));
        });

        roomNoiseSrc.connect(rGain);
        rGain.connect(masterPreBus);
        roomNoiseSrc.start(now);
        roomNoiseSrc.stop(now + remainingDur);
        activeSources.push(roomNoiseSrc);
      }

      if ((sharedBusSettings.deviceNoiseFloorLevel || 0) > 0.005) {
        const devNoiseType: BackgroundNoiseType =
          devSpec.backgroundNoiseType && devSpec.backgroundNoiseType !== 'none'
            ? devSpec.backgroundNoiseType
            : 'tape_hiss';
        const devNoiseBuf = this.createNoiseBuffer(ctx, devNoiseType, 4.0);
        const devNoiseSrc = ctx.createBufferSource();
        devNoiseSrc.buffer = devNoiseBuf;
        devNoiseSrc.loop = true;

        const nGain = ctx.createGain();
        const nLevel = this.getNoiseGainLevel(devNoiseType, sharedBusSettings.deviceNoiseFloorLevel);
        nGain.gain.setValueAtTime(nLevel, now);

        intentionalSilenceWindows.forEach((win) => {
          const s = win.start - offsetSeconds;
          const e = win.end - offsetSeconds;
          if (e <= 0) return;
          nGain.gain.setValueAtTime(nLevel, now + Math.max(0, s));
          nGain.gain.linearRampToValueAtTime(0.0001, now + Math.max(0, s + 0.03));
          nGain.gain.setValueAtTime(0.0001, now + Math.max(0, e - 0.03));
          nGain.gain.linearRampToValueAtTime(nLevel, now + Math.max(0, e + 0.03));
        });

        devNoiseSrc.connect(nGain);
        nGain.connect(masterPreBus);
        devNoiseSrc.start(now);
        devNoiseSrc.stop(now + remainingDur);
        activeSources.push(devNoiseSrc);
      }
    } else {
      sharedDeviceInput.connect(masterPreBus);
    }

    // Bus 7: Shared Environmental Room Reverb Bus (feeds into Shared Recording Device so reverb sounds captured in the same room!)
    let sharedReverbSendInput: AudioNode | null = null;
    if (useSharedAcousticSpace && sharedBusSettings.sharedReverbEnabled) {
      const preDelay = ctx.createDelay(0.15);
      preDelay.delayTime.setValueAtTime(Math.max(0, Math.min(0.1, (sharedBusSettings.sharedReverbPreDelayMs || 12) / 1000)), now);

      const sharedConvolver = ctx.createConvolver();
      sharedConvolver.buffer = this.createRoomImpulse(ctx, sharedBusSettings.sharedRoomProfile || 'concrete_corridor');

      const reverbReturn = ctx.createGain();
      reverbReturn.gain.setValueAtTime(Math.max(0, Math.min(1.5, sharedBusSettings.sharedReverbReturnLevel ?? 0.35)), now);

      preDelay.connect(sharedConvolver);
      sharedConvolver.connect(reverbReturn);
      reverbReturn.connect(sharedDeviceInput);
      sharedReverbSendInput = preDelay;
    }

    // Build Functional Sub-Buses (Dialogue, Vocal FX, Foley, Ambience, Mechanical, Radio FX)
    const subBusNodes = new Map<string, GainNode>();
    const busKeys = [
      'dialogue_bus',
      'vocal_fx_bus',
      'foley_bus',
      'ambience_bus',
      'mechanical_bus',
      'radio_fx_bus',
    ] as const;

    busKeys.forEach((bKey) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(
        useSharedAcousticSpace ? (sharedBusSettings.busGains?.[bKey] ?? 1.0) : 1.0,
        now
      );
      g.connect(useSharedAcousticSpace ? sharedDeviceInput : masterPreBus);
      subBusNodes.set(bKey, g);
    });

    // Build Track Buses with Auto-Ducking, Track Automation, Shared Reverb Sends & Live Track Analysers
    const trackBuses = new Map<MultitrackTrackType, GainNode>();

    tracks
      .filter((t) => !t.isMaster)
      .forEach((track) => {
        const trackGain = ctx.createGain();
        const isDialogue =
          track.id === 'dialogue_primary' || track.id === 'dialogue_secondary';
        const baseGain =
          isDialogue && stemMode !== 'clean_dialogue'
            ? track.volume * Math.pow(10, (mixSettings.dialoguePriorityBoostDb || 0) / 20)
            : track.volume;

        trackGain.gain.setValueAtTime(baseGain, now);

        // Track-level automation points (e.g. swelling ambience across breaks)
        if (track.automationPoints && track.automationPoints.length > 0 && stemMode === 'master') {
          this.scheduleAutomationPoints(
            trackGain.gain,
            track.automationPoints,
            'volume',
            baseGain,
            offsetSeconds,
            now,
            totalSceneDuration
          );
        }

        // Smooth Dialogue-Priority Auto-Ducking Envelope
        if (
          mixSettings.autoDuckingEnabled &&
          track.autoDuckOnDialogue &&
          dialogueWindows.length > 0 &&
          stemMode === 'master'
        ) {
          const depthDb = track.duckDepthDb || mixSettings.ambienceDuckDepthDb || -6;
          const duckLinear = baseGain * Math.pow(10, depthDb / 20);
          dialogueWindows.forEach((win) => {
            const wStart = win.start - offsetSeconds;
            const wEnd = win.end - offsetSeconds;
            if (wEnd <= 0) return;
            const rampInStart = Math.max(0, wStart);
            const rampInFinish = Math.max(0, wStart + 0.16);
            const rampOutStart = Math.max(rampInFinish, wEnd - 0.12);
            const rampOutFinish = Math.max(rampOutStart + 0.22, wEnd + 0.28);

            trackGain.gain.setValueAtTime(baseGain, now + rampInStart);
            trackGain.gain.linearRampToValueAtTime(duckLinear, now + rampInFinish);
            trackGain.gain.setValueAtTime(duckLinear, now + rampOutStart);
            trackGain.gain.linearRampToValueAtTime(baseGain, now + rampOutFinish);
          });
        }

        const trackPanner = ctx.createStereoPanner();
        trackPanner.pan.setValueAtTime(Math.max(-1, Math.min(1, track.pan || 0)), now);
        trackGain.connect(trackPanner);

        let meterTail: AudioNode = trackPanner;
        if (attachLiveMeters && ctx instanceof AudioContext) {
          const trackMeter = ctx.createAnalyser();
          trackMeter.fftSize = 256;
          trackMeter.smoothingTimeConstant = 0.72;
          trackPanner.connect(trackMeter);
          meterTail = trackMeter;
          this.trackAnalysers.set(track.id, trackMeter);
        }

        const busTarget =
          (track.busId && subBusNodes.get(track.busId)) ||
          subBusNodes.get('dialogue_bus') ||
          masterPreBus;
        meterTail.connect(busTarget);

        // Route into Shared Room Reverb Send
        const sendLevel = Math.max(0, Math.min(1, track.reverbSend ?? 0.2));
        if (sharedReverbSendInput && sendLevel > 0.01) {
          const sendGain = ctx.createGain();
          sendGain.gain.setValueAtTime(sendLevel, now);
          meterTail.connect(sendGain);
          sendGain.connect(sharedReverbSendInput);
        }

        trackBuses.set(track.id, trackGain);
      });

    // Schedule each clip
    for (const { clip, buffer } of includedClips) {
      const bus = trackBuses.get(clip.trackId);
      if (!bus) continue;

      const trimIn = Math.max(0, clip.trimStartSec || 0);
      const trimEnd = clip.trimEndSec > trimIn ? Math.min(buffer.duration, clip.trimEndSec) : buffer.duration;
      const avail = Math.max(0.05, trimEnd - trimIn);
      const playDur = clip.loop
        ? Math.max(0.5, clip.durationSec || avail)
        : Math.min(clip.durationSec || avail, avail);

      const relStart = clip.startTimeSec - offsetSeconds;
      const relEnd = relStart + playDur;
      if (relEnd <= 0) continue;

      const srcOffsetInsideClip = relStart < 0 ? -relStart : 0;
      const scheduleAt = now + Math.max(0, relStart);
      const actualDur = Math.max(0.02, playDur - srcOffsetInsideClip);

      // Clip gain with non-destructive gainTrimDb + adaptive fade curve
      const clipGain = ctx.createGain();
      const trimDbFactor = Math.pow(10, Math.max(-18, Math.min(18, clip.gainTrimDb || 0)) / 20);
      const baseVol = Math.max(0, Math.min(2.0, (clip.volume ?? 1) * trimDbFactor));
      const fadeIn = Math.min(actualDur * 0.45, Math.max(0, clip.fadeInSec || 0));
      const fadeOut = Math.min(actualDur * 0.45, Math.max(0, clip.fadeOutSec || 0));
      const fadeCurve: FadeCurveType = clip.fadeCurve || 'equal_power';

      this.applyClipFadeEnvelope(
        clipGain.gain,
        baseVol,
        fadeIn,
        fadeOut,
        fadeCurve,
        scheduleAt,
        actualDur,
        srcOffsetInsideClip
      );

      // Clip-level volume automation overlay
      if (clip.automationPoints && clip.automationPoints.length > 0) {
        const clipRelPts = clip.automationPoints.map((pt) => ({
          ...pt,
          timeSec: clip.startTimeSec + pt.timeSec,
        }));
        this.scheduleAutomationPoints(
          clipGain.gain,
          clipRelPts,
          'volume',
          baseVol,
          offsetSeconds,
          now,
          totalSceneDuration
        );
      }

      const clipPanner = ctx.createStereoPanner();
      clipPanner.pan.setValueAtTime(Math.max(-1, Math.min(1, clip.pan || 0)), scheduleAt);
      if (clip.automationPoints && clip.automationPoints.some((p) => typeof p.pan === 'number')) {
        const clipPanPts = clip.automationPoints.map((pt) => ({
          ...pt,
          timeSec: clip.startTimeSec + pt.timeSec,
        }));
        this.scheduleAutomationPoints(
          clipPanner.pan,
          clipPanPts,
          'pan',
          clip.pan || 0,
          offsetSeconds,
          now,
          totalSceneDuration
        );
      }

      clipGain.connect(clipPanner);
      clipPanner.connect(bus);

      let clipInputNode: AudioNode = clipGain;

      if (stemMode !== 'clean_dialogue') {
        if (qualityMode === 'raw_assembly') {
          // Legacy per-clip isolated DSP chain (A/B reference for Raw Assembly mode)
          const perspSettings = getPerspectiveSettings(clip.perspective || 'room_environment', clip.distanceMeters);
          const perspChain = this.buildDspChain(ctx, { ...perspSettings, volume: 1.0 }, clipGain, actualDur + 1);
          clipInputNode = perspChain.voiceInput;
          if (perspChain.nodes?.lfo1) activeSources.push(perspChain.nodes.lfo1);
          if (perspChain.nodes?.lfo2) activeSources.push(perspChain.nodes.lfo2);
          if (perspChain.nodes?.noiseSrc) activeSources.push(perspChain.nodes.noiseSrc);
        } else {
          // V6.0 Shared Acoustic Production:
          // Apply lightweight spectral perspective + distance absorption ONLY when needed,
          // NEVER spawning isolated per-clip convolver tails or discontinuous noise floors!
          const clipPersp = clip.perspective || 'room_environment';
          const needsTransmittedColor =
            clipPersp !== sharedBusSettings.devicePerspectiveId &&
            (clipPersp === 'handheld_radio' ||
              clipPersp === 'telephone' ||
              clipPersp === 'facility_intercom' ||
              clipPersp === 'cctv_mic' ||
              clipPersp === 'portable_cassette');

          if (needsTransmittedColor || (clip.distanceMeters && clip.distanceMeters > 0.6)) {
            const perspSettings = getPerspectiveSettings(clipPersp, clip.distanceMeters);
            clipInputNode = this.buildLightweightPerspectiveColoration(
              ctx,
              perspSettings,
              clip.distanceMeters || 0.4,
              clipGain
            );
          }
        }
      }

      this.scheduleSeamlessClipPlayback(
        ctx,
        clipInputNode,
        buffer,
        trimIn,
        trimEnd,
        playDur,
        srcOffsetInsideClip,
        scheduleAt,
        Boolean(clip.loop),
        activeSources
      );
    }

    return {
      totalDuration: totalSceneDuration,
      stopAllSources: () => {
        activeSources.forEach((s) => {
          try {
            s.stop();
            s.disconnect();
          } catch {}
        });
      },
    };
  }

  public async playMultitrackMix(
    tracks: TimelineTrack[],
    clips: MultitrackRenderClip[],
    mixSettings: MasterMixSettings,
    offsetSeconds = 0,
    onEnded?: () => void,
    sharedBusSettings: SharedBusSettings = DEFAULT_SHARED_BUS_SETTINGS,
    qualityMode: ProductionQualityMode = 'professional_production',
    regionLoop: { startSec: number; endSec: number } | null = null
  ): Promise<number> {
    this.stop();
    const ctx = this.init();
    const playbackId = ++this.activePlaybackId;
    this.onEndedCallback = onEnded || null;
    this.multitrackRegionLoop = regionLoop;

    const effectiveOffset =
      regionLoop && regionLoop.endSec > regionLoop.startSec + 0.1
        ? Math.max(regionLoop.startSec, Math.min(offsetSeconds, regionLoop.endSec - 0.05))
        : offsetSeconds;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.82;
    this.analyser.connect(ctx.destination);

    const scheduled = this.scheduleMultitrackGraph(
      ctx,
      this.analyser,
      tracks,
      clips,
      mixSettings,
      'master',
      effectiveOffset,
      sharedBusSettings,
      qualityMode,
      true
    );

    this.multitrackStopFn = scheduled.stopAllSources;
    this.multitrackDuration = scheduled.totalDuration;
    this.multitrackOffset = effectiveOffset;
    this.multitrackStartTime = ctx.currentTime - effectiveOffset;
    this.multitrackPlaying = true;
    this.isPlaying = true;

    if (regionLoop && regionLoop.endSec > regionLoop.startSec + 0.1) {
      const loopSpanMs = Math.max(80, (regionLoop.endSec - effectiveOffset) * 1000);
      this.multitrackLoopTimer = window.setTimeout(() => {
        if (this.activePlaybackId !== playbackId || !this.multitrackPlaying) return;
        this.playMultitrackMix(
          tracks,
          clips,
          mixSettings,
          regionLoop.startSec,
          onEnded,
          sharedBusSettings,
          qualityMode,
          regionLoop
        );
      }, loopSpanMs);
      this.scheduledTimers.push(this.multitrackLoopTimer);
    } else {
      const remainingMs = Math.max(100, (scheduled.totalDuration - effectiveOffset) * 1000);
      const endTimer = window.setTimeout(() => {
        if (this.activePlaybackId !== playbackId) return;
        this.stopMultitrackOnly();
        if (this.onEndedCallback) this.onEndedCallback();
      }, remainingMs);
      this.scheduledTimers.push(endTimer);
    }

    return scheduled.totalDuration;
  }

  private stopMultitrackOnly() {
    if (this.multitrackLoopTimer !== null) {
      window.clearTimeout(this.multitrackLoopTimer);
      this.multitrackLoopTimer = null;
    }
    if (this.multitrackStopFn) {
      this.multitrackStopFn();
      this.multitrackStopFn = null;
    }
    this.multitrackPlaying = false;
    this.trackAnalysers.clear();
    this.liveMasterComp = null;
  }

  public stopAllPlayback() {
    this.stop();
    this.stopMultitrackOnly();
  }

  public getMultitrackPlaybackState(): { isPlaying: boolean; currentTime: number; duration: number } {
    if (!this.multitrackPlaying || !this.ctx) {
      return { isPlaying: false, currentTime: this.multitrackOffset, duration: this.multitrackDuration };
    }
    const elapsed = Math.max(0, this.ctx.currentTime - this.multitrackStartTime);
    return {
      isPlaying: true,
      currentTime: Math.min(elapsed, this.multitrackDuration),
      duration: this.multitrackDuration,
    };
  }

  /**
   * Reads real live Web Audio AnalyserNode time-domain levels across every active track and Master Bus.
   */
  public getLiveTrackMeters(): Partial<Record<MultitrackTrackType, TrackMeterReading>> {
    const out: Partial<Record<MultitrackTrackType, TrackMeterReading>> = {};
    if (!this.multitrackPlaying) return out;
    const nowMs = performance.now();

    this.trackAnalysers.forEach((analyserNode, trackId) => {
      const buf = new Float32Array(analyserNode.fftSize);
      analyserNode.getFloatTimeDomainData(buf);
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        sumSq += buf[i] * buf[i];
        if (a > peak) peak = a;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, buf.length));
      const rmsDb = rms > 0.00003 ? 20 * Math.log10(rms) : -90;
      const peakDb = peak > 0.00003 ? 20 * Math.log10(peak) : -90;

      const prevHold = this.trackPeakHold.get(trackId);
      let peakHoldDb = peakDb;
      if (prevHold && prevHold.peakDb > peakDb && nowMs - prevHold.heldAt < 1300) {
        peakHoldDb = prevHold.peakDb;
      } else {
        this.trackPeakHold.set(trackId, { peakDb, heldAt: nowMs });
      }

      out[trackId] = {
        trackId,
        rmsDb: Math.max(-60, Math.min(0, rmsDb)),
        peakDb: Math.max(-60, Math.min(0, peakDb)),
        peakHoldDb: Math.max(-60, Math.min(0, peakHoldDb)),
        gainReductionDb:
          trackId === 'master_bus' && this.liveMasterComp ? this.liveMasterComp.reduction || 0 : 0,
      };
    });

    return out;
  }

  /**
   * High-Fidelity 48kHz / 44.1kHz Multitrack Master & Stem Renderer (16-bit or 24-bit WAV).
   * Internally processes in 32-bit float and resamples heterogeneous provider sources cleanly.
   */
  public async renderMultitrackMix(
    tracks: TimelineTrack[],
    clips: MultitrackRenderClip[],
    mixSettings: MasterMixSettings,
    stemMode: MultitrackStemMode = 'master',
    sharedBusSettings: SharedBusSettings = DEFAULT_SHARED_BUS_SETTINGS,
    qualityMode: ProductionQualityMode = 'professional_production'
  ): Promise<{ buffer: AudioBuffer; wavBlob: Blob }> {
    const targetRate = mixSettings.sampleRate || 48000;
    let maxEndSec = 1.0;
    clips.forEach(({ clip, buffer }) => {
      if (clip.elementType === 'silence' || clip.status === 'silence') return;
      const trimIn = Math.max(0, clip.trimStartSec || 0);
      const avail = Math.max(0.05, buffer.duration - trimIn);
      const dur = clip.loop ? Math.max(0.5, clip.durationSec || avail) : Math.min(clip.durationSec || avail, avail);
      maxEndSec = Math.max(maxEndSec, clip.startTimeSec + dur + 1.35);
    });

    const totalSamples = Math.max(1, Math.ceil(maxEndSec * targetRate));
    const offline = new OfflineAudioContext(2, totalSamples, targetRate);

    this.scheduleMultitrackGraph(
      offline,
      offline.destination,
      tracks,
      clips,
      mixSettings,
      stemMode,
      0,
      sharedBusSettings,
      qualityMode,
      false
    );

    const rendered = await offline.startRendering();
    return {
      buffer: rendered,
      wavBlob: this.audioBufferToWavBlob(rendered, mixSettings.bitDepth || 24),
    };
  }

  public audioBufferToWavBlob(buffer: AudioBuffer, bitDepth: SessionBitDepth = 16): Blob {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const bytesPerSample = bitDepth === 24 ? 3 : 2;
    const blockAlign = numChannels * bytesPerSample;

    const left = buffer.getChannelData(0);
    const right = numChannels > 1 ? buffer.getChannelData(1) : left;
    const numSamples = left.length;
    const dataSize = numSamples * numChannels * bytesPerSample;
    const arrayBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(arrayBuffer);

    this.writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    this.writeString(view, 8, 'WAVE');
    this.writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitDepth, true);
    this.writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    if (bitDepth === 24) {
      for (let i = 0; i < numSamples; i++) {
        for (let ch = 0; ch < numChannels; ch++) {
          const sample = ch === 0 ? left[i] : right[i];
          const clamped = Math.max(-1, Math.min(1, sample));
          const int24 = clamped < 0 ? Math.round(clamped * 0x800000) : Math.round(clamped * 0x7fffff);
          view.setUint8(offset, int24 & 0xff);
          view.setUint8(offset + 1, (int24 >> 8) & 0xff);
          view.setUint8(offset + 2, (int24 >> 16) & 0xff);
          offset += 3;
        }
      }
    } else {
      for (let i = 0; i < numSamples; i++) {
        let s = Math.max(-1, Math.min(1, left[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
        if (numChannels > 1) {
          s = Math.max(-1, Math.min(1, right[i]));
          view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
          offset += 2;
        }
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  private writeString(view: DataView, offset: number, str: string) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  /**
   * Honest Limited Browser Speech Preview (Explicitly NOT studio neural audio and NOT routed through Web Audio DSP).
   */
  public synthesizeBrowserPreview(
    text: string,
    onStart: () => void,
    onEnd: () => void
  ): Promise<void> {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) {
        onEnd();
        resolve();
        return;
      }
      window.speechSynthesis.cancel();
      const cleanText = text
        .replace(/<[^>]*>/g, '')
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\|[^|]*\|/g, '')
        .trim();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      const voices = window.speechSynthesis.getVoices();
      const preferred = voices.find((v) => v.lang.startsWith('en')) || voices[0];
      if (preferred) utterance.voice = preferred;
      utterance.rate = 0.95;
      utterance.onstart = onStart;
      utterance.onend = () => {
        onEnd();
        resolve();
      };
      utterance.onerror = () => {
        onEnd();
        resolve();
      };
      window.speechSynthesis.speak(utterance);
    });
  }
}

export const audioEngine = new AudioEngine();
export { DEFAULT_ACOUSTIC_SETTINGS };
