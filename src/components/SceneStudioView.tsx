import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import {
  AcousticPresetId,
  CharacterProfile,
  DialogueSegment,
  EmotionName,
  PhysicalCondition,
  SfxTokenType,
} from '../types/voice';
import { ACOUSTIC_PRESETS } from '../data/acoustics';
import { AUDIO_MIXER_SFX } from '../data/expressions';
import { EMOTION_OPTIONS, PHYSICAL_STATE_OPTIONS } from '../utils/performanceEngine';

interface SceneStudioViewProps {
  segments: DialogueSegment[];
  characters: CharacterProfile[];
  onChangeSegments: (next: DialogueSegment[]) => void;
  onSynthesizeSegment: (segmentId: string) => Promise<void>;
  onSynthesizeAllAndStitch: () => Promise<void>;
  onSynthesizeNativeTwoSpeaker: () => Promise<void>;
  onPlaySegment: (segmentId: string) => Promise<void>;
  isStitching: boolean;
}

export const SceneStudioView: React.FC<SceneStudioViewProps> = ({
  segments,
  characters,
  onChangeSegments,
  onSynthesizeSegment,
  onSynthesizeAllAndStitch,
  onSynthesizeNativeTwoSpeaker,
  onPlaySegment,
  isStitching,
}) => {
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(segments[0]?.id || null);

  const uniqueSpeakersCount = useMemo(() => {
    const ids = new Set(segments.filter((s) => !s.mute).map((s) => s.voiceId));
    return ids.size;
  }, [segments]);

  const addSegment = () => {
    const fallbackChar = characters[segments.length % characters.length] || characters[0];
    const next: DialogueSegment = {
      id: `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      order: segments.length,
      characterId: fallbackChar.id,
      characterName: fallbackChar.name,
      voiceId: fallbackChar.identity.voiceId,
      dialogue: '',
      emotion: fallbackChar.defaultEmotion,
      physicalState: fallbackChar.defaultPhysicalState,
      context: fallbackChar.defaultContext,
      performanceNote: '',
      performanceControls: { ...fallbackChar.defaultPerformance },
      pauseAfterMs: 350,
      acousticPreset: fallbackChar.defaultAcousticPreset,
      sfxCues: [],
      volume: 1.0,
      mute: false,
      solo: false,
      status: 'idle',
    };
    const list = [...segments, next];
    onChangeSegments(list);
    setSelectedSegmentId(next.id);
  };

  const updateSegment = (id: string, patch: Partial<DialogueSegment>) => {
    onChangeSegments(segments.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const moveSegment = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= segments.length) return;
    const copy = [...segments];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChangeSegments(copy.map((s, idx) => ({ ...s, order: idx })));
  };

  const removeSegment = (id: string) => {
    const next = segments.filter((s) => s.id !== id).map((s, idx) => ({ ...s, order: idx }));
    onChangeSegments(next);
    if (selectedSegmentId === id) {
      setSelectedSegmentId(next[0]?.id || null);
    }
  };

  const toggleSfx = (seg: DialogueSegment, cue: SfxTokenType) => {
    const exists = seg.sfxCues.includes(cue);
    updateSegment(seg.id, {
      sfxCues: exists ? seg.sfxCues.filter((c) => c !== cue) : [...seg.sfxCues, cue],
    });
  };

  const loadSampleTwoPersonInterview = () => {
    const interviewer = characters.find((c) => c.id === 'sci-behavioral') || characters[0];
    const technician = characters.find((c) => c.id === 'sci-exhausted-tech') || characters[1];
    const sample: DialogueSegment[] = [
      {
        id: `seg_int_1_${Date.now()}`,
        order: 0,
        characterId: interviewer.id,
        characterName: interviewer.name,
        voiceId: interviewer.identity.voiceId,
        dialogue: 'Take your time. Tell me exactly when the ventilation pitch changed inside Bay Four.',
        emotion: { primary: 'calm', secondary: 'curious', blendWeight: 0.3, intensity: 0.4 },
        physicalState: 'rested',
        context: 'interviewing_entity',
        performanceNote: 'Gentle steady clinical distance',
        performanceControls: { ...interviewer.defaultPerformance },
        pauseAfterMs: 420,
        acousticPreset: 'interview_room',
        sfxCues: ['mic_click'],
        volume: 1.0,
        mute: false,
        solo: false,
        status: 'idle',
      },
      {
        id: `seg_int_2_${Date.now()}`,
        order: 1,
        characterId: technician.id,
        characterName: technician.name,
        voiceId: technician.identity.voiceId,
        dialogue: '<sigh> Around zero-two-fifteen. Only it wasn’t the fans, Doctor. The hum stopped when I stopped breathing.',
        emotion: { primary: 'exhausted', secondary: 'uneasy', blendWeight: 0.45, intensity: 0.65 },
        physicalState: 'sleep_deprived',
        context: 'interrogation_response',
        performanceNote: 'Tired, slightly shaken, avoiding dramatic exaggeration',
        performanceControls: { ...technician.defaultPerformance },
        pauseAfterMs: 350,
        acousticPreset: 'interview_room',
        sfxCues: [],
        volume: 1.0,
        mute: false,
        solo: false,
        status: 'idle',
      },
    ];
    onChangeSegments(sample);
    setSelectedSegmentId(sample[0].id);
  };

  return (
    <div className="flex-1 flex flex-col gap-3 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Multi-Character Scene &amp; Dialogue Timeline
          </h2>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Assemble multi-speaker logs with independent voice identities, emotions, acoustics, pauses, and 20ms crossfade stitching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadSampleTwoPersonInterview}
            className="h-8 px-2.5 text-xs rounded-xs border border-[#2a313e] bg-[#161a22] text-[#c5ccd8] hover:text-white cursor-pointer"
          >
            Load Interview Scene
          </button>
          <button
            onClick={addSegment}
            className="h-8 px-2.5 text-xs rounded-xs border border-[#2f3746] bg-[#1b212b] text-white hover:bg-[#232b38] flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Line</span>
          </button>
          {uniqueSpeakersCount === 2 && (
            <button
              onClick={onSynthesizeNativeTwoSpeaker}
              disabled={isStitching || segments.length === 0}
              className="h-8 px-3 text-xs rounded-xs border border-[#3d5270] bg-[#1b2738] text-[#cfe2fb] hover:bg-[#223247] disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Native 2-Speaker Render</span>
            </button>
          )}
          <button
            onClick={onSynthesizeAllAndStitch}
            disabled={isStitching || segments.length === 0}
            className="h-8 px-3.5 text-xs font-semibold rounded-xs bg-[#c89b3c] hover:bg-[#d8aa4a] disabled:opacity-40 text-[#0b0c0e] flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className={`w-3.5 h-3.5 ${isStitching ? 'animate-spin' : ''}`} />
            <span>{isStitching ? 'Rendering & Stitching...' : 'Render & Stitch Master Scene'}</span>
          </button>
        </div>
      </div>

      {segments.length === 0 ? (
        <div className="p-8 bg-[#101216] border border-[#21252e] rounded-sm text-center space-y-2">
          <div className="text-sm text-[#c4cbd6]">No dialogue turns in this scene yet.</div>
          <p className="text-xs text-[#737c8c]">
            Add dialogue turns or load a sample 2-character containment interview to test independent per-line synthesis and seamless master stitching.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {segments.map((seg, idx) => (
            <div
              key={seg.id}
              onClick={() => setSelectedSegmentId(seg.id)}
              className={`p-3 rounded-sm border transition-colors space-y-2.5 ${
                selectedSegmentId === seg.id
                  ? 'bg-[#141820] border-[#424d61]'
                  : 'bg-[#101318] border-[#21252e]'
              }`}
            >
              {/* Segment Top Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-[#c89b3c] w-6">#{idx + 1}</span>
                  <select
                    value={seg.characterId}
                    onChange={(e) => {
                      const chosen = characters.find((c) => c.id === e.target.value);
                      if (chosen) {
                        updateSegment(seg.id, {
                          characterId: chosen.id,
                          characterName: chosen.name,
                          voiceId: chosen.identity.voiceId,
                          acousticPreset: chosen.defaultAcousticPreset,
                          status: 'idle',
                        });
                      }
                    }}
                    className="h-7 px-2 text-xs bg-[#0b0c0e] border border-[#292f3b] rounded-xs text-white max-w-52"
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.identity.voiceId})
                      </option>
                    ))}
                  </select>

                  <select
                    value={seg.emotion.primary}
                    onChange={(e) =>
                      updateSegment(seg.id, {
                        emotion: { ...seg.emotion, primary: e.target.value as EmotionName },
                        status: 'idle',
                      })
                    }
                    className="h-7 px-2 text-xs bg-[#0b0c0e] border border-[#292f3b] rounded-xs text-[#ccd2dc]"
                  >
                    {EMOTION_OPTIONS.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={seg.physicalState}
                    onChange={(e) =>
                      updateSegment(seg.id, {
                        physicalState: e.target.value as PhysicalCondition,
                        status: 'idle',
                      })
                    }
                    className="h-7 px-2 text-xs bg-[#0b0c0e] border border-[#292f3b] rounded-xs text-[#ccd2dc]"
                  >
                    {PHYSICAL_STATE_OPTIONS.map((ph) => (
                      <option key={ph.id} value={ph.id}>
                        {ph.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={seg.acousticPreset}
                    onChange={(e) =>
                      updateSegment(seg.id, { acousticPreset: e.target.value as AcousticPresetId })
                    }
                    className="h-7 px-2 text-xs bg-[#0b0c0e] border border-[#292f3b] rounded-xs text-[#9fb5d1]"
                  >
                    {ACOUSTIC_PRESETS.map((ac) => (
                      <option key={ac.id} value={ac.id}>
                        Space: {ac.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Track Controls: Mute, Solo, Order, Render, Play, Delete */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => updateSegment(seg.id, { mute: !seg.mute })}
                    className={`h-7 px-2 text-[10px] font-mono rounded-xs border cursor-pointer ${
                      seg.mute
                        ? 'bg-[#4f2626] border-[#783838] text-[#f2b3b3]'
                        : 'bg-[#161a21] border-[#272c36] text-[#8d96a5]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    onClick={() => updateSegment(seg.id, { solo: !seg.solo })}
                    className={`h-7 px-2 text-[10px] font-mono rounded-xs border cursor-pointer ${
                      seg.solo
                        ? 'bg-[#c89b3c] border-[#c89b3c] text-[#0b0c0e] font-bold'
                        : 'bg-[#161a21] border-[#272c36] text-[#8d96a5]'
                    }`}
                  >
                    S
                  </button>
                  <button
                    onClick={() => moveSegment(idx, -1)}
                    disabled={idx === 0}
                    className="h-7 px-1.5 rounded-xs border border-[#272c36] bg-[#161a21] text-[#8d96a5] hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => moveSegment(idx, 1)}
                    disabled={idx === segments.length - 1}
                    className="h-7 px-1.5 rounded-xs border border-[#272c36] bg-[#161a21] text-[#8d96a5] hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => onSynthesizeSegment(seg.id)}
                    disabled={seg.status === 'generating' || !seg.dialogue.trim()}
                    className="h-7 px-2.5 text-[11px] rounded-xs border border-[#323a4a] bg-[#1c222e] hover:bg-[#262f40] text-white flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <RefreshCw className={`w-3 h-3 ${seg.status === 'generating' ? 'animate-spin' : ''}`} />
                    <span>{seg.status === 'ready' ? 'Re-take' : 'Synthesize'}</span>
                  </button>
                  <button
                    onClick={() => onPlaySegment(seg.id)}
                    disabled={!seg.audioBlobKey}
                    className="h-7 px-2 rounded-xs border border-[#2d3544] bg-[#181e28] text-[#c89b3c] disabled:opacity-30 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                  </button>
                  <button
                    onClick={() => removeSegment(seg.id)}
                    className="h-7 px-2 rounded-xs border border-[#272c36] bg-[#161a21] text-[#7c8594] hover:text-[#e07a7a] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Dialogue Textarea */}
              <textarea
                rows={2}
                value={seg.dialogue}
                onChange={(e) => updateSegment(seg.id, { dialogue: e.target.value, status: 'idle' })}
                placeholder="Spoken line for this character..."
                className="w-full p-2 bg-[#0b0c0e] border border-[#232832] rounded-xs text-xs text-white focus:outline-none focus:border-[#5d87b8]"
              />

              {/* Acting note, Pause ms, Gain, SFX cues, Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={seg.performanceNote}
                    onChange={(e) => updateSegment(seg.id, { performanceNote: e.target.value })}
                    placeholder="Acting subtext note (optional)..."
                    className="h-7 px-2 w-52 bg-[#0b0c0e] border border-[#222731] rounded-xs text-[11px] text-[#c2c8d4]"
                  />
                  <label className="flex items-center gap-1 text-[#8d96a5]">
                    <span>Pause after:</span>
                    <input
                      type="number"
                      min={0}
                      max={4000}
                      step={50}
                      value={seg.pauseAfterMs}
                      onChange={(e) => updateSegment(seg.id, { pauseAfterMs: Number(e.target.value) })}
                      className="h-7 w-16 px-1.5 bg-[#0b0c0e] border border-[#222731] rounded-xs font-mono text-[#eceef2] tabular-nums"
                    />
                    <span className="font-mono text-[10px]">ms</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[#8d96a5]">
                    <span>Gain:</span>
                    <input
                      type="range"
                      min={0.3}
                      max={1.5}
                      step={0.05}
                      value={seg.volume}
                      onChange={(e) => updateSegment(seg.id, { volume: Number(e.target.value) })}
                      className="w-20"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {AUDIO_MIXER_SFX.slice(0, 5).map((sfx) => {
                    const active = seg.sfxCues.includes(sfx.id);
                    return (
                      <button
                        key={sfx.id}
                        onClick={() => toggleSfx(seg, sfx.id)}
                        className={`px-1.5 py-0.5 text-[10px] font-mono rounded-xs border cursor-pointer ${
                          active
                            ? 'bg-[#362c16] border-[#c89b3c] text-[#ebd08a]'
                            : 'bg-[#12151b] border-[#232832] text-[#737c8c] hover:text-white'
                        }`}
                      >
                        {sfx.id}
                      </button>
                    );
                  })}
                  <span
                    className={`ml-2 font-mono text-[10px] ${
                      seg.status === 'ready'
                        ? 'text-[#7bc49d]'
                        : seg.status === 'error'
                        ? 'text-[#df7b7b]'
                        : seg.status === 'generating'
                        ? 'text-[#c89b3c]'
                        : 'text-[#6c7585]'
                    }`}
                  >
                    {seg.status === 'ready' && seg.duration
                      ? `READY (${seg.duration.toFixed(1)}s)`
                      : seg.status.toUpperCase()}
                  </span>
                </div>
              </div>

              {seg.errorMessage && (
                <div className="text-[11px] text-[#e08b8b]">{seg.errorMessage}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
