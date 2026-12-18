import React, { useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  ChevronRight,
  Download,
  Layers,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  AUDIO_MIXER_SFX,
  VOCAL_EXPRESSIONS,
  isExpressionSupportedOnModel,
} from '../data/expressions';
import {
  MultitrackTrackType,
  SoundAsset,
  SoundAssetCategory,
  TtsModelId,
} from '../types/voice';
import { audioEngine } from '../utils/audioEngine';
import { storage } from '../utils/storage';

interface SoundLibraryViewProps {
  activeModel: TtsModelId;
  soundAssets: SoundAsset[];
  onImportAudioFile: (file: File, category: SoundAssetCategory) => Promise<void>;
  onToggleFavoriteAsset: (assetId: string) => Promise<void>;
  onDeleteAsset: (asset: SoundAsset) => Promise<void>;
  onRenameAsset: (assetId: string, name: string) => Promise<void>;
  onSendAssetToTrack: (
    asset: SoundAsset,
    trackId: Exclude<MultitrackTrackType, 'master_bus'>
  ) => void;
  onInsertIntoScript: (token: string) => void;
  onOpenSoundLab: () => void;
}

const CATEGORY_LABELS: Array<{ id: SoundAssetCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Categories' },
  { id: 'foley_physical', label: 'Foley & Physical' },
  { id: 'environmental_ambience', label: 'Room Ambience' },
  { id: 'mechanical_sounds', label: 'Mechanical & Doors' },
  { id: 'recording_device', label: 'Recording Devices' },
  { id: 'electronic_interference', label: 'Electronic Interference' },
  { id: 'anomalous_ambience', label: 'Anomalous Textures' },
  { id: 'cinematic_texture', label: 'Cinematic Soundscape' },
];

export const SoundLibraryView: React.FC<SoundLibraryViewProps> = ({
  activeModel,
  soundAssets,
  onImportAudioFile,
  onToggleFavoriteAsset,
  onDeleteAsset,
  onRenameAsset,
  onSendAssetToTrack,
  onInsertIntoScript,
  onOpenSoundLab,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<SoundAssetCategory | 'all'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [importCategory, setImportCategory] = useState<SoundAssetCategory>('foley_physical');
  const [targetTrack, setTargetTrack] =
    useState<Exclude<MultitrackTrackType, 'master_bus'>>('foley_physical');
  const [showDspReference, setShowDspReference] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return soundAssets.filter((a) => {
      if (favoritesOnly && !a.favorite) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.prompt.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [soundAssets, favoritesOnly, categoryFilter, search]);

  const previewAsset = async (asset: SoundAsset) => {
    const ab = await storage.getAudioArrayBuffer(asset.audioBlobKey);
    if (!ab) return;
    const buf = await audioEngine.decodeArrayBuffer(ab);
    const ctx = audioEngine.getContext();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
  };

  const exportAssetWav = async (asset: SoundAsset) => {
    const ab = await storage.getAudioArrayBuffer(asset.audioBlobKey);
    if (!ab) return;
    const buf = await audioEngine.decodeArrayBuffer(ab);
    const wavBlob = audioEngine.audioBufferToWavBlob(buf, 24);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${asset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col gap-5 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Sound Asset Library, Local Foley Importer &amp; Vocal Cues
          </h2>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Persistent IndexedDB library of generated ElevenLabs/Stable Audio assets and imported WAV/MP3/OGG/FLAC recordings—reused automatically across scenes without duplicate API calls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={importCategory}
            onChange={(e) => setImportCategory(e.target.value as SoundAssetCategory)}
            className="h-8 px-2 text-xs bg-[#111419] border border-[#272c36] rounded-xs text-white"
          >
            {CATEGORY_LABELS.filter((c) => c.id !== 'all').map((c) => (
              <option key={c.id} value={c.id}>
                Import as: {c.label}
              </option>
            ))}
          </select>
          <input
            ref={fileInputRef}
            type="file"
            accept=".wav,.mp3,.ogg,.flac,audio/*"
            multiple
            className="hidden"
            onChange={async (e) => {
              const files = Array.from(e.target.files || []);
              for (const file of files) {
                await onImportAudioFile(file, importCategory);
              }
              e.target.value = '';
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 rounded-xs border border-[#303847] bg-[#171c24] hover:bg-[#202733] text-xs text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#5d87b8]" />
            <span>Import Audio File</span>
          </button>
          <button
            onClick={onOpenSoundLab}
            className="h-8 px-3 rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] text-[#0b0c0e] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Generate AI Foley</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-52">
          <Search className="w-3.5 h-3.5 text-[#6d7685] absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved Foley, ambience, footsteps, doors..."
            className="w-full h-8 pl-8 pr-3 bg-[#111419] border border-[#252a34] rounded-xs text-xs text-white"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as any)}
          className="h-8 px-2.5 bg-[#111419] border border-[#252a34] rounded-xs text-xs text-white"
        >
          {CATEGORY_LABELS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => setFavoritesOnly((v) => !v)}
          className={`h-8 px-3 rounded-xs border text-xs flex items-center gap-1.5 cursor-pointer ${
            favoritesOnly
              ? 'bg-[#2a2211] border-[#c89b3c] text-[#f0cf7b]'
              : 'bg-[#111419] border-[#252a34] text-[#9aa3b2]'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
          <span>Favorites</span>
        </button>
        <select
          value={targetTrack}
          onChange={(e) => setTargetTrack(e.target.value as any)}
          className="h-8 px-2 bg-[#111419] border border-[#252a34] rounded-xs text-xs text-[#9cb5d8]"
          title="Destination track when clicking Add to Timeline"
        >
          <option value="foley_physical">Target Track: 04 Foley</option>
          <option value="environmental_ambience">Target Track: 05 Ambience</option>
          <option value="mechanical_sounds">Target Track: 06 Mechanical</option>
          <option value="radio_recording_fx">Target Track: 07 Recording FX</option>
          <option value="anomalous_textures">Target Track: 08 Anomalous</option>
          <option value="music_optional">Target Track: 09 Music</option>
        </select>
      </div>

      {/* Persistent Asset Grid */}
      {filteredAssets.length === 0 ? (
        <div className="p-8 bg-[#111419] border border-[#22262e] rounded-sm text-center space-y-2">
          <div className="text-sm font-medium text-white">No saved or imported sound assets match yet</div>
          <p className="text-xs text-[#8891a0] max-w-lg mx-auto">
            Generate realistic sound effects in the <strong>AI Sound Lab</strong>, run the <strong>Autonomous Scene Director</strong>, or click <strong>Import Audio File</strong> above to add your own WAV/MP3 Foley recordings.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {filteredAssets.map((asset) => (
            <div
              key={asset.id}
              className="p-3 bg-[#111419] border border-[#22262e] rounded-sm flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <input
                    type="text"
                    value={asset.name}
                    onChange={(e) => onRenameAsset(asset.id, e.target.value)}
                    className="text-xs font-medium text-white bg-transparent border-b border-transparent focus:border-[#c89b3c] focus:outline-none w-full"
                  />
                  <button
                    onClick={() => onToggleFavoriteAsset(asset.id)}
                    className={`p-1 cursor-pointer ${
                      asset.favorite ? 'text-[#c89b3c]' : 'text-[#5b6473] hover:text-white'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${asset.favorite ? 'fill-current' : ''}`} />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                  <span className="px-1.5 py-0.5 bg-[#171b24] border border-[#2a3140] rounded-xs text-[#8eb6e6]">
                    {asset.sourceFormat}
                  </span>
                  <span className="px-1.5 py-0.5 bg-[#15181e] border border-[#242a34] rounded-xs text-[#9aa3b2] tabular-nums">
                    {asset.duration.toFixed(2)}s
                  </span>
                  {asset.loopable && (
                    <span className="px-1.5 py-0.5 bg-[#12201a] border border-[#2b4c3b] rounded-xs text-[#7bc49d]">
                      LOOP
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#848d9c] line-clamp-2">{asset.prompt}</p>
              </div>

              <div className="flex items-center gap-1.5 pt-2 border-t border-[#1c2028]">
                <button
                  onClick={() => previewAsset(asset)}
                  className="h-7 px-2 text-[11px] rounded-xs border border-[#2b3240] bg-[#171b23] text-white flex items-center gap-1 cursor-pointer"
                >
                  <Volume2 className="w-3 h-3" />
                  <span>Play</span>
                </button>
                <button
                  onClick={() => onSendAssetToTrack(asset, targetTrack)}
                  className="h-7 px-2 text-[11px] rounded-xs bg-[#212938] hover:bg-[#2b364a] text-white border border-[#3a4861] flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3 text-[#5d87b8]" />
                  <span>To Track</span>
                </button>
                <button
                  onClick={() => exportAssetWav(asset)}
                  className="h-7 px-2 text-[11px] rounded-xs border border-[#2b3240] bg-[#171b23] text-[#c7ceda] hover:text-white cursor-pointer"
                  title="Download 24-bit WAV"
                >
                  <Download className="w-3 h-3" />
                </button>
                <button
                  onClick={() => onDeleteAsset(asset)}
                  className="ml-auto h-7 px-2 text-[11px] rounded-xs text-[#737c8c] hover:text-[#e07a7a] cursor-pointer"
                  title="Delete Asset"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Collapsible Reference: Native Vocal Acting Cues & Strictly Electronic Hardware Triggers */}
      <div className="border-t border-[#22262e] pt-3">
        <button
          onClick={() => setShowDspReference((v) => !v)}
          className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#9aa3b2] hover:text-white cursor-pointer"
        >
          {showDspReference ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          <span>
            Gemini Vocal Expressions ({VOCAL_EXPRESSIONS.length}) &amp; Electronic Intercom/Deck Triggers ({AUDIO_MIXER_SFX.length})
          </span>
        </button>

        {showDspReference && (
          <div className="mt-3 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {AUDIO_MIXER_SFX.map((sfx) => (
                <div
                  key={sfx.id}
                  className="p-2.5 bg-[#111419] border border-[#22262e] rounded-sm flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white">{sfx.label}</span>
                      <span className="font-mono text-[10px] text-[#d8b35e] bg-[#1a1711] border border-[#3a301a] px-1.5 py-0.5 rounded-xs">
                        {sfx.token}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8d96a5] mt-1">{sfx.description}</p>
                  </div>
                  <div className="flex items-center gap-2 pt-1 border-t border-[#1c2028]">
                    <button
                      onClick={() => audioEngine.previewSfx(sfx.id)}
                      className="h-6 px-2 text-[10px] rounded-xs border border-[#2b3240] bg-[#171b23] text-[#d0d5df] hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>Preview</span>
                    </button>
                    <button
                      onClick={() => onInsertIntoScript(sfx.token)}
                      className="ml-auto h-6 px-2 text-[10px] rounded-xs bg-[#212733] text-white border border-[#353f52] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Insert in Script</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {VOCAL_EXPRESSIONS.map((item) => {
                const supported = isExpressionSupportedOnModel(item, activeModel);
                return (
                  <div
                    key={item.id}
                    className="p-2.5 bg-[#111419] border border-[#22262e] rounded-sm flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-white">{item.label}</span>
                        <code className="text-[10px] font-mono text-[#8eb6e6] bg-[#131924] border border-[#26344a] px-1.5 py-0.5 rounded-xs">
                          {item.token}
                        </code>
                      </div>
                      <p className="text-[11px] text-[#8d96a5] mt-1">{item.description}</p>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-[#1c2028]">
                      <span
                        className={`font-mono text-[10px] ${
                          supported ? 'text-[#7bc49d]' : 'text-[#c98484]'
                        }`}
                      >
                        {supported ? 'Supported' : 'Flash TTS Only'}
                      </span>
                      <button
                        onClick={() => onInsertIntoScript(item.token)}
                        disabled={!supported}
                        className="h-6 px-2 text-[10px] rounded-xs bg-[#212733] disabled:opacity-35 text-white border border-[#353f52] flex items-center gap-1 cursor-pointer"
                      >
                        <AudioWaveform className="w-3 h-3" />
                        <span>Insert</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
