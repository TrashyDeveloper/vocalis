import React, { useMemo, useState } from 'react';
import {
  Copy,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
} from 'lucide-react';
import {
  CharacterCategory,
  CharacterProfile,
  VoiceCatalogEntry,
} from '../types/voice';
import { audioEngine } from '../utils/audioEngine';
import { safeFetchJson } from '../utils/safeFetch';

interface VoiceForgeProps {
  characters: CharacterProfile[];
  activeCharacterId: string;
  customVoices: VoiceCatalogEntry[];
  allVoices: VoiceCatalogEntry[];
  remixSeedVoice: VoiceCatalogEntry | null;
  onSelectCharacter: (character: CharacterProfile, presetIndex?: number) => void;
  onSaveCharacter: (character: CharacterProfile) => Promise<void>;
  onDeleteCharacter: (id: string) => Promise<void>;
  onSaveCustomVoice: (voice: VoiceCatalogEntry) => Promise<void>;
  onDeleteCustomVoice: (voiceId: string) => Promise<void>;
}

const CATEGORY_LABELS: Record<CharacterCategory | 'all', string> = {
  all: 'All Cast',
  foundation_administration: 'Foundation Admin',
  scientific_personnel: 'Scientific Personnel',
  facility_personnel: 'Facility Personnel',
  fictional_organizations: 'Organizations',
  interview_narrative: 'Interview & Narrative',
  artificial_anomalous: 'AI & Anomalous',
};

export const VoiceForge: React.FC<VoiceForgeProps> = ({
  characters,
  activeCharacterId,
  customVoices,
  allVoices,
  remixSeedVoice,
  onSelectCharacter,
  onSaveCharacter,
  onDeleteCharacter,
  onSaveCustomVoice,
  onDeleteCustomVoice,
}) => {
  const [subTab, setSubTab] = useState<'forge' | 'cast'>('forge');

  // Native Voice Design state
  const [displayName, setDisplayName] = useState('Dr. Alistair Finch');
  const [roleTitle, setRoleTitle] = useState('Senior Anomaly Archivist');
  const [descriptionPrompt, setDescriptionPrompt] = useState(
    'A 52-year-old British researcher with a weathered mid-low voice, slightly dry vocal texture, intelligent conversational delivery, understated emotional expression, subtle fatigue and precise articulation.'
  );
  const [languageCode, setLanguageCode] = useState('en-GB');
  const [accent, setAccent] = useState('British RP');
  const [gender, setGender] = useState('MALE');
  const [baseVoice, setBaseVoice] = useState(remixSeedVoice?.id || '');
  const [candidateCount, setCandidateCount] = useState(2);
  const [isDesigning, setIsDesigning] = useState(false);
  const [designError, setDesignError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<VoiceCatalogEntry[]>([]);
  const [auditioningId, setAuditioningId] = useState<string | null>(null);

  // Cast Library filter state
  const [categoryFilter, setCategoryFilter] = useState<CharacterCategory | 'all'>('all');
  const [castSearch, setCastSearch] = useState('');

  React.useEffect(() => {
    if (remixSeedVoice) {
      setBaseVoice(remixSeedVoice.id);
      setSubTab('forge');
    }
  }, [remixSeedVoice]);

  const handleGenerateCandidates = async () => {
    if (!descriptionPrompt.trim()) return;
    setIsDesigning(true);
    setDesignError(null);
    try {
      const { data } = await safeFetchJson<any>('/api/voices/design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayName.trim() || 'Custom Character',
          descriptionPrompt: descriptionPrompt.trim(),
          languageCode,
          accent: accent.trim() || undefined,
          gender: gender || undefined,
          baseVoice: baseVoice || undefined,
          candidateCount,
        }),
      });
      setCandidates(data.candidates || []);
    } catch (err: any) {
      setDesignError(err.message || 'Could not generate custom voice candidates.');
    } finally {
      setIsDesigning(false);
    }
  };

  const handleAuditionCandidate = async (cand: VoiceCatalogEntry) => {
    setAuditioningId(cand.id);
    try {
      if (cand.sampleAudioBase64) {
        const buf = await audioEngine.decodeBase64Audio(cand.sampleAudioBase64);
        const { DEFAULT_ACOUSTIC_SETTINGS } = await import('../data/acoustics');
        await audioEngine.playBuffer(buf, { ...DEFAULT_ACOUSTIC_SETTINGS, bypassDSP: true });
      }
    } catch (err) {
      console.error('Candidate audition failed', err);
    } finally {
      setAuditioningId(null);
    }
  };

  const handleSaveCandidateAsCharacter = async (chosen: VoiceCatalogEntry) => {
    await onSaveCustomVoice(chosen);

    // Clean up unselected temporary candidates so Gemini storage quota stays tidy
    const unused = candidates.filter((c) => c.id !== chosen.id);
    for (const u of unused) {
      fetch(`/api/voices/${encodeURIComponent(u.id)}`, { method: 'DELETE' }).catch(() => {});
    }

    const newChar: CharacterProfile = {
      id: `char_custom_${Date.now()}`,
      name: displayName.trim() || chosen.displayName,
      role: roleTitle.trim() || 'Custom Vocal Identity',
      organization: 'Custom Character Roster',
      category: 'interview_narrative',
      summary: descriptionPrompt.trim(),
      identity: {
        voiceId: chosen.id,
        voiceLabel: chosen.displayName,
        perceivedAge: 'adult',
        vocalRegister: gender === 'FEMALE' ? 'alto' : 'baritone',
        vocalWeight: 'medium',
        resonance: 'balanced',
        timbre: descriptionPrompt.trim().slice(0, 140),
        accent: accent.trim() || chosen.accent,
        languageCode,
        articulation: 'conversational',
        naturalRasp: 'subtle',
        vocalFry: 'none',
        speakingHabits: 'Custom persistent vocal identity designed via Gemini Voice Design.',
        characterName: displayName.trim() || chosen.displayName,
      },
      defaultEmotion: { primary: 'composed', blendWeight: 0, intensity: 0.4 },
      defaultPhysicalState: 'rested',
      defaultContext: 'routine_research_log',
      defaultPerformance: {
        emotionalIntensity: 35,
        stress: 15,
        confidence: 70,
        composure: 80,
        energy: 50,
        fatigue: 20,
        breathiness: 20,
        urgency: 20,
        vocalProjection: 55,
        conversationalNaturalness: 88,
        hesitation: 18,
        articulationPrecision: 78,
        emotionalRestraint: 75,
        pacingIntent: 50,
      },
      defaultAcousticPreset: 'studio_booth',
      emotionPresets: [
        {
          id: `custom_p1_${Date.now()}`,
          label: 'Baseline Conversational Log',
          emotion: { primary: 'composed', blendWeight: 0, intensity: 0.35 },
          physicalState: 'rested',
          context: 'routine_research_log',
          performance: {},
          sampleLine: 'Logging baseline entry. Everything in the corridor appears quiet for now.',
        },
        {
          id: `custom_p2_${Date.now()}`,
          label: 'Restrained Tension',
          emotion: { primary: 'uneasy', secondary: 'composed', blendWeight: 0.4, intensity: 0.55 },
          physicalState: 'under_stress',
          context: 'unexpected_observation',
          performance: { stress: 55, composure: 78 },
          sampleLine: 'Wait—check the seal indicator again. That pressure drop wasn’t scheduled.',
        },
      ],
      isUserCreated: true,
      tags: ['Custom Voice Design', accent || languageCode],
    };

    await onSaveCharacter(newChar);
    onSelectCharacter(newChar, 0);
    setCandidates([]);
    setSubTab('cast');
  };

  const handleDuplicateCharacter = async (char: CharacterProfile) => {
    const copy: CharacterProfile = {
      ...char,
      id: `char_copy_${Date.now()}`,
      name: `${char.name} (Variant)`,
      isUserCreated: true,
      tags: [...char.tags, 'Cloned'],
    };
    await onSaveCharacter(copy);
    onSelectCharacter(copy);
  };

  const filteredCast = useMemo(() => {
    const q = castSearch.trim().toLowerCase();
    return characters.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.role} ${c.organization} ${c.summary} ${c.identity.voiceId} ${c.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [characters, categoryFilter, castSearch]);

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Character Designer &amp; Roster ({characters.length} Characters)
          </h2>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Design persistent original Gemini voices, audition multiple candidates, or browse all 74 specialized SCP-era roles.
          </p>
        </div>
        <div className="flex items-center bg-[#14171d] border border-[#252a34] rounded-sm p-0.5">
          <button
            onClick={() => setSubTab('forge')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xs cursor-pointer ${
              subTab === 'forge' ? 'bg-[#222834] text-white' : 'text-[#8891a0] hover:text-white'
            }`}
          >
            Native Voice Design Lab
          </button>
          <button
            onClick={() => setSubTab('cast')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xs cursor-pointer ${
              subTab === 'cast' ? 'bg-[#222834] text-white' : 'text-[#8891a0] hover:text-white'
            }`}
          >
            Cast Roster ({characters.length})
          </button>
        </div>
      </div>

      {subTab === 'forge' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Natural Language Voice Creation Form */}
          <div className="xl:col-span-7 bg-[#111419] border border-[#22262e] rounded-sm p-4 space-y-3.5">
            <div className="flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-[#c89b3c]" />
              <h3 className="text-sm font-medium text-white">Original Character Voice Design</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Character Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-8 px-2.5 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white focus:outline-none focus:border-[#c89b3c]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Role / Title</label>
                <input
                  type="text"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className="w-full h-8 px-2.5 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white focus:outline-none focus:border-[#c89b3c]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">
                Permanent Vocal Identity Prompt (Age, timbre, texture, cadence—separate from scene mood)
              </label>
              <textarea
                rows={4}
                value={descriptionPrompt}
                onChange={(e) => setDescriptionPrompt(e.target.value)}
                className="w-full p-2.5 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white leading-relaxed focus:outline-none focus:border-[#c89b3c]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Language</label>
                <select
                  value={languageCode}
                  onChange={(e) => setLanguageCode(e.target.value)}
                  className="w-full h-8 px-2 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white"
                >
                  <option value="en-US">en-US (American)</option>
                  <option value="en-GB">en-GB (British)</option>
                  <option value="en-AU">en-AU (Australian)</option>
                  <option value="en-IN">en-IN (Indian)</option>
                  <option value="en-CA">en-CA (Canadian)</option>
                  <option value="fr-FR">fr-FR (French)</option>
                  <option value="de-DE">de-DE (German)</option>
                  <option value="es-ES">es-ES (Spanish)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Accent Descriptor</label>
                <input
                  type="text"
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="w-full h-8 px-2 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Gender Presentation</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full h-8 px-2 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white"
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="NEUTRAL">Neutral</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#9aa3b2] mb-1">Candidates</label>
                <select
                  value={candidateCount}
                  onChange={(e) => setCandidateCount(Number(e.target.value))}
                  className="w-full h-8 px-2 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white"
                >
                  <option value={1}>1 Candidate</option>
                  <option value={2}>2 Candidates</option>
                  <option value={3}>3 Candidates</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[#9aa3b2] mb-1">
                Optional Base Voice Remix (Blend with an existing prebuilt or custom voice ID)
              </label>
              <select
                value={baseVoice}
                onChange={(e) => setBaseVoice(e.target.value)}
                className="w-full h-8 px-2 bg-[#0b0c0e] border border-[#272c36] rounded-sm text-xs text-white"
              >
                <option value="">None (Generate pure original identity from prompt)</option>
                {allVoices.slice(0, 60).map((v) => (
                  <option key={v.id} value={v.id}>
                    Remix: {v.displayName} ({v.id})
                  </option>
                ))}
              </select>
            </div>

            {designError && (
              <div className="p-2.5 bg-[#201616] border border-[#542c2c] rounded-sm text-xs text-[#e39696]">
                {designError}
              </div>
            )}

            <button
              onClick={handleGenerateCandidates}
              disabled={isDesigning || !descriptionPrompt.trim()}
              className="h-9 px-4 bg-[#c89b3c] hover:bg-[#d8aa4a] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs rounded-sm flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className={`w-3.5 h-3.5 ${isDesigning ? 'animate-spin' : ''}`} />
              <span>
                {isDesigning
                  ? `Synthesizing ${candidateCount} Persistent Voice Candidates...`
                  : `Design ${candidateCount} Candidate Voice${candidateCount > 1 ? 's' : ''}`}
              </span>
            </button>
          </div>

          {/* Right Column: Candidate Audition Deck & Stored Custom Voices */}
          <div className="xl:col-span-5 space-y-4">
            {candidates.length > 0 && (
              <div className="bg-[#12161d] border border-[#3a4354] rounded-sm p-3.5 space-y-2.5">
                <div className="text-xs font-medium text-white">
                  Audition Candidates ({candidates.length})
                </div>
                {candidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="p-2.5 bg-[#0c0e12] border border-[#262c37] rounded-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white">{cand.displayName}</span>
                      <span className="font-mono text-[10px] text-[#7e8796]">{cand.id}</span>
                    </div>
                    {cand.expireTime && (
                      <div className="text-[10px] font-mono text-[#768090]">
                        API Retention Expires: {new Date(cand.expireTime).toLocaleDateString()}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleAuditionCandidate(cand)}
                        disabled={!cand.sampleAudioBase64 || auditioningId === cand.id}
                        className="h-7 px-2.5 text-[11px] bg-[#1a202c] hover:bg-[#232b3b] border border-[#2f3848] text-white rounded-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>{auditioningId === cand.id ? 'Playing...' : 'Audition Sample'}</span>
                      </button>
                      <button
                        onClick={() => handleSaveCandidateAsCharacter(cand)}
                        className="ml-auto h-7 px-3 text-[11px] font-medium bg-[#c89b3c] text-[#0b0c0e] rounded-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Save Character</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-[#111419] border border-[#22262e] rounded-sm p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium text-white">
                  Stored Custom Identities ({customVoices.length})
                </h3>
                <span className="font-mono text-[10px] text-[#768090]">Persistent IDs</span>
              </div>
              {customVoices.length === 0 ? (
                <p className="text-xs text-[#6f7888] py-3">
                  No custom designed voices saved yet. Use the form on the left to create persistent character voices.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {customVoices.map((cv) => (
                    <div
                      key={cv.id}
                      className="p-2.5 bg-[#0c0e12] border border-[#232832] rounded-xs flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">{cv.displayName}</div>
                        <div className="font-mono text-[10px] text-[#7a8393] truncate">{cv.id}</div>
                        {cv.expireTime && (
                          <div className="font-mono text-[10px] text-[#c89b3c] mt-0.5">
                            Expires {new Date(cv.expireTime).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => onDeleteCustomVoice(cv.id)}
                        title="Delete custom voice"
                        className="p-1 text-[#737c8c] hover:text-[#e07a7a] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Cast Roster: 74 Characters across 6 Categories */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 bg-[#111419] border border-[#22262e] rounded-sm p-2.5">
            <div className="relative flex-1 min-w-52">
              <Search className="w-3.5 h-3.5 text-[#6d7583] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={castSearch}
                onChange={(e) => setCastSearch(e.target.value)}
                placeholder="Search 74 characters by role, voice ID, accent, organization..."
                className="w-full h-8 pl-8 pr-3 bg-[#0b0c0e] border border-[#262b35] rounded-sm text-xs text-white focus:outline-none focus:border-[#5d87b8]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(Object.keys(CATEGORY_LABELS) as Array<CharacterCategory | 'all'>).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`h-7 px-2.5 text-[11px] rounded-xs border cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#202631] border-[#3d4758] text-white font-medium'
                      : 'bg-[#15181f] border-[#232832] text-[#8891a0] hover:text-white'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {filteredCast.map((char) => {
              const isActive = char.id === activeCharacterId;
              return (
                <div
                  key={char.id}
                  className={`p-3 rounded-sm border flex flex-col justify-between gap-2.5 ${
                    isActive
                      ? 'bg-[#171d27] border-[#c89b3c]'
                      : 'bg-[#111419] border-[#22262e] hover:border-[#333a47]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{char.name}</div>
                        <div className="text-[11px] text-[#8891a0] truncate">
                          {char.role} · {char.organization}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 bg-[#0d0f13] border border-[#242a34] text-[#9aa3b2] rounded-xs shrink-0">
                        {char.identity.voiceId}
                      </span>
                    </div>

                    <p className="text-xs text-[#a5aeb9] leading-snug line-clamp-2">{char.summary}</p>

                    <div className="text-[10px] font-mono text-[#768090]">
                      {char.identity.perceivedAge} · {char.identity.accent} · {char.defaultAcousticPreset}
                    </div>

                    {/* Emotional State Quick Presets (3 per character) */}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {char.emotionPresets.map((preset, idx) => (
                        <button
                          key={preset.id}
                          onClick={() => onSelectCharacter(char, idx)}
                          title={preset.sampleLine}
                          className="px-2 py-0.5 text-[10px] rounded-xs border border-[#2a303c] bg-[#161a21] hover:bg-[#202631] text-[#c2c8d4] hover:text-white cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-2 border-t border-[#1c2028]">
                    <button
                      onClick={() => onSelectCharacter(char)}
                      className={`flex-1 h-7 text-[11px] font-medium rounded-xs flex items-center justify-center gap-1 cursor-pointer ${
                        isActive
                          ? 'bg-[#c89b3c] text-[#0b0c0e]'
                          : 'bg-[#202631] hover:bg-[#2a3242] text-white border border-[#343e50]'
                      }`}
                    >
                      <UserCheck className="w-3 h-3" />
                      <span>{isActive ? 'Loaded in Studio' : 'Load Character'}</span>
                    </button>
                    <button
                      onClick={() => handleDuplicateCharacter(char)}
                      title="Duplicate Character Profile"
                      className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#161a22] text-[#8d96a5] hover:text-white cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {char.isUserCreated && (
                      <button
                        onClick={() => onDeleteCharacter(char.id)}
                        title="Delete Custom Character"
                        className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#161a22] text-[#8d96a5] hover:text-[#e07a7a] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
