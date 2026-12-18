import React from 'react';
import { RefreshCw, RotateCcw, Sliders } from 'lucide-react';
import {
  AcousticPresetId,
  AcousticSettings,
  BackgroundNoiseType,
  MicColorationType,
  RoomImpulseProfile,
} from '../types/voice';
import { ACOUSTIC_PRESETS, DEFAULT_ACOUSTIC_SETTINGS } from '../data/acoustics';
import { ACOUSTIC_PERSPECTIVES } from '../data/perspectives';

interface AcousticRackProps {
  settings: AcousticSettings;
  onSelectPreset: (presetId: AcousticPresetId) => void;
  onUpdate: (patch: Partial<AcousticSettings>) => void;
  onRemasterActive: () => void;
  hasActiveAudio: boolean;
}

const IMPULSE_OPTIONS: Array<{ id: RoomImpulseProfile; label: string }> = [
  { id: 'anechoic', label: 'Anechoic (Zero Tail)' },
  { id: 'booth', label: 'Studio Isolation Booth' },
  { id: 'small_room', label: 'Small Acoustic Room' },
  { id: 'office', label: 'Carpeted Empty Office' },
  { id: 'lab', label: 'Glass & Metal Laboratory' },
  { id: 'chamber', label: 'Observation Chamber' },
  { id: 'concrete_corridor', label: 'Concrete Corridor' },
  { id: 'underground_vault', label: 'Underground Sector Vault' },
  { id: 'industrial_hall', label: 'Industrial Turbine Bay' },
];

const MIC_OPTIONS: Array<{ id: MicColorationType; label: string }> = [
  { id: 'flat_condenser', label: 'Flat Reference Condenser' },
  { id: 'warm_ribbon', label: 'Warm Studio Ribbon' },
  { id: 'broadcast_dynamic', label: 'Broadcast Dynamic (SM7B)' },
  { id: 'mem_lapel', label: 'MEMS Collar / Lapel Mic' },
  { id: 'intercom_horn', label: 'Facility PA Wall Horn' },
  { id: 'handset_carbon', label: 'Telephone Carbon Handset' },
  { id: 'cctv_pinhole', label: 'CCTV Ceiling Pinhole' },
  { id: 'cassette_electret', label: '80s Cassette Electret' },
];

const NOISE_OPTIONS: Array<{ id: BackgroundNoiseType; label: string }> = [
  { id: 'none', label: 'None (Silent Floor)' },
  { id: 'room_tone', label: 'Subtle Room Air Tone' },
  { id: 'lab_hvac', label: 'Facility Lab HVAC Hum' },
  { id: 'intercom_hum', label: '60Hz Intercom Transformer Hum' },
  { id: 'tape_hiss', label: 'Magnetic Cassette Oxide Hiss' },
  { id: 'radio_carrier', label: 'RF Radio Carrier Static' },
  { id: 'archival_crackle', label: 'Damaged Reel-to-Reel Crackle' },
];

export const AcousticRack: React.FC<AcousticRackProps> = ({
  settings,
  onSelectPreset,
  onUpdate,
  onRemasterActive,
  hasActiveAudio,
}) => {
  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Acoustic Laboratory (17-Module Real-Time DSP Rack)
          </h2>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Every processor runs identically in live monitoring and offline 16-bit / 24-bit PCM WAV rendering.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onUpdate({ bypassDSP: !settings.bypassDSP })}
            className={`h-8 px-3 text-xs font-mono rounded-xs border cursor-pointer ${
              settings.bypassDSP
                ? 'bg-[#c89b3c] border-[#c89b3c] text-[#0b0c0e] font-semibold'
                : 'bg-[#161a22] border-[#2d3442] text-[#d0d5df]'
            }`}
          >
            {settings.bypassDSP ? 'A/B: RAW BYPASS' : 'A/B: DSP ACTIVE'}
          </button>
          <button
            onClick={() => onUpdate(DEFAULT_ACOUSTIC_SETTINGS)}
            className="h-8 px-2.5 text-xs rounded-xs border border-[#2a313e] bg-[#161a22] text-[#a5aeb9] hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset DSP</span>
          </button>
          <button
            onClick={onRemasterActive}
            disabled={!hasActiveAudio}
            className="h-8 px-3 text-xs font-medium rounded-xs bg-[#212938] hover:bg-[#2a3447] border border-[#3a4861] text-white disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#5d87b8]" />
            <span>Remaster Current Take</span>
          </button>
        </div>
      </div>

      {/* 10 Recording Perspective Profiles */}
      <section className="space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#8eb6e6]">
          Recording Perspectives (10 Production Signal Paths)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {ACOUSTIC_PERSPECTIVES.map((persp) => (
            <button
              key={persp.id}
              onClick={() => onUpdate({ ...persp.settings, volume: settings.volume })}
              className="p-2 rounded-sm border border-[#232934] bg-[#10141c] hover:border-[#5d87b8] text-left cursor-pointer"
            >
              <div className="text-[11px] font-medium text-white truncate">{persp.name}</div>
              <div className="text-[10px] font-mono text-[#7f93b0] uppercase mt-0.5">
                {persp.role.replace(/_/g, ' ')}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 17 Calibrated Environment Presets */}
      <section className="space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
          Environment &amp; Hardware Presets (17 Profiles)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
          {ACOUSTIC_PRESETS.map((preset) => {
            const active = settings.preset === preset.id && !settings.bypassDSP;
            return (
              <button
                key={preset.id}
                onClick={() => onSelectPreset(preset.id)}
                className={`p-2.5 rounded-sm border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#171d27] border-[#c89b3c]'
                    : 'bg-[#111419] border-[#22262e] hover:border-[#343c4a]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white truncate">{preset.name}</span>
                  <span className="font-mono text-[9px] uppercase text-[#7b8494] border border-[#242a34] px-1 rounded-xs">
                    {preset.category}
                  </span>
                </div>
                <p className="text-[11px] text-[#858e9d] mt-1 line-clamp-2">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Modular DSP Rack Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {/* Module A: Preamp, Mic & Filtering */}
        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3.5 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-white border-b border-[#1d2129] pb-2">
            <Sliders className="w-3.5 h-3.5 text-[#c89b3c]" />
            <span>Preamp, Microphone &amp; Bandwidth</span>
          </div>

          <div>
            <label className="block text-[11px] text-[#9aa3b2] mb-1">Microphone Capsule Model</label>
            <select
              value={settings.micColoration}
              onChange={(e) => onUpdate({ micColoration: e.target.value as MicColorationType })}
              className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
            >
              {MIC_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Input Gain Stage</span>
              <span className="font-mono text-[#eceef2] tabular-nums">
                {settings.inputGainDb > 0 ? `+${settings.inputGainDb}` : settings.inputGainDb} dB
              </span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={settings.inputGainDb}
              onChange={(e) => onUpdate({ inputGainDb: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">High-Pass Filter (Rumble Cut)</span>
              <span className="font-mono text-[#eceef2] tabular-nums">{settings.highpassFreq} Hz</span>
            </div>
            <input
              type="range"
              min={20}
              max={600}
              step={5}
              value={settings.highpassFreq}
              onChange={(e) => onUpdate({ highpassFreq: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Low-Pass Filter (HF Roll-Off)</span>
              <span className="font-mono text-[#eceef2] tabular-nums">{settings.lowpassFreq} Hz</span>
            </div>
            <input
              type="range"
              min={2000}
              max={20000}
              step={200}
              value={settings.lowpassFreq}
              onChange={(e) => onUpdate({ lowpassFreq: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="flex gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-[#c2c8d4] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.radioBandpass}
                onChange={(e) => onUpdate({ radioBandpass: e.target.checked })}
                className="accent-[#c89b3c]"
              />
              Radio Resonant Peak
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-[#c2c8d4] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.paBandpass}
                onChange={(e) => onUpdate({ paBandpass: e.target.checked })}
                className="accent-[#c89b3c]"
              />
              PA Horn Bite
            </label>
          </div>
        </div>

        {/* Module B: 3-Band EQ, De-Esser & Dynamics */}
        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3.5 space-y-2.5">
          <div className="text-xs font-medium text-white border-b border-[#1d2129] pb-2">
            3-Band Parametric EQ &amp; Dynamics
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Bass Shelf (110 Hz)</span>
              <span className="font-mono text-[#eceef2] tabular-nums">{settings.bassBoost.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={settings.bassBoost}
              onChange={(e) => onUpdate({ bassBoost: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Mid Gain</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{settings.midBoost.toFixed(1)} dB</span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={settings.midBoost}
                onChange={(e) => onUpdate({ midBoost: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Mid Freq</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{settings.midFreq} Hz</span>
              </div>
              <input
                type="range"
                min={400}
                max={4000}
                step={50}
                value={settings.midFreq}
                onChange={(e) => onUpdate({ midFreq: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Treble Shelf (7.5 kHz)</span>
              <span className="font-mono text-[#eceef2] tabular-nums">{settings.trebleBoost.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={settings.trebleBoost}
              onChange={(e) => onUpdate({ trebleBoost: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">De-Esser (6.5 kHz Sibilance Cut)</span>
              <span className="font-mono text-[#eceef2] tabular-nums">{Math.round(settings.deEsserAmount * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.deEsserAmount}
              onChange={(e) => onUpdate({ deEsserAmount: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Comp Thresh</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{settings.compressorThreshold} dB</span>
              </div>
              <input
                type="range"
                min={-40}
                max={0}
                step={1}
                value={settings.compressorThreshold}
                onChange={(e) => onUpdate({ compressorThreshold: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Ratio</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{settings.compressorRatio}:1</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={settings.compressorRatio}
                onChange={(e) => onUpdate({ compressorRatio: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <label className="flex items-center justify-between text-[11px] text-[#c2c8d4] pt-1 cursor-pointer">
            <span>Safety Brickwall Limiter ({settings.limiterCeilingDb} dBFS)</span>
            <input
              type="checkbox"
              checked={settings.limiterEnabled}
              onChange={(e) => onUpdate({ limiterEnabled: e.target.checked })}
              className="accent-[#5d87b8]"
            />
          </label>
        </div>

        {/* Module C: Room Convolution, Delay & Distance */}
        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3.5 space-y-2.5">
          <div className="text-xs font-medium text-white border-b border-[#1d2129] pb-2">
            Space, Distance &amp; Reflections
          </div>

          <div>
            <label className="block text-[11px] text-[#9aa3b2] mb-1">Room Impulse Response</label>
            <select
              value={settings.impulseProfile}
              onChange={(e) => onUpdate({ impulseProfile: e.target.value as RoomImpulseProfile })}
              className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
            >
              {IMPULSE_OPTIONS.map((imp) => (
                <option key={imp.id} value={imp.id}>
                  {imp.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Reverb Wetness</span>
              <span className="font-mono text-[#eceef2] tabular-nums">{Math.round(settings.reverbAmount * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={settings.reverbAmount}
              onChange={(e) => onUpdate({ reverbAmount: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Mic Distance (Air Damping)</span>
              <span className="font-mono text-[#eceef2] tabular-nums">{settings.distanceMeters.toFixed(2)} m</span>
            </div>
            <input
              type="range"
              min={0.15}
              max={8}
              step={0.1}
              value={settings.distanceMeters}
              onChange={(e) => onUpdate({ distanceMeters: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Delay</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{settings.delayTimeMs} ms</span>
              </div>
              <input
                type="range"
                min={0}
                max={450}
                step={5}
                value={settings.delayTimeMs}
                onChange={(e) => onUpdate({ delayTimeMs: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Delay Mix</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{Math.round(settings.delayMix * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.6}
                step={0.02}
                value={settings.delayMix}
                onChange={(e) => onUpdate({ delayMix: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#b8c0cd]">Stereo Pan</span>
              <span className="font-mono text-[#eceef2] tabular-nums">
                {settings.stereoPan === 0 ? 'CENTER' : settings.stereoPan < 0 ? `L ${Math.abs(Math.round(settings.stereoPan * 100))}` : `R ${Math.round(settings.stereoPan * 100)}`}
              </span>
            </div>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={settings.stereoPan}
              onChange={(e) => onUpdate({ stereoPan: Number(e.target.value) })}
              className="w-full"
            />
          </div>
        </div>

        {/* Module D: Tape, Saturation & Ambient Noise Floor */}
        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3.5 space-y-2.5 md:col-span-2 xl:col-span-3">
          <div className="text-xs font-medium text-white border-b border-[#1d2129] pb-2">
            Analog Tape Saturation, Wow/Flutter, Ambient Noise Floor &amp; Pitch-Preserving Pace
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Console / Tube Drive</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{Math.round(settings.saturationDrive * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.saturationDrive}
                onChange={(e) => onUpdate({ saturationDrive: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Magnetic Tape Saturation</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{Math.round(settings.tapeSaturation * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.tapeSaturation}
                onChange={(e) => onUpdate({ tapeSaturation: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Capstan Wow &amp; Flutter</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{Math.round(settings.wowFlutterAmount * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.wowFlutterAmount}
                onChange={(e) => onUpdate({ wowFlutterAmount: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Time-Stretch Pace</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{settings.playbackRate.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.35}
                step={0.05}
                value={settings.playbackRate}
                onChange={(e) => onUpdate({ playbackRate: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 items-end">
            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">Ambient Background Noise Floor</label>
              <select
                value={settings.backgroundNoiseType}
                onChange={(e) => onUpdate({ backgroundNoiseType: e.target.value as BackgroundNoiseType })}
                className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              >
                {NOISE_OPTIONS.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Noise Floor Level</span>
                <span className="font-mono text-[#eceef2] tabular-nums">{Math.round(settings.backgroundNoiseLevel * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.backgroundNoiseLevel}
                onChange={(e) => onUpdate({ backgroundNoiseLevel: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="flex flex-wrap gap-3 pb-1 text-[11px] text-[#c2c8d4]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.preservePitch}
                  onChange={(e) => onUpdate({ preservePitch: e.target.checked })}
                  className="accent-[#5d87b8]"
                />
                Preserve Pitch (WSOLA)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.chimePrelude}
                  onChange={(e) => onUpdate({ chimePrelude: e.target.checked })}
                  className="accent-[#c89b3c]"
                />
                Start Chime
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.chimeEnd}
                  onChange={(e) => onUpdate({ chimeEnd: e.target.checked })}
                  className="accent-[#c89b3c]"
                />
                End Chime
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.pttMicClick}
                  onChange={(e) => onUpdate({ pttMicClick: e.target.checked })}
                  className="accent-[#c89b3c]"
                />
                PTT Click
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.cassetteMechanics}
                  onChange={(e) => onUpdate({ cassetteMechanics: e.target.checked })}
                  className="accent-[#c89b3c]"
                />
                Cassette Deck Mechanics
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
