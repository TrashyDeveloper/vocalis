import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Cpu,
  Layers,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  AcousticPerspectiveId,
  CharacterProfile,
  MultitrackTrackType,
  ProductionQualityMode,
  ProductionWorkflowMode,
  ProviderStatusMap,
  ScenePlanElement,
  SceneProductionPlan,
  TimelineClip,
  VoiceCatalogEntry,
} from '../types/voice';
import { ACOUSTIC_PERSPECTIVES } from '../data/perspectives';
import { safeFetchJson } from '../utils/safeFetch';

interface SceneDirectorViewProps {
  workflowMode: ProductionWorkflowMode;
  qualityMode: ProductionQualityMode;
  onChangeQualityMode: (mode: ProductionQualityMode) => void;
  providerStatuses: ProviderStatusMap | null;
  characters: CharacterProfile[];
  voices: VoiceCatalogEntry[];
  activePlan: SceneProductionPlan | null;
  onSavePlan: (plan: SceneProductionPlan) => void;
  onSendPlanToMultitrack: (plan: SceneProductionPlan, autoGenerateAll: boolean) => Promise<void>;
  isBatchGenerating: boolean;
  batchProgressLabel: string | null;
  existingClips: TimelineClip[];
}

const SAMPLE_SCP_LOGS = [
  {
    id: 'scp_corridor_tape',
    title: 'Field Tape 087-B (Basement Stairs)',
    perspective: 'portable_cassette' as AcousticPerspectiveId,
    script: `[Cassette tape mechanical click, tape motor begins running]
[Low concrete subterranean ventilation hum in the distance]
Dr. Vance (into handheld cassette recorder, tired, uneasy): Testing. Audio log four-zero-two, stairwell landing four.
[Slow damp footsteps descending concrete steps, slight jacket sleeve friction near mic]
Dr. Vance (lowering voice, tense): There shouldn't be another door down here. The blueprints stop at sub-level three.
[Heavy steel bulkhead latch shifts slowly with metallic groan, followed by 2 seconds of tense silence]
Security Officer Reyes (over distorted tactical radio): Vance, report. Your telemetry beacon just dropped forty meters below foundation.
Dr. Vance (whispering, breathless): Kill the strobe light. Something is breathing inside the shaft.`,
  },
  {
    id: 'scp_site19_intercom',
    title: 'Site-19 Priority Level 1 Evacuation',
    perspective: 'facility_intercom' as AcousticPerspectiveId,
    script: `[Facility PA four-tone announcement chime]
[Distant turbine ventilation rumble and faint corridor electrical hum]
Facility Overwatch (over facility intercom, calm, measured institutional authority): Attention all personnel. Priority Level 1 announcement. The Entrance Zone and Surface Zone have been designated for controlled destruction.
[Brief 1.5 second corridor resonance pause, distant blast door hydraulic seal engages]
Facility Overwatch (same composed tone): Explosive ordnance will be deployed in seven minutes. All personnel currently located in the Entrance Zone or Surface Zone are ordered to evacuate immediately to the Heavy Containment Zone or deeper sectors.
[Facility PA release chime and mic key click]`,
  },
  {
    id: 'scp_interview_cell',
    title: 'Containment Interview Log 44-C',
    perspective: 'laboratory_rig' as AcousticPerspectiveId,
    script: `[Stainless steel interrogation chair scrapes slightly on linoleum floor]
[Overhead fluorescent light buzz and muffled HVAC airflow]
Dr. Mercer (sitting across table, composed, clinical): Let the transcript show subject four-four-one entered Observation Cell Three voluntarily at oh-three-hundred.
[Glass water cup gently set down on metal table, 1.2 seconds of quiet room tone]
Subject (soft-spoken, hoarse, hesitant): You told my intake nurse the tape wouldn't pick up the static. Why can I hear the tape spinning before I even speak?
[Faint anomalous sub-bass acoustic shimmer swells briefly, then vanishes]
Dr. Mercer (subtle uneasiness masked by calm authority): Just focus on my voice. Tell me when the knocking started.`,
  },
];

const TRACK_LABELS: Record<Exclude<MultitrackTrackType, 'master_bus'>, string> = {
  dialogue_primary: '01 · Primary Dialogue',
  dialogue_secondary: '02 · Secondary Dialogue',
  vocal_expressions: '03 · Vocal Expressions',
  foley_physical: '04 · Foley / Physical',
  environmental_ambience: '05 · Room Ambience',
  mechanical_sounds: '06 · Mechanical',
  radio_recording_fx: '07 · Radio / Deck FX',
  anomalous_textures: '08 · Anomalous Textures',
  music_optional: '09 · Optional Music',
};

export const SceneDirectorView: React.FC<SceneDirectorViewProps> = ({
  workflowMode,
  qualityMode,
  onChangeQualityMode,
  providerStatuses,
  characters,
  voices,
  activePlan,
  onSavePlan,
  onSendPlanToMultitrack,
  isBatchGenerating,
  batchProgressLabel,
  existingClips,
}) => {
  const [rawScript, setRawScript] = useState(
    activePlan?.rawScript || SAMPLE_SCP_LOGS[0].script
  );
  const [globalPerspective, setGlobalPerspective] = useState<AcousticPerspectiveId>(
    activePlan?.recommendedPerspective || 'digital_voice_recorder'
  );
  const [envHint, setEnvHint] = useState(
    activePlan?.environmentSummary || ''
  );
  const [primarySpeakerHint, setPrimarySpeakerHint] = useState('Senior Researcher');
  const [secondarySpeakerHint, setSecondarySpeakerHint] = useState('Security Officer');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  const plan = activePlan;

  const providerSummary = useMemo(() => {
    if (!plan) return null;
    const counts = {
      gemini_tts: 0,
      elevenlabs_sfx: 0,
      stable_audio: 0,
      local_dsp: 0,
      silence: 0,
    };
    plan.elements.forEach((el) => {
      if (el.elementType === 'silence') counts.silence += 1;
      else counts[el.provider] = (counts[el.provider] || 0) + 1;
    });
    return counts;
  }, [plan]);

  const unconfiguredWarnings = useMemo(() => {
    if (!plan || !providerStatuses) return [];
    const warns: string[] = [];
    const needsEl = plan.elements.some(
      (e) => e.elementType !== 'silence' && e.provider === 'elevenlabs_sfx'
    );
    const needsSa = plan.elements.some(
      (e) => e.elementType !== 'silence' && e.provider === 'stable_audio'
    );
    if (needsEl && !providerStatuses.elevenlabsSfx.configured) {
      warns.push(
        'ElevenLabs SFX API key is not configured — ElevenLabs Foley items will wait in Planned state (you can still generate all Dialogue & Electronic cues, assign local audio files, or add ELEVENLABS_API_KEY in Settings → Secrets).'
      );
    }
    if (needsSa && !providerStatuses.stableAudio.configured) {
      warns.push(
        'Stability AI API key is not configured — Stable Audio ambience/texture items will wait in Planned state (or switch to local audio import / add STABILITY_API_KEY in Settings → Secrets).'
      );
    }
    return warns;
  }, [plan, providerStatuses]);

  const handleAnalyzeScene = async () => {
    if (!rawScript.trim() || rawScript.trim().length < 10) return;
    setIsAnalyzing(true);
    setErrorMsg(null);
    try {
      const { data } = await safeFetchJson<any>('/api/scene/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawScript,
          recordingPerspective: globalPerspective,
          environmentSummary: envHint,
          workflowMode,
          defaultPrimarySpeaker: primarySpeakerHint,
          defaultSecondarySpeaker: secondarySpeakerHint,
        }),
      });

      const normalizedChars = (data.detectedCharacters || []).map((c: any, idx: number) => {
        // Attempt smart matching to existing cast character
        const match = characters.find(
          (ch) =>
            ch.name.toLowerCase().includes(String(c.name || '').toLowerCase()) ||
            String(c.name || '').toLowerCase().includes(ch.name.toLowerCase())
        );
        return {
          ...c,
          assignedVoiceId: match?.identity.voiceId || (idx === 0 ? 'Charon' : 'Fenrir'),
        };
      });

      const normalizedElements: ScenePlanElement[] = (data.elements || []).map(
        (el: any, idx: number) => ({
          id: el.id || `el_${Date.now()}_${idx}`,
          order: typeof el.order === 'number' ? el.order : idx,
          elementType: el.elementType || 'dialogue',
          trackType: el.trackType || 'dialogue_primary',
          provider: el.provider || 'gemini_tts',
          speakerName: el.speakerName,
          spokenText: el.spokenText,
          emotion: el.emotion,
          physicalState: el.physicalState,
          performanceStyle: el.performanceStyle,
          soundPrompt: el.soundPrompt,
          localSfxToken: el.localSfxToken,
          startTimeSec: Number(el.startTimeSec) || 0,
          durationSec: Math.max(0.2, Number(el.durationSec) || 3),
          volume: typeof el.volume === 'number' ? el.volume : 0.9,
          pan: typeof el.pan === 'number' ? el.pan : 0,
          distanceMeters: typeof el.distanceMeters === 'number' ? el.distanceMeters : 1.0,
          perspective: (el.perspective as AcousticPerspectiveId) || globalPerspective,
          fadeInSec: typeof el.fadeInSec === 'number' ? el.fadeInSec : 0.05,
          fadeOutSec: typeof el.fadeOutSec === 'number' ? el.fadeOutSec : 0.1,
          duckOnDialogue: Boolean(el.duckOnDialogue),
          loop: Boolean(el.loop),
          allowOverlap: Boolean(el.allowOverlap),
          intentionalSilence: Boolean(el.intentionalSilence),
          performanceContinuity: el.performanceContinuity || undefined,
          dependsOnId: el.dependsOnId,
          rationale: el.rationale || '',
        })
      );

      const newPlan: SceneProductionPlan = {
        id: `plan_${Date.now()}`,
        sceneTitle: data.sceneTitle || 'Directed Audio Production',
        rawScript,
        environmentSummary: data.environmentSummary || envHint || 'Containment sector recording',
        recommendedPerspective: data.recommendedPerspective || globalPerspective,
        totalEstimatedDurationSec: Number(data.totalEstimatedDurationSec) || 30,
        detectedCharacters: normalizedChars,
        mixingStrategySummary: data.mixingStrategySummary || 'Dialogue priority with automatic ambient ducking.',
        elements: normalizedElements,
        createdAt: Date.now(),
      };

      onSavePlan(newPlan);
    } catch (err: any) {
      setErrorMsg(err.message || 'Scene analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const updateElement = (id: string, patch: Partial<ScenePlanElement>) => {
    if (!plan) return;
    onSavePlan({
      ...plan,
      elements: plan.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  };

  const deleteElement = (id: string) => {
    if (!plan) return;
    onSavePlan({
      ...plan,
      elements: plan.elements.filter((e) => e.id !== id),
    });
  };

  const addBlankElement = () => {
    if (!plan) return;
    const lastEnd = plan.elements.reduce(
      (max, el) => Math.max(max, el.startTimeSec + el.durationSec),
      0
    );
    const el: ScenePlanElement = {
      id: `el_${Date.now()}`,
      order: plan.elements.length,
      elementType: 'foley',
      trackType: 'foley_physical',
      provider: 'elevenlabs_sfx',
      soundPrompt:
        'Single heavy steel door latch unbolting inside a damp concrete hallway, close condenser microphone perspective, natural mechanical resonance. Isolated sound effect, no music, no dialogue.',
      startTimeSec: Number(lastEnd.toFixed(2)),
      durationSec: 2.5,
      volume: 0.85,
      pan: 0,
      distanceMeters: 1.5,
      perspective: 'room_environment',
      fadeInSec: 0.05,
      fadeOutSec: 0.15,
      duckOnDialogue: true,
      loop: false,
      rationale: 'Manually added Foley cue',
    };
    onSavePlan({ ...plan, elements: [...plan.elements, el] });
  };

  const updateCharacterVoice = (charName: string, voiceId: string) => {
    if (!plan) return;
    onSavePlan({
      ...plan,
      detectedCharacters: plan.detectedCharacters.map((c) =>
        c.name === charName ? { ...c, assignedVoiceId: voiceId } : c
      ),
    });
  };

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Clapperboard className="w-4 h-4 text-[#c89b3c]" />
            <h2 className="font-display text-base font-semibold text-white">
              Autonomous AI Scene Director
            </h2>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-xs bg-[#171c26] border border-[#2a3447] text-[#8eb6e6]">
              Gemini 4 Scene Intelligence
            </span>
          </div>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Converts raw SCP audio logs &amp; screenplays into a clean, editable multitrack production plan—separating spoken words, acting direction, photorealistic Foley prompts, and room perspectives.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SAMPLE_SCP_LOGS.map((sample) => (
            <button
              key={sample.id}
              onClick={() => {
                setRawScript(sample.script);
                setGlobalPerspective(sample.perspective);
              }}
              className="h-7 px-2.5 text-[11px] rounded-xs border border-[#282e3a] bg-[#14171e] text-[#c5ccd8] hover:text-white hover:border-[#3d4659] cursor-pointer"
            >
              Load: {sample.title}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-[#241313] border border-[#5b2a2a] rounded-sm text-xs text-[#eeb2b2] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Script Input & Direction Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-[#111419] border border-[#22262e] rounded-sm p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
              Raw Screenplay / SCP Audio Log Input
            </span>
            <span className="text-[11px] font-mono text-[#6e7787] tabular-nums">
              {rawScript.length} chars
            </span>
          </div>
          <textarea
            value={rawScript}
            onChange={(e) => setRawScript(e.target.value)}
            rows={10}
            placeholder="Paste an SCP log, dialogue transcript with [sound/action directions], facility broadcast, or narrative recording..."
            className="w-full flex-1 bg-[#0b0c0e] border border-[#252a34] rounded-xs p-3 text-xs text-[#eceef2] leading-relaxed font-sans focus:outline-none focus:border-[#5d87b8] resize-y"
          />
        </div>

        <div className="xl:col-span-5 bg-[#111419] border border-[#22262e] rounded-sm p-3.5 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
              Production Parameters &amp; Acoustic Perspective
            </div>

            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">
                Production Quality Mode
              </label>
              <select
                value={qualityMode}
                onChange={(e) => onChangeQualityMode(e.target.value as ProductionQualityMode)}
                className="w-full h-8 px-2.5 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              >
                <option value="professional_production">
                  Professional Production (Shared Space, Auto-Tighten &amp; Continuity)
                </option>
                <option value="manual_studio">
                  Manual Studio (Shared Buses, Keep Manual Clip Timing)
                </option>
                <option value="raw_assembly">
                  Raw Assembly (Isolated Per-Clip Processing — A/B Baseline)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">
                Primary Recording Perspective
              </label>
              <select
                value={globalPerspective}
                onChange={(e) => setGlobalPerspective(e.target.value as AcousticPerspectiveId)}
                className="w-full h-8 px-2.5 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              >
                {ACOUSTIC_PERSPECTIVES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">
                Environment Hint (Optional)
              </label>
              <input
                type="text"
                value={envHint}
                onChange={(e) => setEnvHint(e.target.value)}
                placeholder="e.g. Damp concrete subterranean stairwell, distant ventilation..."
                className="w-full h-8 px-2.5 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Lead Speaker Hint</label>
                <input
                  type="text"
                  value={primarySpeakerHint}
                  onChange={(e) => setPrimarySpeakerHint(e.target.value)}
                  className="w-full h-8 px-2.5 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Secondary Speaker Hint</label>
                <input
                  type="text"
                  value={secondarySpeakerHint}
                  onChange={(e) => setSecondarySpeakerHint(e.target.value)}
                  className="w-full h-8 px-2.5 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                />
              </div>
            </div>
          </div>

          <button
            onClick={handleAnalyzeScene}
            disabled={isAnalyzing || !rawScript.trim()}
            className="h-9 w-full rounded-sm bg-[#c89b3c] hover:bg-[#d7aa48] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Analyzing Script &amp; Directing Scene...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Analyze &amp; Build Production Plan</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Structured Production Plan Review & Editing */}
      {plan && (
        <div className="space-y-4 border-t border-[#22262e] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111419] border border-[#22262e] rounded-sm p-3.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-sm font-semibold text-white">{plan.sceneTitle}</h3>
                <span className="font-mono text-[10px] text-[#8eb6e6] bg-[#131924] border border-[#26344a] px-1.5 py-0.5 rounded-xs tabular-nums">
                  {plan.elements.length} Events · ~{plan.totalEstimatedDurationSec.toFixed(1)}s
                </span>
                {existingClips.length > 0 && (
                  <span className="font-mono text-[10px] text-[#7bc49d] bg-[#101c16] border border-[#2b4c3b] px-1.5 py-0.5 rounded-xs">
                    {existingClips.length} Clips on Timeline
                  </span>
                )}
              </div>
              <p className="text-xs text-[#959eae]">{plan.environmentSummary}</p>
              <p className="text-[11px] text-[#788292]">Mix Plan: {plan.mixingStrategySummary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onSendPlanToMultitrack(plan, false)}
                disabled={isBatchGenerating}
                className="h-8 px-3 rounded-xs border border-[#303847] bg-[#171c24] hover:bg-[#1f2631] text-xs text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-[#5d87b8]" />
                <span>Load Planned Clips Only</span>
              </button>
              <button
                onClick={() => setConfirmModalOpen(true)}
                disabled={isBatchGenerating}
                className="h-8 px-3.5 rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isBatchGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{batchProgressLabel || 'Generating Scene...'}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Generate Scene Assets &amp; Load Timeline</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {unconfiguredWarnings.length > 0 && (
            <div className="p-3 bg-[#1e1911] border border-[#4a3b20] rounded-sm space-y-1 text-xs text-[#e4c37b]">
              {unconfiguredWarnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Cast Voice Assignment */}
          {plan.detectedCharacters.length > 0 && (
            <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
                Detected Cast &amp; Voice Mapping ({plan.detectedCharacters.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {plan.detectedCharacters.map((dc) => (
                  <div
                    key={dc.name}
                    className="p-2.5 bg-[#0c0e12] border border-[#212630] rounded-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white">{dc.name}</span>
                      <span className="font-mono text-[10px] text-[#8d96a5]">{dc.role}</span>
                    </div>
                    <p className="text-[11px] text-[#7f8897] line-clamp-2">
                      {dc.vocalDirectionSummary}
                    </p>
                    <select
                      value={dc.assignedVoiceId || 'Fenrir'}
                      onChange={(e) => updateCharacterVoice(dc.name, e.target.value)}
                      className="w-full h-7 px-2 text-xs bg-[#141820] border border-[#2a313e] rounded-xs text-white"
                    >
                      {voices.slice(0, 80).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.displayName} ({v.type})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Editable Element Breakdown Table */}
          <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
                Editable Scene Elements &amp; Generation Prompts ({plan.elements.length})
              </div>
              <button
                onClick={addBlankElement}
                className="h-7 px-2.5 text-[11px] rounded-xs border border-[#2d3544] bg-[#161a22] text-[#d0d5df] hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Element</span>
              </button>
            </div>

            <div className="space-y-2">
              {plan.elements.map((el, idx) => (
                <div
                  key={el.id}
                  className="p-2.5 bg-[#0c0e12] border border-[#212630] rounded-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] text-[#7b8494]">#{idx + 1}</span>
                      <select
                        value={el.trackType}
                        onChange={(e) =>
                          updateElement(el.id, {
                            trackType: e.target.value as Exclude<MultitrackTrackType, 'master_bus'>,
                          })
                        }
                        className="h-7 px-1.5 text-[11px] bg-[#141820] border border-[#272d39] rounded-xs text-white"
                      >
                        {Object.entries(TRACK_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>

                      <select
                        value={el.provider}
                        onChange={(e) =>
                          updateElement(el.id, {
                            provider: e.target.value as ScenePlanElement['provider'],
                          })
                        }
                        className="h-7 px-1.5 text-[11px] font-mono bg-[#141820] border border-[#272d39] rounded-xs text-[#c89b3c]"
                      >
                        <option value="gemini_tts">Gemini TTS</option>
                        <option value="elevenlabs_sfx">ElevenLabs SFX</option>
                        <option value="stable_audio">Stable Audio</option>
                        <option value="local_dsp">Local Electronic DSP</option>
                      </select>

                      <select
                        value={el.perspective}
                        onChange={(e) =>
                          updateElement(el.id, {
                            perspective: e.target.value as AcousticPerspectiveId,
                          })
                        }
                        className="h-7 px-1.5 text-[11px] bg-[#141820] border border-[#272d39] rounded-xs text-[#9cb5d8]"
                      >
                        {ACOUSTIC_PERSPECTIVES.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-mono">
                      <label className="flex items-center gap-1 text-[#8d96a5]">
                        Start:
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          value={el.startTimeSec}
                          onChange={(e) =>
                            updateElement(el.id, { startTimeSec: Math.max(0, Number(e.target.value)) })
                          }
                          className="w-14 h-6 px-1 bg-[#141820] border border-[#272d39] rounded-xs text-white text-right tabular-nums"
                        />
                        s
                      </label>
                      <label className="flex items-center gap-1 text-[#8d96a5]">
                        Dur:
                        <input
                          type="number"
                          step={0.2}
                          min={0.2}
                          value={el.durationSec}
                          onChange={(e) =>
                            updateElement(el.id, { durationSec: Math.max(0.2, Number(e.target.value)) })
                          }
                          className="w-14 h-6 px-1 bg-[#141820] border border-[#272d39] rounded-xs text-white text-right tabular-nums"
                        />
                        s
                      </label>
                      <button
                        onClick={() => deleteElement(el.id)}
                        className="p-1 text-[#737c8c] hover:text-[#e07a7a] cursor-pointer"
                        title="Remove element"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {el.provider === 'gemini_tts' ? (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                      <div className="md:col-span-3 space-y-1">
                        <input
                          type="text"
                          value={el.speakerName || ''}
                          onChange={(e) => updateElement(el.id, { speakerName: e.target.value })}
                          placeholder="Speaker name"
                          className="w-full h-7 px-2 text-xs bg-[#141820] border border-[#272d39] rounded-xs text-white font-medium"
                        />
                        <input
                          type="text"
                          value={el.performanceStyle || ''}
                          onChange={(e) => updateElement(el.id, { performanceStyle: e.target.value })}
                          placeholder="Acting direction..."
                          className="w-full h-7 px-2 text-[11px] bg-[#141820] border border-[#272d39] rounded-xs text-[#9cb5d8]"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={el.spokenText || ''}
                        onChange={(e) => updateElement(el.id, { spokenText: e.target.value })}
                        placeholder="Exact spoken words only..."
                        className="md:col-span-9 w-full p-2 text-xs bg-[#141820] border border-[#272d39] rounded-xs text-[#eceef2]"
                      />
                    </div>
                  ) : el.provider === 'local_dsp' ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#8d96a5]">Hardware Cue:</span>
                      <select
                        value={el.localSfxToken || 'mic_click'}
                        onChange={(e) => updateElement(el.id, { localSfxToken: e.target.value })}
                        className="h-7 px-2 text-xs bg-[#141820] border border-[#272d39] rounded-xs text-white font-mono"
                      >
                        <option value="chime_start">Facility PA Start Chime</option>
                        <option value="chime_end">Facility PA End Chime</option>
                        <option value="mic_click">PTT Mic Key Click</option>
                        <option value="cassette_play">Cassette Play Latch</option>
                        <option value="cassette_stop">Cassette Stop Clunk</option>
                        <option value="radio_scan">Radio Squelch Sweep</option>
                        <option value="static">Short Static Burst</option>
                        <option value="bzztt">Intercom Buzz</option>
                      </select>
                      <span className="text-[11px] text-[#737c8c] truncate">{el.rationale}</span>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <textarea
                        rows={2}
                        value={el.soundPrompt || ''}
                        onChange={(e) => updateElement(el.id, { soundPrompt: e.target.value })}
                        placeholder="Photorealistic Foley / ambience prompt..."
                        className="w-full p-2 text-xs bg-[#141820] border border-[#272d39] rounded-xs text-[#e5e9f0]"
                      />
                      <div className="flex items-center justify-between text-[10px] text-[#788292]">
                        <span>Rationale: {el.rationale}</span>
                        <span className="font-mono">
                          Dist: {el.distanceMeters}m · Pan: {el.pan} · Duck:{' '}
                          {el.duckOnDialogue ? 'ON' : 'OFF'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Batch API Generation Confirmation Modal */}
      {confirmModalOpen && plan && providerSummary && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#12151c] border border-[#2c3342] rounded-sm max-w-md w-full p-4 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
              <Cpu className="w-4 h-4 text-[#c89b3c]" />
              <span>Confirm Multi-Provider Batch Generation</span>
            </div>
            <p className="text-xs text-[#9aa3b2] leading-relaxed">
              This will generate new audio clips from the configured providers and skip any sound prompts already cached in your local Asset Library:
            </p>
            <div className="bg-[#0c0e12] border border-[#212630] rounded-xs p-3 space-y-1.5 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-[#9cb5d8]">Gemini TTS Dialogue Turns</span>
                <span className="text-white">{providerSummary.gemini_tts}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#c89b3c]">ElevenLabs Foley / SFX Calls</span>
                <span className="text-white">
                  {providerSummary.elevenlabs_sfx}{' '}
                  {!providerStatuses?.elevenlabsSfx.configured && '(Key missing → Planned)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#7bc49d]">Stability Stable Audio Ambience</span>
                <span className="text-white">
                  {providerSummary.stable_audio}{' '}
                  {!providerStatuses?.stableAudio.configured && '(Key missing → Planned)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8d96a5]">Local Electronic Hardware Cues</span>
                <span className="text-white">{providerSummary.local_dsp} (Free / Instant)</span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmModalOpen(false)}
                className="h-8 px-3 text-xs rounded-xs border border-[#2d3544] text-[#b4bcc9] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setConfirmModalOpen(false);
                  onSendPlanToMultitrack(plan, true);
                }}
                className="h-8 px-3.5 text-xs font-semibold rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] text-[#0b0c0e] flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Proceed &amp; Generate</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
