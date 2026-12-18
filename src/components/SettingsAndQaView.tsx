import React, { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  CharacterProfile,
  PronunciationRule,
  ProviderStatusMap,
  QaEvaluationReport,
  TtsModelId,
} from '../types/voice';
import { compileSpeechMetadataStyle, evaluateAudioAndScriptQa } from '../utils/performanceEngine';
import { audioEngine } from '../utils/audioEngine';
import { safeFetchJson } from '../utils/safeFetch';

interface SettingsAndQaViewProps {
  activeModel: TtsModelId;
  onChangeModel: (model: TtsModelId) => void;
  autosaveEnabled: boolean;
  onToggleAutosave: (next: boolean) => void;
  pronunciationRules: PronunciationRule[];
  onChangeRules: (rules: PronunciationRule[]) => void;
  activeCharacter: CharacterProfile;
  latestQaReport: QaEvaluationReport | null;
  providerStatuses: ProviderStatusMap | null;
  onRefreshProviders: () => void;
}

interface QaSuiteRunResult {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'passed' | 'failed';
  detail: string;
}

const QA_SCENARIOS = [
  {
    id: 'conv_normal',
    label: '1. Normal Conversational Line',
    emotion: 'calm' as const,
    physical: 'rested' as const,
    context: 'routine_research_log' as const,
    text: 'Check the north valve gauge before locking up, would you? It drifted two ticks earlier.',
  },
  {
    id: 'narration',
    label: '2. Documentary Narration',
    emotion: 'solemn' as const,
    physical: 'rested' as const,
    context: 'archival_statement' as const,
    text: 'By dawn, the perimeter road remained empty—only the relay beacon continued pulsing across the ridge.',
  },
  {
    id: 'facility_pa',
    label: '3. Facility Announcement',
    emotion: 'authoritative' as const,
    physical: 'rested' as const,
    context: 'official_administrative_announcement' as const,
    text: 'Attention Sector Four personnel. Automated ventilation cycling will begin in ninety seconds.',
  },
  {
    id: 'hesitant_confused',
    label: '4. Uncertain / Confused Questioning',
    emotion: 'confused' as const,
    physical: 'difficulty_finding_words' as const,
    context: 'unexpected_observation' as const,
    text: 'Wait—why is the stairwell landing numbered three again? I’m certain we walked down two flights.',
  },
  {
    id: 'restrained_concern',
    label: '5. Restrained Concern Under Composure',
    emotion: 'uneasy' as const,
    physical: 'under_stress' as const,
    context: 'professional_under_pressure' as const,
    text: 'Keep your voice steady and walk toward the elevator. Do not turn back toward the observation window.',
  },
  {
    id: 'exhausted_late',
    label: '6. Exhausted Late-Night Reflection',
    emotion: 'exhausted' as const,
    physical: 'sleep_deprived' as const,
    context: 'late_night_private_reflection' as const,
    text: '<sigh> Fourteen hours on backup power and the recorder still catches static whenever I lean close.',
  },
  {
    id: 'distress_fear',
    label: '7. Distress / Fear Reaction',
    emotion: 'frightened' as const,
    physical: 'breathless' as const,
    context: 'unexpected_observation' as const,
    text: '<heavy breath> The blast door sensor is lying—something just knocked from inside the seal!',
  },
  {
    id: 'interview_exchange',
    label: '8. Controlled Interview Response',
    emotion: 'composed' as const,
    physical: 'recovering_composure' as const,
    context: 'interrogation_response' as const,
    text: 'I entered the corridor at zero-two-ten. Everything I heard after that is already on the magnetic tape.',
  },
];

export const SettingsAndQaView: React.FC<SettingsAndQaViewProps> = ({
  activeModel,
  onChangeModel,
  autosaveEnabled,
  onToggleAutosave,
  pronunciationRules,
  onChangeRules,
  activeCharacter,
  latestQaReport,
  providerStatuses,
  onRefreshProviders,
}) => {
  const [newTerm, setNewTerm] = useState('');
  const [newSpoken, setNewSpoken] = useState('');
  const [suiteResults, setSuiteResults] = useState<QaSuiteRunResult[]>([]);
  const [isRunningSuite, setIsRunningSuite] = useState(false);

  const addRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTerm.trim() || !newSpoken.trim()) return;
    onChangeRules([
      ...pronunciationRules,
      {
        id: `rule_${Date.now()}`,
        term: newTerm.trim(),
        spokenAs: newSpoken.trim(),
        caseSensitive: true,
        enabled: true,
      },
    ]);
    setNewTerm('');
    setNewSpoken('');
  };

  const runAutomatedQaSuite = async () => {
    setIsRunningSuite(true);
    const initial: QaSuiteRunResult[] = QA_SCENARIOS.map((s) => ({
      id: s.id,
      label: s.label,
      status: 'pending',
      detail: 'Queued',
    }));
    setSuiteResults(initial);

    const updateOne = (id: string, patch: Partial<QaSuiteRunResult>) => {
      setSuiteResults((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    };

    for (const scenario of QA_SCENARIOS) {
      updateOne(scenario.id, { status: 'running', detail: 'Synthesizing & evaluating telemetry...' });
      try {
        const style = compileSpeechMetadataStyle(
          activeCharacter.identity,
          { primary: scenario.emotion, blendWeight: 0, intensity: 0.5 },
          scenario.physical,
          scenario.context,
          activeCharacter.defaultPerformance
        );

        const { data } = await safeFetchJson<any>('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: scenario.text,
            style,
            voiceId: activeCharacter.identity.voiceId,
            model: activeModel,
            languageCode: activeCharacter.identity.languageCode,
          }),
        });

        const buf = await audioEngine.decodeBase64Audio(data.audioBase64);
        const qa = evaluateAudioAndScriptQa(
          buf,
          scenario.text,
          data.cleanTranscript || scenario.text,
          data.strippedUnsupportedTags || []
        );
        const wavBlob = await audioEngine.renderWavWithEffects(buf, {
          ...activeCharacter.acousticOverrides,
          ...((await import('../data/acoustics')).DEFAULT_ACOUSTIC_SETTINGS),
        });

        const failedCheck = qa.checks.find((c) => c.severity === 'fail');
        updateOne(scenario.id, {
          status: failedCheck || wavBlob.size < 1000 ? 'failed' : 'passed',
          detail: `${qa.durationSeconds}s · ${qa.estimatedWordsPerMinute} WPM · Peak ${qa.peakDb} dBFS · WAV ${(wavBlob.size / 1024).toFixed(1)} KB`,
        });
      } catch (err: any) {
        updateOne(scenario.id, {
          status: 'failed',
          detail: err.message || 'Verification failed',
        });
      }
    }

    setIsRunningSuite(false);
  };

  return (
    <div className="flex-1 flex flex-col gap-5 overflow-y-auto p-4">
      <div className="border-b border-[#22262e] pb-3">
        <h2 className="font-display text-base font-semibold text-white">
          Multi-Provider Audio Setup, Speech Settings &amp; QA Suite
        </h2>
        <p className="text-xs text-[#8891a0] mt-0.5">
          Check live API provider connections, follow the beginner key setup guide for Sound Effects &amp; Ambience, manage custom pronunciations, and run voice QA.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Provider Connections & Beginner API Key Guide + Model Settings */}
        <div className="xl:col-span-6 space-y-4">
          <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#c89b3c]">
                <KeyRound className="w-3.5 h-3.5" />
                <span>AI Audio Provider Status &amp; Beginner Key Guide</span>
              </div>
              <button
                onClick={onRefreshProviders}
                className="h-6 px-2 text-[10px] font-mono rounded-xs border border-[#2b3240] bg-[#161a22] text-[#c5ccd8] hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Re-Check Keys</span>
              </button>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="p-2 bg-[#0c0e12] border border-[#202631] rounded-xs flex items-center justify-between">
                <div>
                  <div className="font-medium text-white">1. Google Gemini (Scene Director &amp; Character TTS)</div>
                  <div className="text-[10px] text-[#848d9c]">Secret name: GEMINI_API_KEY (injected automatically in AI Studio)</div>
                </div>
                <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs ${providerStatuses?.geminiTts.configured ? 'bg-[#101c16] text-[#7bc49d] border border-[#2b4c3b]' : 'bg-[#231414] text-[#df7b7b] border border-[#5b2a2a]'}`}>
                  {providerStatuses?.geminiTts.configured ? 'ACTIVE' : 'NOT SET'}
                </span>
              </div>

              <div className="p-2 bg-[#0c0e12] border border-[#202631] rounded-xs flex items-center justify-between">
                <div>
                  <div className="font-medium text-white">2. ElevenLabs Sound Effects API (Realistic Foley)</div>
                  <div className="text-[10px] text-[#848d9c]">Secret name: ELEVENLABS_API_KEY · Footsteps, doors, cloth, devices</div>
                </div>
                <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs ${providerStatuses?.elevenlabsSfx.configured ? 'bg-[#101c16] text-[#7bc49d] border border-[#2b4c3b]' : 'bg-[#1e1711] text-[#dfb471] border border-[#4d3920]'}`}>
                  {providerStatuses?.elevenlabsSfx.configured ? 'ACTIVE' : 'OPTIONAL KEY'}
                </span>
              </div>

              <div className="p-2 bg-[#0c0e12] border border-[#202631] rounded-xs flex items-center justify-between">
                <div>
                  <div className="font-medium text-white">3. Stability AI Stable Audio (Room Ambience &amp; Drones)</div>
                  <div className="text-[10px] text-[#848d9c]">Secret name: STABILITY_API_KEY · Long HVAC, tunnels, anomalous beds</div>
                </div>
                <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs ${providerStatuses?.stableAudio.configured ? 'bg-[#101c16] text-[#7bc49d] border border-[#2b4c3b]' : 'bg-[#1e1711] text-[#dfb471] border border-[#4d3920]'}`}>
                  {providerStatuses?.stableAudio.configured ? 'ACTIVE' : 'OPTIONAL KEY'}
                </span>
              </div>
            </div>

            <div className="p-3 bg-[#0c0e12] border border-[#242a35] rounded-xs text-[11px] text-[#a9b2c1] space-y-1.5 leading-relaxed">
              <div className="font-semibold text-white">New to API Keys? How to add them safely in 3 steps:</div>
              <ol className="list-decimal list-inside space-y-1">
                <li><strong>ElevenLabs Key:</strong> Sign in at elevenlabs.io → click your profile icon (bottom-left) → <em>API Keys</em> → <em>Create API Key</em> → copy the key starting with <code className="text-[#c89b3c]">sk_...</code>.</li>
                <li><strong>Stability AI Key:</strong> Sign in at platform.stability.ai → click your account avatar (top-right) → <em>API Keys</em> → copy your <code className="text-[#c89b3c]">sk-...</code> key.</li>
                <li><strong>Add to AI Studio Secrets:</strong> Open the <strong>Settings → Secrets</strong> panel here in AI Studio, add <code className="text-white">ELEVENLABS_API_KEY</code> and/or <code className="text-white">STABILITY_API_KEY</code>, save, and click <strong>Re-Check Keys</strong> above. Never paste keys into chat or client code.</li>
              </ol>
            </div>
          </div>

          <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#8d96a5]">
              Speech Synthesis Model
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={() => onChangeModel('gemini-3.8-flash-tts')}
                className={`p-3 rounded-sm border text-left cursor-pointer ${
                  activeModel === 'gemini-3.8-flash-tts'
                    ? 'bg-[#171d27] border-[#c89b3c]'
                    : 'bg-[#0d0f13] border-[#252a34] hover:border-[#374050]'
                }`}
              >
                <div className="text-xs font-medium text-white">gemini-3.8-flash-tts</div>
                <div className="text-[11px] text-[#8d96a5] mt-1">
                  Flagship vocal realism, native breath/sigh/pause cues, and multi-emotion nuance.
                </div>
              </button>
              <button
                onClick={() => onChangeModel('gemini-3.8-flash-lite-tts')}
                className={`p-3 rounded-sm border text-left cursor-pointer ${
                  activeModel === 'gemini-3.8-flash-lite-tts'
                    ? 'bg-[#171d27] border-[#c89b3c]'
                    : 'bg-[#0d0f13] border-[#252a34] hover:border-[#374050]'
                }`}
              >
                <div className="text-xs font-medium text-white">gemini-3.8-flash-lite-tts</div>
                <div className="text-[11px] text-[#8d96a5] mt-1">
                  Faster low-latency auditions. Inline breath tags are cleanly normalized to punctuation.
                </div>
              </button>
            </div>

            <label className="flex items-center justify-between pt-2 border-t border-[#1e222b] text-xs text-[#ccd2dc] cursor-pointer">
              <span>Autosave active project, timeline &amp; assets to IndexedDB</span>
              <input
                type="checkbox"
                checked={autosaveEnabled}
                onChange={(e) => onToggleAutosave(e.target.checked)}
                className="accent-[#c89b3c]"
              />
            </label>
          </div>

          {/* Pronunciation Dictionary */}
          <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#8d96a5]">
              Pronunciation Lexicon ({pronunciationRules.length} Rules)
            </h3>
            <form onSubmit={addRule} className="flex items-center gap-2">
              <input
                type="text"
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                placeholder="Term (e.g. Keter)"
                className="flex-1 h-8 px-2.5 bg-[#0b0c0e] border border-[#262b35] rounded-xs text-xs text-white"
              />
              <input
                type="text"
                value={newSpoken}
                onChange={(e) => setNewSpoken(e.target.value)}
                placeholder="Spoken phonetic (e.g. Keh-ter)"
                className="flex-1 h-8 px-2.5 bg-[#0b0c0e] border border-[#262b35] rounded-xs text-xs text-white"
              />
              <button
                type="submit"
                className="h-8 px-3 bg-[#c89b3c] text-[#0b0c0e] text-xs font-semibold rounded-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>

            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {pronunciationRules.map((r) => (
                <div
                  key={r.id}
                  className="px-2.5 py-1.5 bg-[#0c0e12] border border-[#212630] rounded-xs flex items-center justify-between gap-2 text-xs"
                >
                  <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={(e) =>
                        onChangeRules(
                          pronunciationRules.map((item) =>
                            item.id === r.id ? { ...item, enabled: e.target.checked } : item
                          )
                        )
                      }
                      className="accent-[#5d87b8]"
                    />
                    <span className="font-mono text-white">{r.term}</span>
                    <span className="text-[#6d7583]">→</span>
                    <span className="font-mono text-[#c89b3c] truncate">{r.spokenAs}</span>
                  </label>
                  <button
                    onClick={() => onChangeRules(pronunciationRules.filter((item) => item.id !== r.id))}
                    className="p-1 text-[#737c8c] hover:text-[#e07a7a] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Real Telemetry QA & 8-Condition Verification Suite */}
        <div className="xl:col-span-6 space-y-4">
          {latestQaReport && (
            <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-2.5">
              <div className="text-xs font-mono uppercase tracking-wider text-[#8d96a5]">
                Latest Synthesized Take Diagnostics
              </div>
              <div className="space-y-1.5">
                {latestQaReport.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className="p-2 bg-[#0c0e12] border border-[#20252f] rounded-xs flex items-start gap-2 text-xs"
                  >
                    {chk.severity === 'fail' ? (
                      <XCircle className="w-4 h-4 text-[#df7b7b] shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#7bc49d] shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="text-white font-medium">{chk.label}</div>
                      <div className="text-[11px] text-[#8d96a5]">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                  <FlaskConical className="w-4 h-4 text-[#c89b3c]" />
                  <span>Realistic Voice Performance QA Suite (8 Conditions)</span>
                </div>
                <p className="text-[11px] text-[#8891a0] mt-0.5">
                  Synthesizes live audio on <strong className="text-[#eceef2]">{activeCharacter.name}</strong> across 8 performance scenarios and validates PCM signal headroom &amp; WAV render parity.
                </p>
              </div>
              <button
                onClick={runAutomatedQaSuite}
                disabled={isRunningSuite}
                className="h-8 px-3 bg-[#c89b3c] hover:bg-[#d8aa4a] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs rounded-xs cursor-pointer"
              >
                {isRunningSuite ? 'Running Live Suite...' : 'Run 8-Condition QA Suite'}
              </button>
            </div>

            {suiteResults.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {suiteResults.map((r) => (
                  <div
                    key={r.id}
                    className="p-2 bg-[#0c0e12] border border-[#20252f] rounded-xs flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-white font-medium truncate">{r.label}</div>
                      <div className="font-mono text-[10px] text-[#8891a0] truncate tabular-nums">
                        {r.detail}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs uppercase shrink-0 ${
                        r.status === 'passed'
                          ? 'bg-[#101c16] text-[#7bc49d] border border-[#2b4c3b]'
                          : r.status === 'failed'
                          ? 'bg-[#1e1111] text-[#df7b7b] border border-[#5a2b2b]'
                          : r.status === 'running'
                          ? 'bg-[#1d1911] text-[#c89b3c] border border-[#4a3a1e]'
                          : 'bg-[#15181f] text-[#737c8c] border border-[#242934]'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
