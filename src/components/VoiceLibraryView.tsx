import React, { useMemo, useState } from 'react';
import {
  Check,
  Columns2,
  Play,
  RefreshCw,
  Search,
  Star,
  Volume2,
} from 'lucide-react';
import { VoiceCatalogEntry } from '../types/voice';
import { audioEngine } from '../utils/audioEngine';
import { safeFetchJson } from '../utils/safeFetch';

interface VoiceLibraryViewProps {
  voices: VoiceCatalogEntry[];
  activeVoiceId: string;
  favoriteVoiceIds: string[];
  isLoadingRemote: boolean;
  remoteError: string | null;
  onRefreshRemoteVoices: () => Promise<void>;
  onSelectVoice: (voice: VoiceCatalogEntry) => void;
  onToggleFavorite: (voiceId: string) => void;
  onSendToVoiceForgeRemix: (voice: VoiceCatalogEntry) => void;
}

export const VoiceLibraryView: React.FC<VoiceLibraryViewProps> = ({
  voices,
  activeVoiceId,
  favoriteVoiceIds,
  isLoadingRemote,
  remoteError,
  onRefreshRemoteVoices,
  onSelectVoice,
  onToggleFavorite,
  onSendToVoiceForgeRemix,
}) => {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'prebuilt' | 'library' | 'prompted' | 'favorites'>('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [pitchFilter, setPitchFilter] = useState('all');
  const [ageFilter, setAgeFilter] = useState('all');
  const [weightFilter, setWeightFilter] = useState('all');
  const [resonanceFilter, setResonanceFilter] = useState('all');
  const [textureFilter, setTextureFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [expressivenessFilter, setExpressivenessFilter] = useState('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [auditioningId, setAuditioningId] = useState<string | null>(null);
  const [auditionScript, setAuditionScript] = useState(
    'Sub-level four pressure dropped by three percent at 0200 hours. Keep your radio open.'
  );

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    voices.forEach((v) => set.add(v.languageCode || 'en-US'));
    return Array.from(set).sort();
  }, [voices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return voices.filter((v) => {
      if (sourceFilter === 'favorites' && !favoriteVoiceIds.includes(v.id)) return false;
      if (sourceFilter === 'prebuilt' && v.type !== 'prebuilt') return false;
      if (sourceFilter === 'library' && v.type !== 'library') return false;
      if (sourceFilter === 'prompted' && v.type !== 'prompted') return false;

      if (genderFilter !== 'all' && v.gender !== genderFilter) return false;
      if (pitchFilter !== 'all' && v.pitch !== pitchFilter) return false;
      if (ageFilter !== 'all' && v.perceivedAge !== ageFilter) return false;
      if (weightFilter !== 'all' && v.vocalWeight !== weightFilter) return false;
      if (resonanceFilter !== 'all' && v.resonance !== resonanceFilter) return false;
      if (textureFilter !== 'all' && v.texture !== textureFilter) return false;
      if (languageFilter !== 'all' && v.languageCode !== languageFilter) return false;
      if (expressivenessFilter !== 'all' && v.expressiveness !== expressivenessFilter) return false;

      if (q) {
        const hay = `${v.id} ${v.displayName} ${v.accent} ${v.persona} ${v.context} ${v.description} ${v.suitability.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    voices,
    search,
    sourceFilter,
    favoriteVoiceIds,
    genderFilter,
    pitchFilter,
    ageFilter,
    weightFilter,
    resonanceFilter,
    textureFilter,
    languageFilter,
    expressivenessFilter,
  ]);

  const handleAudition = async (voice: VoiceCatalogEntry) => {
    setAuditioningId(voice.id);
    try {
      if (voice.sampleAudioBase64) {
        const buf = await audioEngine.decodeBase64Audio(voice.sampleAudioBase64);
        await audioEngine.playBuffer(buf, { ...audioEngine.getContext() ? {} as any : {}, bypassDSP: true, volume: 0.9 } as any);
        return;
      }
      const { data } = await safeFetchJson<any>('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: auditionScript,
          voiceId: voice.id,
          model: 'gemini-3.8-flash-lite-tts',
          languageCode: voice.languageCode,
          style: 'Natural candid human voice preview',
        }),
      });
      const buf = await audioEngine.decodeBase64Audio(data.audioBase64);
      const { DEFAULT_ACOUSTIC_SETTINGS } = await import('../data/acoustics');
      await audioEngine.playBuffer(buf, { ...DEFAULT_ACOUSTIC_SETTINGS, bypassDSP: true });
    } catch (err) {
      console.error('Audition error:', err);
    } finally {
      setAuditioningId(null);
    }
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 3 ? [...prev.slice(1), id] : [...prev, id]
    );
  };

  const compareVoices = voices.filter((v) => compareIds.includes(v.id));

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Gemini Extended Voice Registry ({voices.length} Voices)
          </h2>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Direct provider-backed prebuilt studio voices, Gemini extended voice library, and custom Voice Design identities.
          </p>
        </div>

        <button
          onClick={onRefreshRemoteVoices}
          disabled={isLoadingRemote}
          className="h-8 px-3 rounded-sm border border-[#2d3442] bg-[#161a22] hover:bg-[#1e2430] text-xs text-[#e1e5ed] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRemote ? 'animate-spin' : ''}`} />
          <span>{isLoadingRemote ? 'Syncing Gemini Voices...' : 'Sync Extended Library'}</span>
        </button>
      </div>

      {remoteError && (
        <div className="p-2.5 bg-[#201616] border border-[#522b2b] rounded-sm text-xs text-[#e09393]">
          Extended API Sync Notice: {remoteError}. Showing full built-in studio registry + local custom voices.
        </div>
      )}

      {/* Search & Filter Matrix */}
      <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-52">
            <Search className="w-3.5 h-3.5 text-[#6d7583] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search voice ID, accent, timbre, suitability..."
              className="w-full h-8 pl-8 pr-3 bg-[#0b0c0e] border border-[#262b35] rounded-sm text-xs text-white focus:outline-none focus:border-[#5d87b8]"
            />
          </div>

          <div className="flex items-center gap-1">
            {(['all', 'prebuilt', 'library', 'prompted', 'favorites'] as const).map((src) => (
              <button
                key={src}
                onClick={() => setSourceFilter(src)}
                className={`h-8 px-2.5 text-[11px] capitalize rounded-xs border cursor-pointer ${
                  sourceFilter === src
                    ? 'bg-[#202631] border-[#3d4758] text-white font-medium'
                    : 'bg-[#15181f] border-[#232832] text-[#8891a0] hover:text-white'
                }`}
              >
                {src === 'library' ? 'Extended' : src === 'prompted' ? 'Custom' : src}
              </button>
            ))}
          </div>
        </div>

        {/* Detailed Multi-Attribute Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
          <select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Gender: All</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="neutral">Neutral</option>
          </select>
          <select value={pitchFilter} onChange={(e) => setPitchFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Pitch: All</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <select value={ageFilter} onChange={(e) => setAgeFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Age: All</option>
            <option value="young_adult">Young Adult</option>
            <option value="adult">Adult</option>
            <option value="middle_aged">Middle-Aged</option>
            <option value="mature">Mature</option>
          </select>
          <select value={weightFilter} onChange={(e) => setWeightFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Weight: All</option>
            <option value="light">Light</option>
            <option value="medium">Medium</option>
            <option value="heavy">Heavy</option>
          </select>
          <select value={resonanceFilter} onChange={(e) => setResonanceFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Resonance: All</option>
            <option value="sub_bass">Sub-Bass</option>
            <option value="chest">Chest</option>
            <option value="balanced">Balanced</option>
            <option value="head">Head</option>
          </select>
          <select value={textureFilter} onChange={(e) => setTextureFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Texture: All</option>
            <option value="clear">Clear</option>
            <option value="smooth">Smooth</option>
            <option value="dry">Dry</option>
            <option value="gravelly">Gravelly</option>
            <option value="breathy">Breathy</option>
          </select>
          <select value={languageFilter} onChange={(e) => setLanguageFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Lang: All</option>
            {availableLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          <select value={expressivenessFilter} onChange={(e) => setExpressivenessFilter(e.target.value)} className="h-7 px-1.5 text-[11px] bg-[#0d0f13] border border-[#252a34] rounded-xs text-[#ccd2dc]">
            <option value="all">Expr: All</option>
            <option value="restrained">Restrained</option>
            <option value="moderate">Moderate</option>
            <option value="dynamic">Dynamic</option>
          </select>
        </div>

        {/* Audition Sample Line */}
        <div className="flex items-center gap-2 pt-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#737c8c] shrink-0">
            Audition Line:
          </span>
          <input
            type="text"
            value={auditionScript}
            onChange={(e) => setAuditionScript(e.target.value)}
            className="flex-1 h-7 px-2.5 bg-[#0b0c0e] border border-[#232832] rounded-xs text-xs text-[#d8dde6] focus:outline-none focus:border-[#5d87b8]"
          />
        </div>
      </div>

      {/* Side-by-Side Comparison Deck */}
      {compareVoices.length > 0 && (
        <div className="bg-[#12161d] border border-[#323d4f] rounded-sm p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Columns2 className="w-3.5 h-3.5 text-[#5d87b8]" />
              <span>Voice Comparison Rack ({compareVoices.length}/3)</span>
            </div>
            <button
              onClick={() => setCompareIds([])}
              className="text-[11px] text-[#8d96a5] hover:text-white cursor-pointer"
            >
              Clear Comparison
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {compareVoices.map((cv) => (
              <div key={cv.id} className="p-2.5 bg-[#0d0f14] border border-[#252b36] rounded-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">{cv.displayName}</span>
                  <span className="font-mono text-[10px] text-[#8d96a5]">{cv.languageCode}</span>
                </div>
                <p className="text-[11px] text-[#98a1b0] line-clamp-2">{cv.description}</p>
                <div className="text-[10px] font-mono text-[#768090]">
                  {cv.gender} · {cv.pitch} · {cv.texture} · {cv.accent}
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    onClick={() => handleAudition(cv)}
                    disabled={auditioningId === cv.id}
                    className="flex-1 h-7 text-[11px] bg-[#1a202c] hover:bg-[#232b3b] border border-[#303a4c] text-white rounded-xs flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>{auditioningId === cv.id ? 'Synthesizing...' : 'Audition'}</span>
                  </button>
                  <button
                    onClick={() => onSelectVoice(cv)}
                    className="h-7 px-2.5 text-[11px] bg-[#c89b3c] text-[#0b0c0e] font-medium rounded-xs cursor-pointer"
                  >
                    Use
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Voice Cards Grid (Paginated cleanly to first 120 matches to stay responsive with 1,000+ voices) */}
      <div className="text-[11px] font-mono text-[#768090]">
        Showing {Math.min(120, filtered.length)} of {filtered.length} matching voices
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {filtered.slice(0, 120).map((voice) => {
          const isSelected = voice.id === activeVoiceId;
          const isFav = favoriteVoiceIds.includes(voice.id);
          const isComparing = compareIds.includes(voice.id);

          return (
            <div
              key={voice.id}
              className={`p-3 rounded-sm border transition-colors flex flex-col justify-between gap-2.5 ${
                isSelected
                  ? 'bg-[#171d27] border-[#c89b3c]'
                  : 'bg-[#111419] border-[#22262e] hover:border-[#343b48]'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-medium text-white truncate">
                        {voice.displayName}
                      </span>
                      <span className="font-mono text-[10px] px-1 py-0.2 rounded-xs bg-[#181c24] border border-[#29303d] text-[#9aa3b2] uppercase">
                        {voice.type}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#768090] truncate">
                      {voice.id} · {voice.languageCode} · {voice.accent}
                    </div>
                  </div>

                  <button
                    onClick={() => onToggleFavorite(voice.id)}
                    aria-label="Toggle favorite"
                    className={`p-1 rounded-xs cursor-pointer ${
                      isFav ? 'text-[#c89b3c]' : 'text-[#555e6e] hover:text-[#a2abbb]'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                  </button>
                </div>

                <p className="text-xs text-[#a4adb9] leading-snug line-clamp-2">
                  {voice.description || `${voice.persona} (${voice.context})`}
                </p>

                <div className="flex flex-wrap gap-1 text-[10px] font-mono text-[#828b9a]">
                  <span className="px-1.5 py-0.5 bg-[#0d0f13] border border-[#1f242d] rounded-xs">
                    {voice.gender}
                  </span>
                  <span className="px-1.5 py-0.5 bg-[#0d0f13] border border-[#1f242d] rounded-xs">
                    pitch: {voice.pitch}
                  </span>
                  <span className="px-1.5 py-0.5 bg-[#0d0f13] border border-[#1f242d] rounded-xs">
                    {voice.texture}
                  </span>
                  <span className="px-1.5 py-0.5 bg-[#0d0f13] border border-[#1f242d] rounded-xs">
                    {voice.resonance}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 pt-1 border-t border-[#1c2028]">
                <button
                  onClick={() => handleAudition(voice)}
                  disabled={auditioningId === voice.id}
                  className="h-7 px-2.5 text-[11px] rounded-xs border border-[#2a313e] bg-[#161a22] hover:bg-[#1f2531] text-[#d5dae3] flex items-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>{auditioningId === voice.id ? '...' : 'Preview'}</span>
                </button>
                <button
                  onClick={() => toggleCompare(voice.id)}
                  className={`h-7 px-2 text-[11px] rounded-xs border cursor-pointer ${
                    isComparing
                      ? 'bg-[#212b3a] border-[#5d87b8] text-[#98c0f0]'
                      : 'bg-[#161a22] border-[#2a313e] text-[#8d96a5] hover:text-white'
                  }`}
                >
                  Compare
                </button>
                <button
                  onClick={() => onSendToVoiceForgeRemix(voice)}
                  className="h-7 px-2 text-[11px] rounded-xs border border-[#2a313e] bg-[#161a22] hover:bg-[#1f2531] text-[#8d96a5] hover:text-white cursor-pointer"
                >
                  Remix
                </button>
                <button
                  onClick={() => onSelectVoice(voice)}
                  className={`ml-auto h-7 px-2.5 text-[11px] font-medium rounded-xs flex items-center gap-1 cursor-pointer ${
                    isSelected
                      ? 'bg-[#c89b3c] text-[#0b0c0e]'
                      : 'bg-[#212733] hover:bg-[#2c3444] text-white border border-[#353f52]'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3" />}
                  <span>{isSelected ? 'Active' : 'Select'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
