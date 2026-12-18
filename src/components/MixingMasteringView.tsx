import React, { useEffect, useState } from 'react';
import {
  Download,
  FileJson,
  Layers,
  Loader2,
  Play,
  Radio,
  Sliders,
  Sparkles,
  Square,
  Waves,
} from 'lucide-react';
import {
  AcousticPerspectiveId,
  AudioBusId,
  MasterMixSettings,
  MultitrackTrackType,
  ProductionQualityMode,
  RoomImpulseProfile,
  SessionBitDepth,
  SessionSampleRate,
  SharedBusSettings,
  TimelineClip,
  TimelineTrack,
  TrackMeterReading,
} from '../types/voice';
import {
  ACOUSTIC_PERSPECTIVES,
  BUS_LABELS,
} from '../data/perspectives';
import { MultitrackStemMode, audioEngine } from '../utils/audioEngine';

interface MixingMasteringViewProps {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mixSettings: MasterMixSettings;
  sharedBusSettings: SharedBusSettings;
  qualityMode: ProductionQualityMode;
  isPlaying: boolean;
  onUpdateTrack: (trackId: MultitrackTrackType, patch: Partial<TimelineTrack>) => void;
  onUpdateMixSettings: (patch: Partial<MasterMixSettings>) => void;
  onUpdateSharedBusSettings: (patch: Partial<SharedBusSettings>) => void;
  onChangeQualityMode: (mode: ProductionQualityMode) => void;
  onPlayMix: () => Promise<void>;
  onStopMix: () => void;
  onExportStem: (stemMode: MultitrackStemMode) => Promise<void>;
  onExportProjectJson: () => Promise<void>;
}

const STEMS: Array<{
  mode: MultitrackStemMode;
  title: string;
  desc: string;
}> = [
  {
    mode: 'master',
    title: 'Complete Mixed Master (WAV)',
    desc: 'All active tracks summed through shared room reverb, continuous device perspective, auto-ducking, master EQ, compression, and limiter.',
  },
  {
    mode: 'clean_dialogue',
    title: 'Clean Dialogue Stem (Unprocessed)',
    desc: 'Dry neural character dialogue & vocal expressions with zero radio/intercom filtering or environmental effects.',
  },
  {
    mode: 'processed_dialogue',
    title: 'Processed Dialogue Stem',
    desc: 'Character voices rendered through shared room acoustics and assigned transmission perspectives.',
  },
  {
    mode: 'foley_mechanical',
    title: 'Foley, Mechanical & Device FX Stem',
    desc: 'Isolated footsteps, clothing movement, doors, mechanical relays, and hardware handling.',
  },
  {
    mode: 'ambience_textures',
    title: 'Ambience & Atmospheric Textures Stem',
    desc: 'Isolated room tone, ventilation HVAC beds, anomalous spatial drones, and optional music.',
  },
];

const ROOM_IMPULSE_OPTIONS: Array<{ id: RoomImpulseProfile; label: string }> = [
  { id: 'anechoic', label: 'Anechoic / Dead Booth' },
  { id: 'booth', label: 'Dry Recording Booth' },
  { id: 'small_room', label: 'Small Containment Room' },
  { id: 'lab', label: 'Research Laboratory' },
  { id: 'office', label: 'Empty Administrative Office' },
  { id: 'chamber', label: 'Observation Chamber' },
  { id: 'concrete_corridor', label: 'Concrete Corridor' },
  { id: 'underground_vault', label: 'Underground Sector Vault' },
  { id: 'industrial_hall', label: 'Industrial Sub-Level Hall' },
];

function linearToDbLabel(val: number): string {
  if (val <= 0.005) return '-∞ dB';
  const db = 20 * Math.log10(val);
  return `${db >= 0 ? '+' : ''}${db.toFixed(0)} dB`;
}

function dbToPercent(db: number): number {
  // Map -60 dB .. 0 dB -> 0 .. 100%
  return Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
}

export const MixingMasteringView: React.FC<MixingMasteringViewProps> = ({
  tracks,
  clips,
  mixSettings,
  sharedBusSettings,
  qualityMode,
  isPlaying,
  onUpdateTrack,
  onUpdateMixSettings,
  onUpdateSharedBusSettings,
  onChangeQualityMode,
  onPlayMix,
  onStopMix,
  onExportStem,
  onExportProjectJson,
}) => {
  const [exportingStem, setExportingStem] = useState<MultitrackStemMode | null>(null);
  const [meters, setMeters] = useState<Partial<Record<MultitrackTrackType, TrackMeterReading>>>({});
  const readyClipsCount = clips.filter((c) => c.status === 'ready').length;

  // Real-time Web Audio AnalyserNode level metering loop
  useEffect(() => {
    if (!isPlaying) {
      setMeters({});
      return;
    }
    let rafId = 0;
    const tick = () => {
      setMeters(audioEngine.getLiveTrackMeters());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const triggerExport = async (mode: MultitrackStemMode) => {
    setExportingStem(mode);
    try {
      await onExportStem(mode);
    } finally {
      setExportingStem(null);
    }
  };

  const masterMeter = meters.master_bus;

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4 bg-[#0b0c0e]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#c89b3c]" />
            <h2 className="font-display text-base font-semibold text-white">
              MIXER · Shared Acoustic Buses, Real-Time Metering &amp; Master Export
            </h2>
          </div>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Channel gain / reference · 32-bit float summing · {mixSettings.sampleRate / 1000} kHz / {mixSettings.bitDepth}-bit lossless WAV export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#14171e] border border-[#242a36] rounded-xs p-0.5 text-[11px] font-mono">
            {(
              [
                { id: 'raw_assembly', label: 'Raw Assembly' },
                { id: 'professional_production', label: 'Professional Production' },
                { id: 'manual_studio', label: 'Manual Studio' },
              ] as Array<{ id: ProductionQualityMode; label: string }>
            ).map((qm) => (
              <button
                key={qm.id}
                onClick={() => onChangeQualityMode(qm.id)}
                className={`px-2.5 py-1 rounded-xs cursor-pointer ${
                  qualityMode === qm.id
                    ? 'bg-[#c89b3c] text-[#0b0c0e] font-semibold'
                    : 'text-[#8e97a6] hover:text-white'
                }`}
              >
                {qm.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => (isPlaying ? onStopMix() : onPlayMix())}
            disabled={readyClipsCount === 0}
            className="h-8 px-3.5 rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] disabled:opacity-40 text-[#0b0c0e] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Stop Master Bus' : 'Audition Full Mix'}</span>
          </button>
        </div>
      </div>

      {/* 10-Channel Vertical Console Strips with Real Live Meters */}
      <section className="space-y-2">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
          <span>10-Track Console Strips &amp; Real-Time AnalyserNode Meters ({readyClipsCount} Ready Clips)</span>
          {masterMeter && (
            <span className="text-[#c89b3c]">
              Master Peak: {masterMeter.peakDb.toFixed(1)} dBFS · Comp GR: {masterMeter.gainReductionDb.toFixed(1)} dB
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 xl:grid-cols-10 gap-2">
          {tracks.map((track) => {
            const count = clips.filter((c) => c.trackId === track.id && c.status === 'ready').length;
            const m = meters[track.id];
            const rmsPct = m ? dbToPercent(m.rmsDb) : 0;
            const peakHoldPct = m ? dbToPercent(m.peakHoldDb) : 0;
            const faderPct = Math.max(0, Math.min(100, (track.volume / 1.4) * 100));

            return (
              <div
                key={track.id}
                className={`p-2.5 rounded-sm border flex flex-col justify-between gap-2.5 ${
                  track.isMaster
                    ? 'bg-[#171510] border-[#4f3d1d]'
                    : 'bg-[#111419] border-[#22262e]'
                }`}
              >
                <div className="text-center">
                  <div className="text-[11px] font-medium text-white truncate" title={track.name}>
                    {track.name.replace(/^\d+\s*·\s*/, '')}
                  </div>
                  <div className="text-[9px] font-mono text-[#7c8595]">
                    {track.isMaster ? 'MASTER BUS' : `${count} clip${count === 1 ? '' : 's'}`}
                  </div>
                </div>

                {/* Vertical Real Meter + Fader Strip */}
                <div className="flex items-center justify-center gap-3 h-36 py-1 px-1 bg-[#0b0d11] border border-[#1c212b] rounded-xs">
                  {/* Live RMS / Peak Bar Meter */}
                  <div className="relative w-2.5 h-full bg-[#151922] rounded-xs overflow-hidden border border-[#242a37]">
                    <div
                      className="absolute bottom-0 left-0 right-0 transition-[height] duration-75"
                      style={{
                        height: `${rmsPct}%`,
                        background:
                          rmsPct > 88
                            ? 'linear-gradient(to top, #5f9e7a, #c89b3c 75%, #d65a5a)'
                            : 'linear-gradient(to top, #5f9e7a, #8ec49f)',
                      }}
                    />
                    {peakHoldPct > 2 && (
                      <div
                        className="absolute left-0 right-0 h-0.5 bg-[#f2cf78]"
                        style={{ bottom: `${Math.min(99, peakHoldPct)}%` }}
                      />
                    )}
                  </div>

                  {/* Interactive Vertical Gain Fader */}
                  <div className="relative w-7 h-full flex items-center justify-center">
                    <div className="w-1 h-full bg-[#242a37] rounded-full relative">
                      {/* Tick marks */}
                      <div className="absolute top-[12%] -right-2.5 w-2 h-px bg-[#3a4254]" />
                      <div className="absolute top-[35%] -right-2.5 w-2 h-px bg-[#3a4254]" />
                      <div className="absolute top-[60%] -right-2.5 w-2 h-px bg-[#3a4254]" />
                      <div className="absolute top-[85%] -right-2.5 w-2 h-px bg-[#3a4254]" />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.4}
                      step={0.02}
                      value={track.volume}
                      onChange={(e) => onUpdateTrack(track.id, { volume: Number(e.target.value) })}
                      aria-label={`${track.name} gain`}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-ns-resize"
                      style={{ writingMode: 'vertical-lr', direction: 'rtl' } as any}
                    />
                    <div
                      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 w-6 h-3 rounded-xs border shadow ${
                        track.isMaster
                          ? 'bg-[#c89b3c] border-[#f0cb78]'
                          : 'bg-[#8d96a5] border-[#c2cad6]'
                      }`}
                      style={{ bottom: `calc(${faderPct}% - 6px)` }}
                    >
                      <div className="w-3 h-px bg-[#0b0c0e] mx-auto mt-[5px]" />
                    </div>
                  </div>
                </div>

                {/* Numeric dB Readout */}
                <div className="text-center font-mono text-[10px] text-[#e0e4ec] tabular-nums">
                  {linearToDbLabel(track.volume)}
                </div>

                {!track.isMaster && (
                  <div className="space-y-1.5 pt-1 border-t border-[#1c2028]">
                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-[#8d96a5]">
                        <span>Pan</span>
                        <span>
                          {track.pan === 0 ? 'C' : track.pan < 0 ? `L${Math.abs(Math.round(track.pan * 100))}` : `R${Math.round(track.pan * 100)}`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={track.pan}
                        onChange={(e) => onUpdateTrack(track.id, { pan: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-[#8d96a5]">
                        <span>Room Send</span>
                        <span>{Math.round((track.reverbSend ?? 0.2) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={track.reverbSend ?? 0.2}
                        onChange={(e) => onUpdateTrack(track.id, { reverbSend: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>

                    <div className="flex gap-1">
                      <button
                        onClick={() => onUpdateTrack(track.id, { mute: !track.mute })}
                        className={`flex-1 h-6 text-[10px] font-mono rounded-xs border cursor-pointer ${
                          track.mute
                            ? 'bg-[#5a2828] border-[#8b3e3e] text-white'
                            : 'bg-[#161a22] border-[#29303d] text-[#9aa3b2]'
                        }`}
                      >
                        M
                      </button>
                      <button
                        onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                        className={`flex-1 h-6 text-[10px] font-mono rounded-xs border cursor-pointer ${
                          track.solo
                            ? 'bg-[#c89b3c] border-[#e0b24c] text-[#0b0c0e] font-bold'
                            : 'bg-[#161a22] border-[#29303d] text-[#9aa3b2]'
                        }`}
                      >
                        S
                      </button>
                    </div>

                    {track.id !== 'dialogue_primary' && track.id !== 'dialogue_secondary' && (
                      <label className="flex items-center justify-between text-[9px] text-[#8d96a5] cursor-pointer">
                        <span>Auto-Duck</span>
                        <input
                          type="checkbox"
                          checked={track.autoDuckOnDialogue}
                          onChange={(e) =>
                            onUpdateTrack(track.id, { autoDuckOnDialogue: e.target.checked })
                          }
                          className="accent-[#c89b3c]"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Shared Environmental Space & Shared Recording Device Perspective Buses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1d2129] pb-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Waves className="w-3.5 h-3.5 text-[#7bc49d]" />
              <span>Shared Environmental Room Reverb Bus (Continuous Tail)</span>
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-[#b4bcc9] cursor-pointer">
              <input
                type="checkbox"
                checked={sharedBusSettings.sharedReverbEnabled}
                onChange={(e) =>
                  onUpdateSharedBusSettings({ sharedReverbEnabled: e.target.checked })
                }
                className="accent-[#c89b3c]"
              />
              <span>Enabled</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">Shared Room Impulse</label>
              <select
                value={sharedBusSettings.sharedRoomProfile}
                onChange={(e) =>
                  onUpdateSharedBusSettings({
                    sharedRoomProfile: e.target.value as RoomImpulseProfile,
                  })
                }
                className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              >
                {ROOM_IMPULSE_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#9aa3b2]">Pre-Delay</span>
                <span className="font-mono text-white">{sharedBusSettings.sharedReverbPreDelayMs} ms</span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                step={2}
                value={sharedBusSettings.sharedReverbPreDelayMs}
                onChange={(e) =>
                  onUpdateSharedBusSettings({ sharedReverbPreDelayMs: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Shared Reverb Return Level</span>
              <span className="font-mono text-white">
                {Math.round(sharedBusSettings.sharedReverbReturnLevel * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sharedBusSettings.sharedReverbReturnLevel}
              onChange={(e) =>
                onUpdateSharedBusSettings({ sharedReverbReturnLevel: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div className="pt-2 border-t border-[#1d2129] space-y-2">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-[#8d96a5]">
              <Layers className="w-3 h-3" />
              <span>Sub-Bus Summing Matrix</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(['dialogue_bus', 'vocal_fx_bus', 'foley_bus', 'ambience_bus', 'mechanical_bus', 'radio_fx_bus'] as AudioBusId[]).map((busKey) => (
                <div key={busKey} className="p-2 bg-[#0b0d12] border border-[#1f242f] rounded-xs">
                  <div className="flex justify-between text-[10px] text-[#aeb7c7] mb-1">
                    <span className="truncate">{BUS_LABELS[busKey]}</span>
                    <span className="font-mono">{Math.round((sharedBusSettings.busGains[busKey] ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.4}
                    step={0.05}
                    value={sharedBusSettings.busGains[busKey] ?? 1}
                    onChange={(e) =>
                      onUpdateSharedBusSettings({
                        busGains: {
                          ...sharedBusSettings.busGains,
                          [busKey]: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1d2129] pb-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Radio className="w-3.5 h-3.5 text-[#c89b3c]" />
              <span>Shared Recording Device Perspective &amp; Continuous Room Tone</span>
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-[#b4bcc9] cursor-pointer">
              <input
                type="checkbox"
                checked={sharedBusSettings.devicePerspectiveEnabled}
                onChange={(e) =>
                  onUpdateSharedBusSettings({ devicePerspectiveEnabled: e.target.checked })
                }
                className="accent-[#c89b3c]"
              />
              <span>Enabled</span>
            </label>
          </div>

          <div>
            <label className="block text-[11px] text-[#9aa3b2] mb-1">
              Persistent Capture Device (Applies Uniformly Across Whole Scene)
            </label>
            <select
              value={sharedBusSettings.devicePerspectiveId}
              onChange={(e) =>
                onUpdateSharedBusSettings({
                  devicePerspectiveId: e.target.value as AcousticPerspectiveId,
                })
              }
              className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
            >
              {ACOUSTIC_PERSPECTIVES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Continuous Room Tone</span>
                <span className="font-mono text-white">
                  {Math.round(sharedBusSettings.continuousRoomToneLevel * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.4}
                step={0.01}
                value={sharedBusSettings.continuousRoomToneLevel}
                onChange={(e) =>
                  onUpdateSharedBusSettings({ continuousRoomToneLevel: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Device Mic/Tape Floor</span>
                <span className="font-mono text-white">
                  {Math.round(sharedBusSettings.deviceNoiseFloorLevel * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.5}
                step={0.01}
                value={sharedBusSettings.deviceNoiseFloorLevel}
                onChange={(e) =>
                  onUpdateSharedBusSettings({ deviceNoiseFloorLevel: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Device Preamp Saturation</span>
                <span className="font-mono text-white">
                  {Math.round(sharedBusSettings.deviceSaturation * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.02}
                value={sharedBusSettings.deviceSaturation}
                onChange={(e) =>
                  onUpdateSharedBusSettings({ deviceSaturation: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Tape Wow &amp; Flutter</span>
                <span className="font-mono text-white">
                  {Math.round(sharedBusSettings.deviceWowFlutter * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.6}
                step={0.02}
                value={sharedBusSettings.deviceWowFlutter}
                onChange={(e) =>
                  onUpdateSharedBusSettings({ deviceWowFlutter: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          </div>

          <p className="text-[11px] text-[#7c8595] leading-relaxed">
            Unlike raw clip-by-clip processing, this shared stage keeps room reflections, air tone, and microphone noise continuously alive across dialogue pauses—dropping out only on explicit intentional dropouts.
          </p>
        </div>
      </div>

      {/* Mastering & Individual Stem Export */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-white border-b border-[#1d2129] pb-2">
            <Sparkles className="w-3.5 h-3.5 text-[#c89b3c]" />
            <span>Master Export Format &amp; Dialogue Ducking</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">Session Sample Rate</label>
              <select
                value={mixSettings.sampleRate}
                onChange={(e) =>
                  onUpdateMixSettings({ sampleRate: Number(e.target.value) as SessionSampleRate })
                }
                className="w-full h-8 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              >
                <option value={48000}>48,000 Hz (Film / Broadcast)</option>
                <option value={44100}>44,100 Hz (Standard PCM)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">WAV Bit Depth</label>
              <select
                value={mixSettings.bitDepth}
                onChange={(e) =>
                  onUpdateMixSettings({ bitDepth: Number(e.target.value) as SessionBitDepth })
                }
                className="w-full h-8 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              >
                <option value={24}>24-Bit Lossless PCM</option>
                <option value={16}>16-Bit Standard WAV</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between text-xs text-[#d0d5df] cursor-pointer pt-1">
            <span>Automatic Dialogue-Priority Ambience Ducking</span>
            <input
              type="checkbox"
              checked={mixSettings.autoDuckingEnabled}
              onChange={(e) => onUpdateMixSettings({ autoDuckingEnabled: e.target.checked })}
              className="accent-[#c89b3c]"
            />
          </label>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Dialogue Priority Boost</span>
              <span className="font-mono text-white tabular-nums">
                +{mixSettings.dialoguePriorityBoostDb.toFixed(1)} dB
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={6}
              step={0.5}
              value={mixSettings.dialoguePriorityBoostDb}
              onChange={(e) =>
                onUpdateMixSettings({ dialoguePriorityBoostDb: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Ambience Ducking Depth</span>
              <span className="font-mono text-white tabular-nums">
                {mixSettings.ambienceDuckDepthDb} dB
              </span>
            </div>
            <input
              type="range"
              min={-18}
              max={0}
              step={1}
              value={mixSettings.ambienceDuckDepthDb}
              onChange={(e) =>
                onUpdateMixSettings({ ambienceDuckDepthDb: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#1e222b]">
            <div>
              <div className="flex justify-between text-[10px] mb-1 text-[#9aa3b2]">
                <span>Master Bass</span>
                <span className="font-mono">{mixSettings.masterBassDb}dB</span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={0.5}
                value={mixSettings.masterBassDb}
                onChange={(e) => onUpdateMixSettings({ masterBassDb: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1 text-[#9aa3b2]">
                <span>Presence</span>
                <span className="font-mono">{mixSettings.masterPresenceDb}dB</span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={0.5}
                value={mixSettings.masterPresenceDb}
                onChange={(e) => onUpdateMixSettings({ masterPresenceDb: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1 text-[#9aa3b2]">
                <span>Air Shelf</span>
                <span className="font-mono">{mixSettings.masterAirDb}dB</span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={0.5}
                value={mixSettings.masterAirDb}
                onChange={(e) => onUpdateMixSettings({ masterAirDb: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Master Brickwall Limiter Ceiling</span>
              <span className="font-mono text-white tabular-nums">
                {mixSettings.limiterCeilingDb.toFixed(1)} dBFS
              </span>
            </div>
            <input
              type="range"
              min={-3}
              max={-0.1}
              step={0.1}
              value={mixSettings.limiterCeilingDb}
              onChange={(e) => onUpdateMixSettings({ limiterCeilingDb: Number(e.target.value) })}
              className="w-full"
            />
          </div>
        </div>

        {/* Stem Exports */}
        <div className="xl:col-span-7 bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1d2129] pb-2">
            <span className="text-xs font-medium text-white">
              Individual Production Stem Exports ({mixSettings.sampleRate / 1000}kHz / {mixSettings.bitDepth}-bit WAV)
            </span>
            <button
              onClick={onExportProjectJson}
              className="h-7 px-2.5 text-[11px] rounded-xs border border-[#2e3544] bg-[#161a22] hover:bg-[#1f2531] text-white flex items-center gap-1.5 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-[#8eb6e6]" />
              <span>Export Project Config JSON</span>
            </button>
          </div>

          <div className="space-y-2">
            {STEMS.map((stem) => (
              <div
                key={stem.mode}
                className="p-3 bg-[#0c0e12] border border-[#212630] rounded-xs flex flex-wrap items-center justify-between gap-3"
              >
                <div className="max-w-lg">
                  <div className="text-xs font-medium text-white">{stem.title}</div>
                  <p className="text-[11px] text-[#848d9c] mt-0.5">{stem.desc}</p>
                </div>
                <button
                  onClick={() => triggerExport(stem.mode)}
                  disabled={readyClipsCount === 0 || exportingStem !== null}
                  className="h-8 px-3 rounded-xs bg-[#212938] hover:bg-[#2b364a] disabled:opacity-40 border border-[#3a4861] text-white text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {exportingStem === stem.mode ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Rendering...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 text-[#c89b3c]" />
                      <span>Export WAV</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
