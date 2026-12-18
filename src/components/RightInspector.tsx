import React, { useState } from 'react';
import { Sliders, Sparkles, Volume2 } from 'lucide-react';
import {
  AcousticPresetId,
  AcousticSettings,
  EmotionalState,
  EmotionName,
  PerformanceControls,
  PhysicalCondition,
  SituationalContextId,
} from '../types/voice';
import { ACOUSTIC_PRESETS } from '../data/acoustics';
import {
  EMOTION_OPTIONS,
  PHYSICAL_STATE_OPTIONS,
  SITUATIONAL_CONTEXT_OPTIONS,
} from '../utils/performanceEngine';

interface RightInspectorProps {
  emotion: EmotionalState;
  onChangeEmotion: (next: EmotionalState) => void;
  physicalState: PhysicalCondition;
  onChangePhysicalState: (next: PhysicalCondition) => void;
  context: SituationalContextId;
  onChangeContext: (next: SituationalContextId) => void;
  performance: PerformanceControls;
  onChangePerformance: (next: PerformanceControls) => void;
  acousticSettings: AcousticSettings;
  onSelectAcousticPreset: (presetId: AcousticPresetId) => void;
  onUpdateAcoustic: (patch: Partial<AcousticSettings>) => void;
  compiledStylePreview: string;
}

const AI_SLIDER_DEFS: Array<{ key: keyof PerformanceControls; label: string }> = [
  { key: 'emotionalIntensity', label: 'Emotional Intensity' },
  { key: 'emotionalRestraint', label: 'Emotional Restraint' },
  { key: 'stress', label: 'Internal Stress' },
  { key: 'composure', label: 'Composure' },
  { key: 'confidence', label: 'Confidence' },
  { key: 'energy', label: 'Vocal Energy' },
  { key: 'fatigue', label: 'Fatigue' },
  { key: 'breathiness', label: 'Breathiness' },
  { key: 'urgency', label: 'Urgency' },
  { key: 'vocalProjection', label: 'Vocal Projection' },
  { key: 'conversationalNaturalness', label: 'Natural Conversationalism' },
  { key: 'hesitation', label: 'Hesitation' },
  { key: 'articulationPrecision', label: 'Articulation Precision' },
  { key: 'pacingIntent', label: 'Acting Pace Intent' },
];

export const RightInspector: React.FC<RightInspectorProps> = ({
  emotion,
  onChangeEmotion,
  physicalState,
  onChangePhysicalState,
  context,
  onChangeContext,
  performance,
  onChangePerformance,
  acousticSettings,
  onSelectAcousticPreset,
  onUpdateAcoustic,
  compiledStylePreview,
}) => {
  const [tab, setTab] = useState<'acting' | 'sliders' | 'dsp'>('acting');

  return (
    <aside className="w-full lg:w-80 xl:w-84 shrink-0 bg-[#0f1115] border-l border-[#22262e] flex flex-col h-full overflow-hidden select-none">
      {/* Inspector Mode Tabs */}
      <div className="p-2 border-b border-[#1f232c] bg-[#12151a] flex items-center gap-1">
        <button
          onClick={() => setTab('acting')}
          className={`flex-1 py-1.5 text-[11px] font-medium rounded-xs border transition-colors ${
            tab === 'acting'
              ? 'bg-[#202631] border-[#384152] text-white'
              : 'border-transparent text-[#858e9d] hover:text-white'
          }`}
        >
          Layers B · C · D
        </button>
        <button
          onClick={() => setTab('sliders')}
          className={`flex-1 py-1.5 text-[11px] font-medium rounded-xs border transition-colors ${
            tab === 'sliders'
              ? 'bg-[#202631] border-[#384152] text-white'
              : 'border-transparent text-[#858e9d] hover:text-white'
          }`}
        >
          AI Direction (14)
        </button>
        <button
          onClick={() => setTab('dsp')}
          className={`flex-1 py-1.5 text-[11px] font-medium rounded-xs border transition-colors ${
            tab === 'dsp'
              ? 'bg-[#202631] border-[#384152] text-white'
              : 'border-transparent text-[#858e9d] hover:text-white'
          }`}
        >
          Layer E DSP
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {tab === 'acting' && (
          <>
            {/* Layer B: Emotional State */}
            <section className="space-y-2.5 pb-3 border-b border-[#1d2129]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
                  Layer B · Emotional State
                </span>
                <span className="text-[10px] font-mono text-[#c89b3c]">AI Prompt</span>
              </div>

              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Primary Emotion</label>
                <select
                  value={emotion.primary}
                  onChange={(e) =>
                    onChangeEmotion({ ...emotion, primary: e.target.value as EmotionName })
                  }
                  className="w-full h-8 px-2 text-xs bg-[#15181f] border border-[#282e39] rounded-sm text-[#eceef2] focus:outline-none focus:border-[#5d87b8]"
                >
                  {EMOTION_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.group})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">
                  Secondary Undercurrent (Blend)
                </label>
                <select
                  value={emotion.secondary || ''}
                  onChange={(e) =>
                    onChangeEmotion({
                      ...emotion,
                      secondary: e.target.value ? (e.target.value as EmotionName) : undefined,
                      blendWeight: e.target.value ? Math.max(0.25, emotion.blendWeight || 0.35) : 0,
                    })
                  }
                  className="w-full h-8 px-2 text-xs bg-[#15181f] border border-[#282e39] rounded-sm text-[#eceef2] focus:outline-none focus:border-[#5d87b8]"
                >
                  <option value="">None (Single pure emotion)</option>
                  {EMOTION_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {emotion.secondary && (
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-[#8e97a6]">Secondary Blend Weight</span>
                    <span className="font-mono text-[#d0d5df] tabular-nums">
                      {Math.round(emotion.blendWeight * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(emotion.blendWeight * 100)}
                    onChange={(e) =>
                      onChangeEmotion({ ...emotion, blendWeight: Number(e.target.value) / 100 })
                    }
                    className="w-full"
                  />
                </div>
              )}
            </section>

            {/* Layer C: Physical Condition */}
            <section className="space-y-2 pb-3 border-b border-[#1d2129]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
                  Layer C · Physical &amp; Vocal State
                </span>
              </div>
              <select
                value={physicalState}
                onChange={(e) => onChangePhysicalState(e.target.value as PhysicalCondition)}
                className="w-full h-8 px-2 text-xs bg-[#15181f] border border-[#282e39] rounded-sm text-[#eceef2] focus:outline-none focus:border-[#5d87b8]"
              >
                {PHYSICAL_STATE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#737c8c] leading-relaxed">
                {PHYSICAL_STATE_OPTIONS.find((p) => p.id === physicalState)?.actingCue}
              </p>
            </section>

            {/* Layer D: Situational Context */}
            <section className="space-y-2 pb-3 border-b border-[#1d2129]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
                  Layer D · Situational Context
                </span>
              </div>
              <select
                value={context}
                onChange={(e) => onChangeContext(e.target.value as SituationalContextId)}
                className="w-full h-8 px-2 text-xs bg-[#15181f] border border-[#282e39] rounded-sm text-[#eceef2] focus:outline-none focus:border-[#5d87b8]"
              >
                {SITUATIONAL_CONTEXT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#737c8c] leading-relaxed">
                {SITUATIONAL_CONTEXT_OPTIONS.find((c) => c.id === context)?.actingCue}
              </p>
            </section>

            {/* Compiled Prompt Transparency */}
            <section className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#7e8796]">
                <Sparkles className="w-3 h-3 text-[#c89b3c]" />
                <span>Compiled speechMetadata.style</span>
              </div>
              <div className="p-2.5 bg-[#0b0c0e] border border-[#1f242d] rounded-sm text-[11px] font-mono text-[#a3acb9] leading-relaxed">
                {compiledStylePreview}
              </div>
            </section>
          </>
        )}

        {tab === 'sliders' && (
          <div className="space-y-3">
            <div className="p-2 bg-[#14171e] border border-[#252b36] rounded-sm text-[11px] text-[#9aa3b2] leading-snug">
              <strong className="text-[#c89b3c] font-medium">AI Prompt Direction:</strong> These 14 controls steer Gemini&apos;s acting intent during synthesis. Re-synthesize to apply changes to vocal phrasing.
            </div>
            {AI_SLIDER_DEFS.map(({ key, label }) => (
              <div key={key} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#c6ccd6]">{label}</span>
                  <span className="font-mono text-[#8d96a5] tabular-nums">{performance[key]}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={performance[key]}
                  onChange={(e) =>
                    onChangePerformance({ ...performance, [key]: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
            ))}
          </div>
        )}

        {tab === 'dsp' && (
          <div className="space-y-3.5">
            <div className="p-2 bg-[#14171e] border border-[#252b36] rounded-sm text-[11px] text-[#9aa3b2] leading-snug">
              <strong className="text-[#5d87b8] font-medium">Digital Signal Processing (Real-Time):</strong> Changes here process the raw audio live &amp; identically in WAV export—without altering speaker identity.
            </div>

            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">
                Acoustic Environment Preset (17 Presets)
              </label>
              <select
                value={acousticSettings.preset}
                onChange={(e) => onSelectAcousticPreset(e.target.value as AcousticPresetId)}
                className="w-full h-8 px-2 text-xs bg-[#15181f] border border-[#282e39] rounded-sm text-[#eceef2] focus:outline-none focus:border-[#5d87b8]"
              >
                {ACOUSTIC_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.category})
                  </option>
                ))}
                {acousticSettings.preset === 'custom' && (
                  <option value="custom">Custom DSP Configuration</option>
                )}
              </select>
            </div>

            <div className="flex items-center justify-between py-2 border-y border-[#1e232c]">
              <div>
                <div className="text-xs text-[#e1e5ed]">A/B Bypass Processing</div>
                <div className="text-[10px] text-[#737c8c]">Compare raw voice vs processed chain</div>
              </div>
              <button
                onClick={() => onUpdateAcoustic({ bypassDSP: !acousticSettings.bypassDSP })}
                className={`px-2.5 py-1 text-[11px] font-mono rounded-xs border cursor-pointer ${
                  acousticSettings.bypassDSP
                    ? 'bg-[#c89b3c] border-[#c89b3c] text-[#0b0c0e] font-semibold'
                    : 'bg-[#171b22] border-[#2d3442] text-[#b4bcc9]'
                }`}
              >
                {acousticSettings.bypassDSP ? 'BYPASSED' : 'ACTIVE'}
              </button>
            </div>

            {/* Pitch-Preserving Time-Stretching */}
            <div className="space-y-2 pb-2 border-b border-[#1e232c]">
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-[#c6ccd6]">Playback Pace (Time-Stretch)</span>
                <span className="font-mono text-[#eceef2] tabular-nums">
                  {acousticSettings.playbackRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.35}
                step={0.05}
                value={acousticSettings.playbackRate}
                onChange={(e) => onUpdateAcoustic({ playbackRate: Number(e.target.value) })}
                className="w-full"
              />
              <label className="flex items-center justify-between text-[11px] text-[#9aa3b2] cursor-pointer">
                <span>Preserve Natural Pitch (WSOLA)</span>
                <input
                  type="checkbox"
                  checked={acousticSettings.preservePitch}
                  onChange={(e) => onUpdateAcoustic({ preservePitch: e.target.checked })}
                  className="accent-[#5d87b8]"
                />
              </label>
            </div>

            {/* Quick Room & Distance */}
            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#c6ccd6]">Mic Distance (Air Absorption)</span>
                  <span className="font-mono text-[#8d96a5] tabular-nums">
                    {acousticSettings.distanceMeters.toFixed(2)} m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={6.0}
                  step={0.1}
                  value={acousticSettings.distanceMeters}
                  onChange={(e) => onUpdateAcoustic({ distanceMeters: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#c6ccd6]">Room Reverb Wetness</span>
                  <span className="font-mono text-[#8d96a5] tabular-nums">
                    {Math.round(acousticSettings.reverbAmount * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={acousticSettings.reverbAmount}
                  onChange={(e) => onUpdateAcoustic({ reverbAmount: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="flex items-center gap-1.5 text-[11px] text-[#b5bcc8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acousticSettings.chimePrelude}
                    onChange={(e) => onUpdateAcoustic({ chimePrelude: e.target.checked })}
                    className="accent-[#c89b3c]"
                  />
                  Start Chime
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[#b5bcc8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acousticSettings.chimeEnd}
                    onChange={(e) => onUpdateAcoustic({ chimeEnd: e.target.checked })}
                    className="accent-[#c89b3c]"
                  />
                  End Chime
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[#b5bcc8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acousticSettings.pttMicClick}
                    onChange={(e) => onUpdateAcoustic({ pttMicClick: e.target.checked })}
                    className="accent-[#c89b3c]"
                  />
                  PTT Mic Click
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[#b5bcc8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acousticSettings.cassetteMechanics}
                    onChange={(e) => onUpdateAcoustic({ cassetteMechanics: e.target.checked })}
                    className="accent-[#c89b3c]"
                  />
                  Deck Clunks
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
