import React, { useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  KeyRound,
  Layers,
  Loader2,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  MultitrackTrackType,
  ProviderStatusMap,
  SoundAsset,
  SoundAssetCategory,
} from '../types/voice';
import { audioEngine } from '../utils/audioEngine';
import { storage, hashAssetPrompt } from '../utils/storage';
import { safeFetchJson } from '../utils/safeFetch';

interface SoundDesignLabViewProps {
  providerStatuses: ProviderStatusMap | null;
  onSaveSoundAsset: (asset: SoundAsset) => Promise<void>;
  onSendAssetToTrack: (asset: SoundAsset, trackId: Exclude<MultitrackTrackType, 'master_bus'>) => void;
  onGoToSettings: () => void;
}

const SOUND_TEMPLATES: Array<{
  label: string;
  provider: 'elevenlabs_sfx' | 'stable_audio';
  category: SoundAssetCategory;
  durationSec: number;
  loop: boolean;
  prompt: string;
}> = [
  {
    label: 'Heavy Containment Door Seal',
    provider: 'elevenlabs_sfx',
    category: 'mechanical_sounds',
    durationSec: 4.5,
    loop: false,
    prompt:
      'Heavy steel containment bulkhead door sliding shut and locking with deep pneumatic hiss and metallic clunk inside an underground concrete corridor, close microphone recording, natural echo. Isolated sound effect, no music, no dialogue.',
  },
  {
    label: 'Concrete Footsteps (Boots)',
    provider: 'elevenlabs_sfx',
    category: 'foley_physical',
    durationSec: 6.0,
    loop: false,
    prompt:
      'Slow deliberate tactical boots walking on damp smooth concrete floor in an empty underground hallway, subtle tactical gear rustle, realistic room reflections. Isolated Foley recording, no music, no dialogue.',
  },
  {
    label: 'Portable Cassette Recorder Handling',
    provider: 'elevenlabs_sfx',
    category: 'recording_device',
    durationSec: 3.0,
    loop: false,
    prompt:
      'Close-up handheld plastic portable cassette recorder picked up from wooden desk, crisp tactile plastic mechanical play button latch engagement and subtle hand friction against microphone grille. Isolated sound effect, no music.',
  },
  {
    label: 'Clothing Movement & Paper Rustle',
    provider: 'elevenlabs_sfx',
    category: 'foley_physical',
    durationSec: 4.0,
    loop: false,
    prompt:
      'Quiet heavy cotton lab coat fabric shifting slightly followed by two crisp archival paper pages turning gently near a tabletop condenser microphone. Isolated Foley recording, no speech, no music.',
  },
  {
    label: 'Facility Sub-Level Ventilation Ambience',
    provider: 'stable_audio',
    category: 'environmental_ambience',
    durationSec: 25,
    loop: true,
    prompt:
      'Continuous low industrial underground concrete research facility ventilation airflow, distant muffled mechanical HVAC rumble and subtle fluorescent transformer hum in an empty hallway. Seamless environmental room tone, no music, no dialogue.',
  },
  {
    label: 'Subtle Anomalous Spatial Vibration',
    provider: 'stable_audio',
    category: 'anomalous_ambience',
    durationSec: 22,
    loop: true,
    prompt:
      'Very subtle unsettling subterranean acoustic pressure resonance and distant metallic creaking harmonics inside concrete architecture, dark atmospheric non-musical soundscape. Isolated environmental texture, no synth melody.',
  },
];

export const SoundDesignLabView: React.FC<SoundDesignLabViewProps> = ({
  providerStatuses,
  onSaveSoundAsset,
  onSendAssetToTrack,
  onGoToSettings,
}) => {
  const [provider, setProvider] = useState<'elevenlabs_sfx' | 'stable_audio'>('elevenlabs_sfx');
  const [category, setCategory] = useState<SoundAssetCategory>('foley_physical');
  const [assetName, setAssetName] = useState('Concrete Corridor Footsteps');
  const [shortCue, setShortCue] = useState('heavy tactical boots walking down damp concrete hallway');
  const [prompt, setPrompt] = useState(SOUND_TEMPLATES[1].prompt);
  const [durationSec, setDurationSec] = useState(5.0);
  const [promptInfluence, setPromptInfluence] = useState(0.5);
  const [loop, setLoop] = useState(false);
  const [elevenModel, setElevenModel] = useState<'eleven_text_to_sound_v3' | 'eleven_text_to_sound_v2'>('eleven_text_to_sound_v3');
  const [stableModel, setStableModel] = useState<'stable-audio-3' | 'stable-audio-2'>('stable-audio-3');
  const [targetTrack, setTargetTrack] = useState<Exclude<MultitrackTrackType, 'master_bus'>>('foley_physical');

  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestAsset, setLatestAsset] = useState<SoundAsset | null>(null);
  const [latestBuffer, setLatestBuffer] = useState<AudioBuffer | null>(null);

  const isSelectedConfigured =
    provider === 'elevenlabs_sfx'
      ? Boolean(providerStatuses?.elevenlabsSfx.configured)
      : Boolean(providerStatuses?.stableAudio.configured);

  const handleEnhancePrompt = async () => {
    if (!shortCue.trim()) return;
    setIsEnhancing(true);
    setErrorMsg(null);
    try {
      const { data } = await safeFetchJson<any>('/api/audio/enhance-sfx-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shortCue,
          category,
          targetDurationSec: durationSec,
        }),
      });
      if (data.detailedPrompt) setPrompt(data.detailedPrompt);
      if (data.recommendedProvider === 'elevenlabs_sfx' || data.recommendedProvider === 'stable_audio') {
        setProvider(data.recommendedProvider);
      }
      if (typeof data.recommendedDurationSec === 'number') {
        setDurationSec(Math.min(180, Math.max(1, data.recommendedDurationSec)));
      }
      setStatusMsg(data.rationale || 'Expanded cue into photorealistic Foley prompt.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Prompt enhancement failed.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleGenerateSfx = async () => {
    if (!prompt.trim()) return;
    setIsGenerating(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      // Check cache first
      const cached = await storage.findCachedSoundAsset(provider, prompt, durationSec);
      if (cached) {
        const ab = await storage.getAudioArrayBuffer(cached.audioBlobKey);
        if (ab) {
          const decoded = await audioEngine.decodeArrayBuffer(ab);
          setLatestAsset(cached);
          setLatestBuffer(decoded);
          setStatusMsg(`Loaded cached ${cached.sourceFormat} asset from your local library (0 API credits used).`);
          setIsGenerating(false);
          return;
        }
      }

      const { data } = await safeFetchJson<any>('/api/audio/sfx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          prompt,
          durationSeconds: durationSec,
          promptInfluence,
          loop,
          modelId: provider === 'elevenlabs_sfx' ? elevenModel : stableModel,
          preferredQuality: '48000',
        }),
      });

      const blobKey = `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await storage.saveBase64AudioAsBlob(blobKey, data.audioBase64, data.mimeType || 'audio/wav');
      const ab = await storage.getAudioArrayBuffer(blobKey);
      if (!ab) throw new Error('Could not persist generated sound asset.');
      const decoded = await audioEngine.decodeArrayBuffer(ab);

      const newAsset: SoundAsset = {
        id: `asset_${Date.now()}`,
        name: assetName.trim() || shortCue.slice(0, 38) || 'Generated Sound Asset',
        category,
        prompt,
        provider,
        modelUsed: data.modelUsed || (provider === 'elevenlabs_sfx' ? elevenModel : stableModel),
        sourceFormat: data.sourceFormat || `${decoded.sampleRate} Hz`,
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        duration: decoded.duration,
        audioBlobKey: blobKey,
        favorite: false,
        loopable: loop,
        isImported: false,
        promptHash: hashAssetPrompt(provider, prompt, durationSec),
        tags: [category, provider],
        createdAt: Date.now(),
      };

      await onSaveSoundAsset(newAsset);
      setLatestAsset(newAsset);
      setLatestBuffer(decoded);
      setStatusMsg(`Generated & saved ${newAsset.sourceFormat} (${decoded.duration.toFixed(2)}s).`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Sound generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <AudioLines className="w-4 h-4 text-[#c89b3c]" />
            <h2 className="font-display text-base font-semibold text-white">
              AI Foley, Ambience &amp; Sound Design Workbench
            </h2>
          </div>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Generates realistic microphone-grade Foley &amp; continuous facility atmospheres via ElevenLabs Sound Effects and Stability AI Stable Audio. Never replaces physical audio with oscillator tones.
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span
            className={`px-2 py-1 rounded-xs border ${
              providerStatuses?.elevenlabsSfx.configured
                ? 'bg-[#101c16] border-[#2b4c3b] text-[#7bc49d]'
                : 'bg-[#1e1711] border-[#4d3920] text-[#dfb471]'
            }`}
          >
            ElevenLabs SFX: {providerStatuses?.elevenlabsSfx.configured ? 'CONNECTED' : 'KEY NEEDED'}
          </span>
          <span
            className={`px-2 py-1 rounded-xs border ${
              providerStatuses?.stableAudio.configured
                ? 'bg-[#101c16] border-[#2b4c3b] text-[#7bc49d]'
                : 'bg-[#1e1711] border-[#4d3920] text-[#dfb471]'
            }`}
          >
            Stable Audio: {providerStatuses?.stableAudio.configured ? 'CONNECTED' : 'KEY NEEDED'}
          </span>
        </div>
      </div>

      {!isSelectedConfigured && (
        <div className="p-3.5 bg-[#1b1610] border border-[#4f3d21] rounded-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#ebd096] max-w-3xl">
            <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-[#c89b3c]" />
            <div>
              <div className="font-medium text-white">
                {provider === 'elevenlabs_sfx' ? 'ELEVENLABS_API_KEY' : 'STABILITY_API_KEY'} is not set in AI Studio Secrets yet
              </div>
              <p className="text-[#c8b282] mt-0.5">
                Vocalis does not fake API calls or replace real sound effects with fake oscillators. Add your key in AI Studio <strong>Settings → Secrets</strong> (or import local .wav/.mp3 Foley files inside Asset Library).
              </p>
            </div>
          </div>
          <button
            onClick={onGoToSettings}
            className="h-8 px-3 rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] text-[#0b0c0e] font-semibold text-xs cursor-pointer shrink-0"
          >
            Open Beginner Key Guide
          </button>
        </div>
      )}

      {/* Quick Photorealistic Sound Templates */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
          Film-Grade Foley &amp; Ambience Templates
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SOUND_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              onClick={() => {
                setProvider(tpl.provider);
                setCategory(tpl.category);
                setAssetName(tpl.label);
                setPrompt(tpl.prompt);
                setDurationSec(tpl.durationSec);
                setLoop(tpl.loop);
                setTargetTrack(
                  tpl.category === 'environmental_ambience'
                    ? 'environmental_ambience'
                    : tpl.category === 'anomalous_ambience'
                    ? 'anomalous_textures'
                    : tpl.category === 'mechanical_sounds'
                    ? 'mechanical_sounds'
                    : 'foley_physical'
                );
              }}
              className="h-7 px-2.5 text-[11px] rounded-xs border border-[#262c38] bg-[#13171e] text-[#c7ceda] hover:text-white hover:border-[#3e485c] cursor-pointer"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3">
          {/* AI Prompt Expander */}
          <div className="p-2.5 bg-[#0c0e12] border border-[#202631] rounded-xs space-y-2">
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#8eb6e6]">
              Step 1 · Expand Sparse Cue via Gemini Scene Intelligence
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={shortCue}
                onChange={(e) => setShortCue(e.target.value)}
                placeholder="e.g. door creaks open slowly in concrete basement"
                className="flex-1 h-8 px-2.5 text-xs bg-[#141820] border border-[#28303e] rounded-xs text-white"
              />
              <button
                onClick={handleEnhancePrompt}
                disabled={isEnhancing || !shortCue.trim()}
                className="h-8 px-3 rounded-xs bg-[#1d2738] hover:bg-[#26344a] border border-[#344663] text-[#d5e4f8] text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {isEnhancing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5 text-[#8eb6e6]" />
                )}
                <span>Expand Foley Prompt</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">Asset Label</label>
              <input
                type="text"
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">Asset Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SoundAssetCategory)}
                className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
              >
                <option value="foley_physical">Foley &amp; Physical Movement</option>
                <option value="environmental_ambience">Environmental Room Ambience</option>
                <option value="mechanical_sounds">Mechanical &amp; Doors</option>
                <option value="recording_device">Recording Device Handling</option>
                <option value="electronic_interference">Electronic Interference</option>
                <option value="anomalous_ambience">Anomalous Atmospheric Texture</option>
                <option value="cinematic_texture">Cinematic Soundscape</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#9aa3b2] mb-1">
              Step 2 · Photorealistic Generation Prompt
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full p-2.5 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-[#eceef2] leading-relaxed"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-[#231414] border border-[#5b2a2a] rounded-xs text-xs text-[#eeb2b2] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="p-2.5 bg-[#101c16] border border-[#2b4c3b] rounded-xs text-xs text-[#91d4b0]">
              {statusMsg}
            </div>
          )}
        </div>

        {/* Provider Parameters & Audition */}
        <div className="xl:col-span-5 bg-[#111419] border border-[#22262e] rounded-sm p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">Sound Generation Provider</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    setProvider('elevenlabs_sfx');
                    if (durationSec > 30) setDurationSec(10);
                  }}
                  className={`p-2.5 rounded-xs border text-left cursor-pointer ${
                    provider === 'elevenlabs_sfx'
                      ? 'bg-[#171d27] border-[#c89b3c] text-white'
                      : 'bg-[#0c0e12] border-[#252a34] text-[#9aa3b2]'
                  }`}
                >
                  <div className="text-xs font-semibold">ElevenLabs SFX</div>
                  <div className="text-[10px] text-[#7f8897] mt-0.5">
                    Discrete Foley, doors, steps (0.5–30s · 48kHz PCM)
                  </div>
                </button>
                <button
                  onClick={() => {
                    setProvider('stable_audio');
                    if (durationSec < 8) setDurationSec(22);
                  }}
                  className={`p-2.5 rounded-xs border text-left cursor-pointer ${
                    provider === 'stable_audio'
                      ? 'bg-[#171d27] border-[#c89b3c] text-white'
                      : 'bg-[#0c0e12] border-[#252a34] text-[#9aa3b2]'
                  }`}
                >
                  <div className="text-xs font-semibold">Stable Audio</div>
                  <div className="text-[10px] text-[#7f8897] mt-0.5">
                    Long ambiences, HVAC, textures (up to 180s WAV)
                  </div>
                </button>
              </div>
            </div>

            {provider === 'elevenlabs_sfx' ? (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] text-[#9aa3b2] mb-1">Model Version</label>
                  <select
                    value={elevenModel}
                    onChange={(e) => setElevenModel(e.target.value as any)}
                    className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                  >
                    <option value="eleven_text_to_sound_v3">eleven_text_to_sound_v3 (Latest)</option>
                    <option value="eleven_text_to_sound_v2">eleven_text_to_sound_v2</option>
                  </select>
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-[#b8c0cd]">Prompt Influence</span>
                    <span className="font-mono text-white tabular-nums">{promptInfluence.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={promptInfluence}
                    onChange={(e) => setPromptInfluence(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Stable Audio Model</label>
                <select
                  value={stableModel}
                  onChange={(e) => setStableModel(e.target.value as any)}
                  className="w-full h-8 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                >
                  <option value="stable-audio-3">stable-audio-3 (Recommended · up to 180s)</option>
                  <option value="stable-audio-2">stable-audio-2 (Classic · up to 180s)</option>
                </select>
              </div>
            )}

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#b8c0cd]">Target Duration</span>
                <span className="font-mono text-white tabular-nums">{durationSec.toFixed(1)} s</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={provider === 'elevenlabs_sfx' ? 30 : 180}
                step={0.5}
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#ccd2dc] cursor-pointer">
              <input
                type="checkbox"
                checked={loop}
                onChange={(e) => setLoop(e.target.checked)}
                className="accent-[#c89b3c]"
              />
              Seamless loopable background audio
            </label>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#1e222b]">
            <button
              onClick={handleGenerateSfx}
              disabled={isGenerating || !prompt.trim()}
              className="h-9 w-full rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating High-Resolution Audio...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate &amp; Save to Asset Library</span>
                </>
              )}
            </button>

            {latestAsset && latestBuffer && (
              <div className="p-2.5 bg-[#0c0e12] border border-[#252c38] rounded-xs space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white font-medium truncate">{latestAsset.name}</span>
                  <span className="font-mono text-[10px] text-[#7bc49d]">
                    {latestAsset.sourceFormat} · {latestBuffer.duration.toFixed(2)}s
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      const ctx = audioEngine.getContext();
                      const src = ctx.createBufferSource();
                      src.buffer = latestBuffer;
                      src.connect(ctx.destination);
                      src.start();
                    }}
                    className="h-7 px-2.5 text-[11px] rounded-xs border border-[#2d3544] bg-[#161a22] text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>Preview Clean</span>
                  </button>
                  <select
                    value={targetTrack}
                    onChange={(e) => setTargetTrack(e.target.value as any)}
                    className="flex-1 h-7 px-1.5 text-[11px] bg-[#141820] border border-[#272d39] rounded-xs text-white"
                  >
                    <option value="foley_physical">04 · Foley</option>
                    <option value="environmental_ambience">05 · Ambience</option>
                    <option value="mechanical_sounds">06 · Mechanical</option>
                    <option value="radio_recording_fx">07 · Recording FX</option>
                    <option value="anomalous_textures">08 · Anomalous</option>
                    <option value="music_optional">09 · Music</option>
                  </select>
                  <button
                    onClick={() => onSendAssetToTrack(latestAsset, targetTrack)}
                    className="h-7 px-2.5 text-[11px] rounded-xs bg-[#212938] hover:bg-[#2a3447] text-white border border-[#3a4861] flex items-center gap-1 cursor-pointer"
                  >
                    <Layers className="w-3 h-3 text-[#5d87b8]" />
                    <span>Add Track</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
