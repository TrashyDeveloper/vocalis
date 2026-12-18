/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Volume2, X } from 'lucide-react';
import {
  AcousticPresetId,
  AcousticSettings,
  CharacterProfile,
  DialogueSegment,
  DirectorAnalysisResult,
  EmotionalState,
  GenerationMode,
  MasterMixSettings,
  MultitrackTrackType,
  PerformanceControls,
  PhysicalCondition,
  PostProductionPlan,
  ProductionQualityMode,
  ProductionWorkflowMode,
  ProjectData,
  PronunciationRule,
  ProviderStatusMap,
  QaEvaluationReport,
  RecordedTake,
  RoomImpulseProfile,
  ScenePlanElement,
  SceneProductionPlan,
  SceneQaAuditReport,
  SfxTokenType,
  SharedBusSettings,
  SituationalContextId,
  SoundAsset,
  SoundAssetCategory,
  TimelineClip,
  TimelineTrack,
  TtsModelId,
  VoiceCatalogEntry,
  WorkspaceSection,
} from './types/voice';
import { CHARACTER_LIBRARY, DEFAULT_PERFORMANCE } from './data/characters';
import { ACOUSTIC_PRESETS, DEFAULT_ACOUSTIC_SETTINGS } from './data/acoustics';
import {
  DEFAULT_MASTER_MIX_SETTINGS,
  DEFAULT_MULTITRACK_TRACKS,
  DEFAULT_SHARED_BUS_SETTINGS,
} from './data/perspectives';
import { PREBUILT_STUDIO_VOICES } from './data/prebuiltVoices';
import {
  DEFAULT_PRONUNCIATION_RULES,
  applyContextSensitiveRealism,
  applyPronunciationDictionary,
  compileSpeechMetadataStyle,
  evaluateAudioAndScriptQa,
} from './utils/performanceEngine';
import {
  MultitrackRenderClip,
  MultitrackStemMode,
  SegmentMixInput,
  audioEngine,
} from './utils/audioEngine';
import {
  analyzeAudioBuffer,
  recalculateContinuousTimeline,
  runSceneQualityAudit,
} from './utils/signalAnalyzer';
import { hashAssetPrompt, storage } from './utils/storage';
import { safeFetchJson } from './utils/safeFetch';

import { Header } from './components/Header';
import { SidebarNav } from './components/SidebarNav';
import { RightInspector } from './components/RightInspector';
import { AudioPlayerVisualizer } from './components/AudioPlayerVisualizer';
import { ScriptEditor } from './components/ScriptEditor';
import { VoiceLibraryView } from './components/VoiceLibraryView';
import { VoiceForge } from './components/VoiceForge';
import { PerformanceDirectorView } from './components/PerformanceDirectorView';
import { SceneStudioView } from './components/SceneStudioView';
import { AcousticRack } from './components/AcousticRack';
import { SoundLibraryView } from './components/SoundLibraryView';
import { ClipLibrary } from './components/ClipLibrary';
import { SettingsAndQaView } from './components/SettingsAndQaView';
import { SceneDirectorView } from './components/SceneDirectorView';
import { SoundDesignLabView } from './components/SoundDesignLabView';
import { MultitrackTimelineView } from './components/MultitrackTimelineView';
import { MixingMasteringView } from './components/MixingMasteringView';

function createInitialProject(): ProjectData {
  const defaultChar = CHARACTER_LIBRARY[0];
  return {
    id: 'proj_default_site19',
    name: 'Site-19 Facility Production',
    description: 'Primary audio workstation project',
    activeMode: 'performance',
    activeCharacterId: defaultChar.id,
    plainScript: defaultChar.emotionPresets[0]?.sampleLine || '',
    dialogueMode: 'plain',
    segments: [],
    folders: ['Master Takes', 'Facility PA', 'Field Logs', 'Scene Renders'],
    pronunciationRules: DEFAULT_PRONUNCIATION_RULES,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export default function App() {
  // Workspace Navigation & Session State
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('studio');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeModel, setActiveModel] = useState<TtsModelId>('gemini-3.8-flash-tts');
  const [autosaveEnabled, setAutosaveEnabled] = useState(true);

  // Project & Cast Registries
  const [projects, setProjects] = useState<ProjectData[]>([createInitialProject()]);
  const [activeProjectId, setActiveProjectId] = useState<string>('proj_default_site19');
  const [customCharacters, setCustomCharacters] = useState<CharacterProfile[]>([]);
  const [customVoices, setCustomVoices] = useState<VoiceCatalogEntry[]>([]);
  const [remoteVoices, setRemoteVoices] = useState<VoiceCatalogEntry[]>([]);
  const [favoriteVoiceIds, setFavoriteVoiceIds] = useState<string[]>(['Fenrir', 'Charon', 'Kore']);
  const [isLoadingVoices, setIsLoadingVoices] = useState(false);
  const [voicesSyncError, setVoicesSyncError] = useState<string | null>(null);
  const [remixSeedVoice, setRemixSeedVoice] = useState<VoiceCatalogEntry | null>(null);

  // Performance Layers B/C/D & Performance Controls
  const [emotion, setEmotion] = useState<EmotionalState>(CHARACTER_LIBRARY[0].defaultEmotion);
  const [physicalState, setPhysicalState] = useState<PhysicalCondition>(CHARACTER_LIBRARY[0].defaultPhysicalState);
  const [context, setContext] = useState<SituationalContextId>(CHARACTER_LIBRARY[0].defaultContext);
  const [performanceControls, setPerformanceControls] = useState<PerformanceControls>(
    CHARACTER_LIBRARY[0].defaultPerformance
  );
  const [activeVoiceOverride, setActiveVoiceOverride] = useState<string | null>(null);
  const [directorNoteOverride, setDirectorNoteOverride] = useState<string>('');

  // Layer E Acoustic Settings
  const [acousticSettings, setAcousticSettings] = useState<AcousticSettings>(() => {
    const preset = ACOUSTIC_PRESETS.find((p) => p.id === CHARACTER_LIBRARY[0].defaultAcousticPreset);
    return preset ? { ...preset.settings } : { ...DEFAULT_ACOUSTIC_SETTINGS };
  });

  // Script Undo/Redo Stack
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // Audio Playback, Active Take & Archives
  const [takes, setTakes] = useState<RecordedTake[]>([]);
  const [activeTake, setActiveTake] = useState<RecordedTake | null>(null);
  const [activeBuffer, setActiveBuffer] = useState<AudioBuffer | null>(null);
  const [activeMarkers, setActiveMarkers] = useState<
    Array<{ type: string; isStartOrEnd: 'start' | 'inline' | 'end'; charRatio: number }>
  >([]);
  const [latestQaReport, setLatestQaReport] = useState<QaEvaluationReport | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Async Process States & Alerts
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPolishing, setIsPolishing] = useState(false);
  const [isStitching, setIsStitching] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [polishNote, setPolishNote] = useState<string | null>(null);
  const [strippedWarnings, setStrippedWarnings] = useState<string[]>([]);
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    canBrowserPreview: boolean;
  } | null>(null);

  // V5.0 & V6.0 Multi-Provider, Shared Bus, Quality Mode & Multitrack Timeline State
  const [workflowMode, setWorkflowMode] = useState<ProductionWorkflowMode>('complete_scene');
  const [qualityMode, setQualityMode] = useState<ProductionQualityMode>('professional_production');
  const [providerStatuses, setProviderStatuses] = useState<ProviderStatusMap | null>(null);
  const [soundAssets, setSoundAssets] = useState<SoundAsset[]>([]);
  const [tracks, setTracks] = useState<TimelineTrack[]>(DEFAULT_MULTITRACK_TRACKS);
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [timelineUndoStack, setTimelineUndoStack] = useState<TimelineClip[][]>([]);
  const [timelineRedoStack, setTimelineRedoStack] = useState<TimelineClip[][]>([]);
  const [mixSettings, setMixSettings] = useState<MasterMixSettings>(DEFAULT_MASTER_MIX_SETTINGS);
  const [sharedBusSettings, setSharedBusSettings] = useState<SharedBusSettings>(DEFAULT_SHARED_BUS_SETTINGS);
  const [activeScenePlan, setActiveScenePlan] = useState<SceneProductionPlan | null>(null);
  const [latestPostPlan, setLatestPostPlan] = useState<PostProductionPlan | null>(null);
  const [latestAuditReport, setLatestAuditReport] = useState<SceneQaAuditReport | null>(null);
  const [regionLoop, setRegionLoop] = useState<{ startSec: number; endSec: number } | null>(null);
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchProgressLabel, setBatchProgressLabel] = useState<string | null>(null);
  const [isMultitrackPlaying, setIsMultitrackPlaying] = useState(false);

  const rawBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const allCharacters = useMemo(
    () => [...customCharacters, ...CHARACTER_LIBRARY],
    [customCharacters]
  );

  const activeCharacter = useMemo(
    () =>
      allCharacters.find((c) => c.id === activeProject.activeCharacterId) || allCharacters[0],
    [allCharacters, activeProject.activeCharacterId]
  );

  const effectiveVoiceId = activeVoiceOverride || activeCharacter.identity.voiceId;

  const allVoices = useMemo(() => {
    const map = new Map<string, VoiceCatalogEntry>();
    PREBUILT_STUDIO_VOICES.forEach((v) => map.set(v.id, v));
    remoteVoices.forEach((v) => {
      if (!map.has(v.id)) {
        map.set(v.id, {
          ...v,
          type: v.type === 'prompted' ? 'prompted' : 'library',
          perceivedAge: v.perceivedAge || 'adult',
          vocalWeight: v.vocalWeight || 'medium',
          resonance: v.resonance || 'balanced',
          texture: v.texture || 'clear',
          expressiveness: v.expressiveness || 'moderate',
          suitability: v.suitability || [],
        });
      }
    });
    customVoices.forEach((v) => map.set(v.id, v));
    return Array.from(map.values());
  }, [remoteVoices, customVoices]);

  const compiledStylePreview = useMemo(() => {
    const identity = {
      ...activeCharacter.identity,
      voiceId: effectiveVoiceId,
    };
    return compileSpeechMetadataStyle(
      identity,
      emotion,
      physicalState,
      context,
      performanceControls,
      directorNoteOverride
    );
  }, [
    activeCharacter.identity,
    effectiveVoiceId,
    emotion,
    physicalState,
    context,
    performanceControls,
    directorNoteOverride,
  ]);

  // Sync remote Gemini voices catalog
  const refreshRemoteVoices = useCallback(async () => {
    setIsLoadingVoices(true);
    setVoicesSyncError(null);
    try {
      const { data } = await safeFetchJson<any>('/api/voices?page_size=1000');
      setRemoteVoices(data.voices || []);
    } catch (err: any) {
      setVoicesSyncError(err.message || 'Failed to sync Extended Voice Library');
    } finally {
      setIsLoadingVoices(false);
    }
  }, []);

  // Fetch multi-provider API availability
  const refreshProviderStatuses = useCallback(async () => {
    try {
      const { data } = await safeFetchJson<ProviderStatusMap>('/api/audio/providers');
      setProviderStatuses(data);
    } catch {}
  }, []);

  // Load IndexedDB state on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [
          savedProjects,
          savedChars,
          savedVoices,
          savedTakes,
          savedFavs,
          savedModel,
          savedAssets,
        ] = await Promise.all([
          storage.listProjects(),
          storage.listCharacters(),
          storage.listCustomVoices(),
          storage.listTakes(),
          storage.getPref<string[]>('favoriteVoiceIds', ['Fenrir', 'Charon', 'Kore']),
          storage.getPref<TtsModelId>('activeModel', 'gemini-3.8-flash-tts'),
          storage.listSoundAssets(),
        ]);

        if (!mounted) return;
        let currentProjId = 'proj_default_site19';
        if (savedProjects.length > 0) {
          setProjects(savedProjects);
          currentProjId = savedProjects[0].id;
          setActiveProjectId(currentProjId);
        } else {
          await storage.saveProject(createInitialProject());
        }

        const mtSession = await storage.getMultitrackSession(currentProjId);
        if (mtSession && mounted) {
          setTracks(mtSession.tracks?.length ? mtSession.tracks : DEFAULT_MULTITRACK_TRACKS);
          setClips(mtSession.clips || []);
          setMixSettings(mtSession.mixSettings || DEFAULT_MASTER_MIX_SETTINGS);
          setSharedBusSettings(mtSession.sharedBusSettings || DEFAULT_SHARED_BUS_SETTINGS);
          setQualityMode(mtSession.qualityMode || 'professional_production');
          setActiveScenePlan(mtSession.activePlan || null);
          setLatestPostPlan(mtSession.postProductionPlan || null);
        }

        setCustomCharacters(savedChars);
        setCustomVoices(savedVoices);
        setTakes(savedTakes);
        setFavoriteVoiceIds(savedFavs);
        setActiveModel(savedModel);
        setSoundAssets(savedAssets);
      } catch (err) {
        console.error('IndexedDB hydration error:', err);
      }
    })();
    refreshRemoteVoices();
    refreshProviderStatuses();
    return () => {
      mounted = false;
    };
  }, [refreshRemoteVoices, refreshProviderStatuses]);

  // Autosave active project whenever modified
  const updateActiveProject = useCallback(
    (updater: (prev: ProjectData) => ProjectData) => {
      setProjects((prevList) =>
        prevList.map((p) => {
          if (p.id !== activeProjectId) return p;
          const updated = { ...updater(p), updatedAt: Date.now() };
          if (autosaveEnabled) {
            storage.saveProject(updated).catch(console.error);
          }
          return updated;
        })
      );
    },
    [activeProjectId, autosaveEnabled]
  );

  // Autosave V6.0 multitrack session whenever tracks/clips/mix/sharedBus/plan update
  useEffect(() => {
    if (!autosaveEnabled || !activeProjectId) return;
    storage
      .saveMultitrackSession({
        id: activeProjectId,
        projectId: activeProjectId,
        tracks,
        clips,
        mixSettings,
        sharedBusSettings,
        qualityMode,
        activePlan: activeScenePlan,
        postProductionPlan: latestPostPlan,
        updatedAt: Date.now(),
      })
      .catch(console.error);
  }, [activeProjectId, autosaveEnabled, tracks, clips, mixSettings, sharedBusSettings, qualityMode, activeScenePlan, latestPostPlan]);

  // Playback progress poller (supports single-take and multitrack timeline)
  useEffect(() => {
    const interval = window.setInterval(() => {
      const mtState = audioEngine.getMultitrackPlaybackState();
      if (mtState.isPlaying) {
        setIsMultitrackPlaying(true);
        setIsPlaying(true);
        setCurrentTime(mtState.currentTime);
        setDuration(mtState.duration);
        return;
      }
      setIsMultitrackPlaying(false);
      const state = audioEngine.getPlaybackState();
      setIsPlaying(state.isPlaying);
      setCurrentTime(state.currentTime);
      setDuration(state.duration || activeBuffer?.duration || 0);
    }, 80);
    return () => clearInterval(interval);
  }, [activeBuffer]);

  // Push live DSP settings to Web Audio engine
  useEffect(() => {
    audioEngine.updateSettings(acousticSettings);
  }, [acousticSettings]);

  const handleSelectAcousticPreset = (presetId: AcousticPresetId) => {
    const found = ACOUSTIC_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setAcousticSettings((prev) => ({
        ...found.settings,
        volume: prev.volume,
      }));
    }
  };

  const handleUpdateAcoustic = (patch: Partial<AcousticSettings>) => {
    setAcousticSettings((prev) => ({
      ...prev,
      ...patch,
      preset: patch.preset || ('bypassDSP' in patch || 'volume' in patch ? prev.preset : 'custom'),
    }));
  };

  const handleScriptChangeWithUndo = (nextScript: string) => {
    setUndoStack((prev) => [...prev.slice(-24), activeProject.plainScript]);
    setRedoStack([]);
    updateActiveProject((p) => ({ ...p, plainScript: nextScript }));
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevText = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, activeProject.plainScript]);
    setUndoStack((u) => u.slice(0, -1));
    updateActiveProject((p) => ({ ...p, plainScript: prevText }));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextText = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, activeProject.plainScript]);
    setRedoStack((r) => r.slice(0, -1));
    updateActiveProject((p) => ({ ...p, plainScript: nextText }));
  };

  const loadCharacterIntoStudio = (char: CharacterProfile, presetIndex?: number) => {
    setActiveVoiceOverride(null);
    setDirectorNoteOverride('');
    const chosenPreset =
      typeof presetIndex === 'number' ? char.emotionPresets[presetIndex] : char.emotionPresets[0];

    const nextEmotion = chosenPreset?.emotion || char.defaultEmotion;
    const nextPhysical = chosenPreset?.physicalState || char.defaultPhysicalState;
    const nextCtx = chosenPreset?.context || char.defaultContext;
    const nextPerf = {
      ...DEFAULT_PERFORMANCE,
      ...char.defaultPerformance,
      ...(chosenPreset?.performance || {}),
    };

    setEmotion(nextEmotion);
    setPhysicalState(nextPhysical);
    setContext(nextCtx);
    setPerformanceControls(nextPerf);

    const acPreset = ACOUSTIC_PRESETS.find((p) => p.id === char.defaultAcousticPreset);
    if (acPreset) {
      setAcousticSettings({
        ...acPreset.settings,
        ...(char.acousticOverrides || {}),
        volume: acousticSettings.volume,
      });
    }

    updateActiveProject((p) => ({
      ...p,
      activeCharacterId: char.id,
      plainScript: chosenPreset?.sampleLine || p.plainScript,
    }));
    setActiveSection('studio');
  };

  const handleLoadBenchmark = (
    id: 'facility_pa' | 'chaos_insurgency' | 'storyteller' | 'cassette_log'
  ) => {
    const map: Record<typeof id, string> = {
      facility_pa: 'facility-pa-priority-1',
      chaos_insurgency: 'chaos-insurgency',
      storyteller: 'cinematic-storyteller',
      cassette_log: 'nar-80s-cassette-witness',
    };
    const found = allCharacters.find((c) => c.id === map[id]);
    if (found) {
      loadCharacterIntoStudio(found, 0);
    }
  };

  const decodeAndActivateBuffer = async (
    base64Wav: string,
    takeMeta: Omit<RecordedTake, 'audioBlobKey' | 'duration' | 'sampleRate'>,
    sfxMarkers: Array<{ type: string; isStartOrEnd: 'start' | 'inline' | 'end'; charRatio: number }>
  ) => {
    const blobKey = `blob_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await storage.saveBase64WavAsBlob(blobKey, base64Wav, 'audio/wav');
    const decoded = await audioEngine.decodeBase64Audio(base64Wav);
    rawBufferCacheRef.current.set(blobKey, decoded);

    const qa = evaluateAudioAndScriptQa(
      decoded,
      takeMeta.text,
      takeMeta.text,
      []
    );
    setLatestQaReport(qa);

    const newTake: RecordedTake = {
      ...takeMeta,
      audioBlobKey: blobKey,
      duration: decoded.duration,
      sampleRate: decoded.sampleRate,
      qaReport: qa,
    };

    await storage.saveTake(newTake);
    setTakes((prev) => [newTake, ...prev]);
    setActiveTake(newTake);
    setActiveBuffer(decoded);
    setActiveMarkers(sfxMarkers);
    setDuration(decoded.duration);
    setCurrentTime(0);

    await audioEngine.playBuffer(decoded, acousticSettings, 0, sfxMarkers, () => {
      setIsPlaying(false);
    });
    setIsPlaying(true);
  };

  // Primary Studio Synthesis Action
  const handleSynthesize = async () => {
    if (activeSection === 'scene-studio' && activeProject.segments.length > 0) {
      await handleSynthesizeAllAndStitch();
      return;
    }

    const rawScript = activeProject.plainScript;
    if (!rawScript.trim()) return;

    setIsGenerating(true);
    setErrorBanner(null);
    setStrippedWarnings([]);

    try {
      const processedScript = applyPronunciationDictionary(
        rawScript,
        activeProject.pronunciationRules
      );

      const { data } = await safeFetchJson<any>('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: processedScript,
          style: compiledStylePreview,
          voiceId: effectiveVoiceId,
          model: activeModel,
          languageCode: activeCharacter.identity.languageCode,
        }),
      });

      if (data.strippedUnsupportedTags?.length) {
        setStrippedWarnings(data.strippedUnsupportedTags);
      }

      await decodeAndActivateBuffer(
        data.audioBase64,
        {
          id: `take_${Date.now()}`,
          projectId: activeProject.id,
          folder:
            acousticSettings.preset === 'facility_intercom'
              ? 'Facility PA'
              : 'Master Takes',
          title: `${activeCharacter.name} — ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          createdAt: Date.now(),
          mode: activeProject.activeMode,
          text: rawScript,
          compiledStyle: compiledStylePreview,
          characterId: activeCharacter.id,
          characterName: activeCharacter.name,
          voiceId: effectiveVoiceId,
          modelUsed: data.modelUsed || activeModel,
          source: 'gemini_neural',
          acousticSettings: { ...acousticSettings },
          sfxEvents: [],
          tags: [emotion.primary, physicalState, acousticSettings.preset],
        },
        data.sfxMarkers || []
      );
    } catch (err: any) {
      setErrorBanner({
        message: err.message || 'Speech synthesis request failed.',
        canBrowserPreview: true,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  // Context-Sensitive AI Cadence Enhancement
  const handleAiPolishScript = async () => {
    if (!activeProject.plainScript.trim()) return;
    setIsPolishing(true);
    setPolishNote(null);
    try {
      const { data } = await safeFetchJson<any>('/api/voice/enhance-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          script: activeProject.plainScript,
          emotion: emotion.primary,
          physicalState,
          context,
          model: activeModel,
          allowHesitationWords: false,
        }),
      });
      if (data.enhancedScript) {
        handleScriptChangeWithUndo(data.enhancedScript);
        setPolishNote(data.rationale || 'Placed context-sensitive breaths without modifying dialogue.');
      }
    } catch (err: any) {
      setErrorBanner({ message: err.message, canBrowserPreview: false });
    } finally {
      setIsPolishing(false);
    }
  };

  // Multi-Character Segment Synthesis & Stitching
  const handleSynthesizeSegment = async (segmentId: string): Promise<void> => {
    const seg = activeProject.segments.find((s) => s.id === segmentId);
    if (!seg || !seg.dialogue.trim()) return;

    updateActiveProject((p) => ({
      ...p,
      segments: p.segments.map((s) => (s.id === segmentId ? { ...s, status: 'generating', errorMessage: undefined } : s)),
    }));

    try {
      const char = allCharacters.find((c) => c.id === seg.characterId) || activeCharacter;
      const compiled = compileSpeechMetadataStyle(
        char.identity,
        seg.emotion,
        seg.physicalState,
        seg.context,
        seg.performanceControls,
        seg.performanceNote
      );
      const processedText = applyPronunciationDictionary(seg.dialogue, activeProject.pronunciationRules);

      const { data } = await safeFetchJson<any>('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: processedText,
          style: compiled,
          voiceId: seg.voiceId,
          model: activeModel,
          languageCode: char.identity.languageCode,
        }),
      });

      const blobKey = `segblob_${segmentId}_${Date.now()}`;
      await storage.saveBase64WavAsBlob(blobKey, data.audioBase64, 'audio/wav');
      const decoded = await audioEngine.decodeBase64Audio(data.audioBase64);
      rawBufferCacheRef.current.set(blobKey, decoded);

      updateActiveProject((p) => ({
        ...p,
        segments: p.segments.map((s) =>
          s.id === segmentId
            ? {
                ...s,
                status: 'ready',
                audioBlobKey: blobKey,
                duration: decoded.duration,
                modelUsed: data.modelUsed || activeModel,
                compiledStyle: compiled,
              }
            : s
        ),
      }));
    } catch (err: any) {
      updateActiveProject((p) => ({
        ...p,
        segments: p.segments.map((s) =>
          s.id === segmentId ? { ...s, status: 'error', errorMessage: err.message } : s
        ),
      }));
    }
  };

  const handleSynthesizeAllAndStitch = async () => {
    const activeSegs = activeProject.segments.filter((s) => !s.mute && s.dialogue.trim());
    if (activeSegs.length === 0) return;

    setIsStitching(true);
    setErrorBanner(null);

    try {
      const soloed = activeSegs.some((s) => s.solo);
      const targetSegs = soloed ? activeSegs.filter((s) => s.solo) : activeSegs;

      // Synthesize any segment not yet ready
      for (const seg of targetSegs) {
        if (seg.status !== 'ready' || !seg.audioBlobKey) {
          await handleSynthesizeSegment(seg.id);
        }
      }

      // Reload updated segments
      const latestProject = (await storage.listProjects()).find((p) => p.id === activeProject.id) || activeProject;
      const mixInputs: SegmentMixInput[] = [];

      for (const seg of latestProject.segments.filter((s) => !s.mute && (!soloed || s.solo))) {
        if (!seg.audioBlobKey) continue;
        let buf = rawBufferCacheRef.current.get(seg.audioBlobKey);
        if (!buf) {
          const ab = await storage.getAudioArrayBuffer(seg.audioBlobKey);
          if (ab) {
            buf = await audioEngine.decodeArrayBuffer(ab);
            rawBufferCacheRef.current.set(seg.audioBlobKey, buf);
          }
        }
        if (!buf) continue;
        const preset =
          ACOUSTIC_PRESETS.find((p) => p.id === seg.acousticPreset)?.settings || DEFAULT_ACOUSTIC_SETTINGS;
        mixInputs.push({
          buffer: buf,
          settings: { ...preset, ...(seg.acousticOverrides || {}) },
          volume: seg.volume,
          pauseAfterMs: seg.pauseAfterMs,
          sfxCues: seg.sfxCues,
        });
      }

      if (mixInputs.length === 0) {
        throw new Error('No ready audio segments found to stitch.');
      }

      const { masterBuffer, wavBlob } = await audioEngine.stitchSegmentsToMaster(mixInputs);
      const masterKey = `master_${Date.now()}`;
      await storage.saveAudioBlob(masterKey, wavBlob);
      rawBufferCacheRef.current.set(masterKey, masterBuffer);

      const qa = evaluateAudioAndScriptQa(
        masterBuffer,
        targetSegs.map((s) => s.dialogue).join(' '),
        targetSegs.map((s) => s.dialogue).join(' '),
        []
      );

      const masterTake: RecordedTake = {
        id: `take_scene_${Date.now()}`,
        projectId: activeProject.id,
        folder: 'Scene Renders',
        title: `Scene Master (${targetSegs.length} Turns) — ${new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}`,
        createdAt: Date.now(),
        mode: 'scene',
        text: targetSegs.map((s) => `${s.characterName}: ${s.dialogue}`).join('\n'),
        compiledStyle: 'Multi-character stitched performance',
        characterId: targetSegs[0].characterId,
        characterName: 'Multi-Speaker Cast',
        voiceId: 'Multi-Cast',
        modelUsed: activeModel,
        source: 'gemini_neural',
        duration: masterBuffer.duration,
        sampleRate: masterBuffer.sampleRate,
        audioBlobKey: masterKey,
        acousticSettings: { ...DEFAULT_ACOUSTIC_SETTINGS, bypassDSP: true },
        sfxEvents: [],
        tags: ['Scene Render', `${targetSegs.length} segments`],
        qaReport: qa,
      };

      await storage.saveTake(masterTake);
      setTakes((prev) => [masterTake, ...prev]);
      setActiveTake(masterTake);
      setActiveBuffer(masterBuffer);
      setActiveMarkers([]);
      setLatestQaReport(qa);
      setAcousticSettings((prev) => ({ ...prev, bypassDSP: true }));
      await audioEngine.playBuffer(masterBuffer, { ...DEFAULT_ACOUSTIC_SETTINGS, bypassDSP: true }, 0, [], () =>
        setIsPlaying(false)
      );
      setIsPlaying(true);
    } catch (err: any) {
      setErrorBanner({ message: err.message || 'Scene stitching failed.', canBrowserPreview: false });
    } finally {
      setIsStitching(false);
    }
  };

  const handleSynthesizeNativeTwoSpeaker = async () => {
    const activeSegs = activeProject.segments.filter((s) => !s.mute && s.dialogue.trim());
    const distinctVoices = Array.from(new Set(activeSegs.map((s) => s.voiceId)));
    if (distinctVoices.length !== 2) return;

    setIsStitching(true);
    setErrorBanner(null);

    try {
      const speakers = distinctVoices.map((vid, idx) => ({
        speaker: `Speaker${idx + 1}`,
        voiceId: vid,
      }));

      const turns = activeSegs.map((seg) => {
        const spkLabel = speakers.find((s) => s.voiceId === seg.voiceId)?.speaker || 'Speaker1';
        const char = allCharacters.find((c) => c.id === seg.characterId) || activeCharacter;
        return {
          speaker: spkLabel,
          text: applyPronunciationDictionary(seg.dialogue, activeProject.pronunciationRules),
          style: compileSpeechMetadataStyle(
            char.identity,
            seg.emotion,
            seg.physicalState,
            seg.context,
            seg.performanceControls,
            seg.performanceNote
          ),
        };
      });

      const { data } = await safeFetchJson<any>('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: activeModel,
          multiSpeaker: { speakers, turns },
        }),
      });

      await decodeAndActivateBuffer(
        data.audioBase64,
        {
          id: `take_2spk_${Date.now()}`,
          projectId: activeProject.id,
          folder: 'Scene Renders',
          title: `Native 2-Speaker Dialogue — ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          createdAt: Date.now(),
          mode: 'scene',
          text: activeSegs.map((s) => `${s.characterName}: ${s.dialogue}`).join('\n'),
          compiledStyle: 'Gemini native multiSpeakerVoiceConfig',
          characterId: activeSegs[0].characterId,
          characterName: `${speakers[0].voiceId} & ${speakers[1].voiceId}`,
          voiceId: distinctVoices.join(' + '),
          modelUsed: data.modelUsed || activeModel,
          source: 'gemini_neural',
          acousticSettings: { ...acousticSettings },
          sfxEvents: [],
          tags: ['Native 2-Speaker'],
        },
        []
      );
    } catch (err: any) {
      setErrorBanner({ message: err.message, canBrowserPreview: false });
    } finally {
      setIsStitching(false);
    }
  };

  const handlePlaySegment = async (segmentId: string) => {
    const seg = activeProject.segments.find((s) => s.id === segmentId);
    if (!seg?.audioBlobKey) return;
    let buf = rawBufferCacheRef.current.get(seg.audioBlobKey);
    if (!buf) {
      const ab = await storage.getAudioArrayBuffer(seg.audioBlobKey);
      if (ab) {
        buf = await audioEngine.decodeArrayBuffer(ab);
        rawBufferCacheRef.current.set(seg.audioBlobKey, buf);
      }
    }
    if (!buf) return;
    const preset = ACOUSTIC_PRESETS.find((p) => p.id === seg.acousticPreset)?.settings || DEFAULT_ACOUSTIC_SETTINGS;
    await audioEngine.playBuffer(buf, preset, 0, [], () => setIsPlaying(false));
    setIsPlaying(true);
  };

  // Transport Play / Pause / Stop / Seek / Export
  const handlePlay = async () => {
    if (!activeBuffer) return;
    await audioEngine.playBuffer(activeBuffer, acousticSettings, currentTime >= duration - 0.1 ? 0 : currentTime, activeMarkers, () => {
      setIsPlaying(false);
    });
    setIsPlaying(true);
  };

  const handlePause = () => {
    const pos = audioEngine.pause();
    setCurrentTime(pos);
    setIsPlaying(false);
  };

  const handleStop = () => {
    audioEngine.stopAllPlayback();
    setIsMultitrackPlaying(false);
    setCurrentTime(0);
    setIsPlaying(false);
  };

  const handleSeek = async (pos: number) => {
    setCurrentTime(pos);
    if (activeBuffer && isPlaying) {
      await audioEngine.playBuffer(activeBuffer, acousticSettings, pos, activeMarkers, () => {
        setIsPlaying(false);
      });
    }
  };

  const handleExportWav = async (targetBuffer?: AudioBuffer, targetSettings?: AcousticSettings, titleHint?: string) => {
    const buf = targetBuffer || activeBuffer;
    const cfg = targetSettings || acousticSettings;
    if (!buf) return;

    setIsExporting(true);
    try {
      const wavBlob = await audioEngine.renderWavWithEffects(buf, cfg, activeMarkers);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      const slug = (titleHint || activeCharacter.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.href = url;
      a.download = `vocalis-${slug}-${Date.now()}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const handleSelectArchivedTake = async (take: RecordedTake) => {
    let buf = rawBufferCacheRef.current.get(take.audioBlobKey);
    if (!buf) {
      const ab = await storage.getAudioArrayBuffer(take.audioBlobKey);
      if (ab) {
        buf = await audioEngine.decodeArrayBuffer(ab);
        rawBufferCacheRef.current.set(take.audioBlobKey, buf);
      }
    }
    if (!buf) return;

    setActiveTake(take);
    setActiveBuffer(buf);
    setAcousticSettings(take.acousticSettings);
    setLatestQaReport(take.qaReport || null);
    setDuration(buf.duration);
    setCurrentTime(0);

    await audioEngine.playBuffer(buf, take.acousticSettings, 0, [], () => setIsPlaying(false));
    setIsPlaying(true);
  };

  const handleRemasterActiveTake = async () => {
    if (!activeBuffer) return;
    await audioEngine.playBuffer(activeBuffer, acousticSettings, 0, activeMarkers, () => setIsPlaying(false));
    setIsPlaying(true);
  };

  const handleSaveArchiveSnapshot = async () => {
    if (!activeTake || !activeBuffer) return;
    const snapshot: RecordedTake = {
      ...activeTake,
      id: `take_remaster_${Date.now()}`,
      title: `${activeTake.title} [DSP Remaster]`,
      createdAt: Date.now(),
      acousticSettings: { ...acousticSettings },
    };
    await storage.saveTake(snapshot);
    setTakes((prev) => [snapshot, ...prev]);
    setActiveTake(snapshot);
  };

  // =========================================================================
  // V5.0 WORKFLOW, SOUND ASSET LIBRARY & MULTITRACK TIMELINE HANDLERS
  // =========================================================================

  const handleSelectWorkflowMode = (mode: ProductionWorkflowMode) => {
    setWorkflowMode(mode);
    if (mode === 'voice_only') setActiveSection('studio');
    else if (mode === 'sfx_only') setActiveSection('sound-design');
    else if (mode === 'complete_scene') setActiveSection('scene-director');
    else if (mode === 'manual_production') setActiveSection('multitrack');
  };

  const handleSaveSoundAsset = async (asset: SoundAsset) => {
    await storage.saveSoundAsset(asset);
    setSoundAssets((prev) => [asset, ...prev.filter((a) => a.id !== asset.id)]);
  };

  const handleImportAudioFile = async (file: File, category: SoundAssetCategory) => {
    if (file.size > 50 * 1024 * 1024) {
      setErrorBanner({
        message: `File "${file.name}" exceeds 50 MB limit.`,
        canBrowserPreview: false,
      });
      return;
    }
    try {
      const ab = await file.arrayBuffer();
      const decoded = await audioEngine.decodeArrayBuffer(ab);
      const blobKey = `import_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await storage.saveAudioBlob(blobKey, file);
      rawBufferCacheRef.current.set(blobKey, decoded);

      const ext = file.name.split('.').pop()?.toUpperCase() || 'AUDIO';
      const asset: SoundAsset = {
        id: `asset_imp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        category,
        prompt: `User-imported local recording (${file.name})`,
        provider: 'user_import',
        modelUsed: 'local_file',
        sourceFormat: `${ext} (${Math.round(decoded.sampleRate / 100) / 10} kHz)`,
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        duration: decoded.duration,
        audioBlobKey: blobKey,
        favorite: false,
        loopable: category === 'environmental_ambience',
        isImported: true,
        tags: ['imported', ext.toLowerCase()],
        createdAt: Date.now(),
      };
      await handleSaveSoundAsset(asset);
    } catch (err: any) {
      setErrorBanner({
        message: `Could not decode audio file "${file.name}": ${err?.message || 'Unsupported format'}`,
        canBrowserPreview: false,
      });
    }
  };

  const replaceClipsWithUndo = useCallback(
    (nextClips: TimelineClip[], recordUndo = true) => {
      if (recordUndo) {
        setTimelineUndoStack((prev) => [...prev.slice(-19), clips]);
        setTimelineRedoStack([]);
      }
      setClips(nextClips);
    },
    [clips]
  );

  const handleUndoTimeline = () => {
    if (timelineUndoStack.length === 0) return;
    const prevSnapshot = timelineUndoStack[timelineUndoStack.length - 1];
    setTimelineRedoStack((r) => [...r, clips]);
    setTimelineUndoStack((u) => u.slice(0, -1));
    setClips(prevSnapshot);
  };

  const handleRedoTimeline = () => {
    if (timelineRedoStack.length === 0) return;
    const nextSnapshot = timelineRedoStack[timelineRedoStack.length - 1];
    setTimelineUndoStack((u) => [...u, clips]);
    setTimelineRedoStack((r) => r.slice(0, -1));
    setClips(nextSnapshot);
  };

  const getDecodedBufferForKey = async (blobKey: string): Promise<AudioBuffer | null> => {
    let buf = rawBufferCacheRef.current.get(blobKey) || null;
    if (!buf) {
      const ab = await storage.getAudioArrayBuffer(blobKey);
      if (ab) {
        buf = await audioEngine.decodeArrayBuffer(ab);
        rawBufferCacheRef.current.set(blobKey, buf);
      }
    }
    return buf;
  };

  const handleSendAssetToTrack = async (
    asset: SoundAsset,
    trackId: Exclude<MultitrackTrackType, 'master_bus'>
  ) => {
    const trackClips = clips.filter((c) => c.trackId === trackId);
    const startAt = trackClips.reduce(
      (max, c) => Math.max(max, c.startTimeSec + c.durationSec),
      0
    );
    const decoded = await getDecodedBufferForKey(asset.audioBlobKey);
    const metrics = decoded ? analyzeAudioBuffer(decoded) : undefined;
    const newClip: TimelineClip = {
      id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      trackId,
      label: asset.name,
      elementType:
        trackId === 'environmental_ambience'
          ? 'ambience'
          : trackId === 'mechanical_sounds'
          ? 'mechanical'
          : trackId === 'anomalous_textures'
          ? 'anomalous_texture'
          : trackId === 'music_optional'
          ? 'music'
          : 'foley',
      provider: asset.provider,
      assetId: asset.id,
      audioBlobKey: asset.audioBlobKey,
      sourceFormat: asset.sourceFormat,
      sourceSampleRate: asset.sampleRate,
      startTimeSec: Number(startAt.toFixed(2)),
      durationSec: Number(asset.duration.toFixed(2)),
      trimStartSec: 0,
      trimEndSec: asset.duration,
      fadeInSec: trackId === 'environmental_ambience' ? 1.2 : 0.06,
      fadeOutSec: trackId === 'environmental_ambience' ? 1.5 : 0.14,
      fadeCurve: 'equal_power',
      crossfadeSec: 0,
      loop: asset.loopable,
      volume: 0.85,
      gainTrimDb: metrics ? metrics.recommendedGainTrimDb * 0.5 : 0,
      pan: 0,
      distanceMeters: 1.5,
      perspective: 'room_environment',
      duckOnDialogue: trackId !== 'radio_recording_fx',
      signalMetrics: metrics,
      soundPrompt: asset.prompt,
      status: 'ready',
    };
    replaceClipsWithUndo([...clips, newClip], true);
    setActiveSection('multitrack');
  };

  const generateSingleTimelineClip = async (
    clip: TimelineClip,
    contextPool: TimelineClip[] = clips
  ): Promise<TimelineClip> => {
    if (clip.elementType === 'silence') {
      return { ...clip, intentionalSilence: true, status: 'silence' };
    }

    try {
      if (clip.provider === 'local_dsp') {
        const token = (clip.localSfxToken || 'mic_click') as SfxTokenType;
        const { buffer, wavBlob } = await audioEngine.renderLocalSfxToBuffer(
          token,
          mixSettings.sampleRate
        );
        const blobKey = `localdsp_${clip.id}_${Date.now()}`;
        await storage.saveAudioBlob(blobKey, wavBlob);
        rawBufferCacheRef.current.set(blobKey, buffer);
        const metrics = analyzeAudioBuffer(buffer);
        return {
          ...clip,
          audioBlobKey: blobKey,
          sourceFormat: `DSP WAV (${mixSettings.sampleRate / 1000} kHz 24-bit)`,
          sourceSampleRate: buffer.sampleRate,
          durationSec: Number(buffer.duration.toFixed(2)),
          trimEndSec: buffer.duration,
          fadeCurve: clip.fadeCurve || 'linear',
          signalMetrics: metrics,
          status: 'ready',
          errorMessage: undefined,
        };
      }

      if (clip.provider === 'gemini_tts') {
        const text = applyPronunciationDictionary(
          clip.spokenText || '',
          activeProject.pronunciationRules
        );
        if (!text.trim()) throw new Error('Spoken dialogue text is empty.');

        // Build performance continuity directive using adjacent dialogue turns + continuity metrics
        const sameTrackOrDialogue = contextPool
          .filter((c) => c.elementType === 'dialogue' || c.elementType === 'vocal_expression')
          .sort((a, b) => a.startTimeSec - b.startTimeSec);
        const idx = sameTrackOrDialogue.findIndex((c) => c.id === clip.id);
        const prevLine = idx > 0 ? sameTrackOrDialogue[idx - 1] : null;
        const cont = clip.continuityState;
        const continuityNotes = [
          clip.performanceStyle || `${clip.emotion || 'composed'}, ${clip.physicalState || 'rested'}`,
          cont
            ? `Maintain continuous human delivery: ${cont.emotion}, composure ${cont.composure}/100, fatigue ${cont.fatigue}/100, intensity ${cont.speakingIntensity}/100.`
            : '',
          prevLine?.spokenText
            ? `Continuing seamlessly right after ${prevLine.speakerName || 'previous speaker'} said: "${prevLine.spokenText.slice(0, 80)}". Do not reset vocal energy.`
            : '',
        ]
          .filter(Boolean)
          .join(' ');

        const { data } = await safeFetchJson<any>('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            style: continuityNotes.slice(0, 580),
            voiceId: clip.voiceId || 'Charon',
            model: activeModel,
          }),
        });

        const blobKey = `mt_tts_${clip.id}_${Date.now()}`;
        await storage.saveBase64WavAsBlob(blobKey, data.audioBase64, 'audio/wav');
        const decoded = await audioEngine.decodeBase64Audio(data.audioBase64);
        rawBufferCacheRef.current.set(blobKey, decoded);
        const metrics = analyzeAudioBuffer(decoded);
        return {
          ...clip,
          audioBlobKey: blobKey,
          sourceFormat: `Gemini WAV (${Math.round(decoded.sampleRate / 100) / 10} kHz)`,
          sourceSampleRate: decoded.sampleRate,
          durationSec: Number(decoded.duration.toFixed(2)),
          trimEndSec: decoded.duration,
          fadeCurve: clip.fadeCurve || 'equal_power',
          gainTrimDb: metrics.recommendedGainTrimDb,
          signalMetrics: metrics,
          status: 'ready',
          errorMessage: undefined,
        };
      }

      if (clip.provider === 'elevenlabs_sfx' || clip.provider === 'stable_audio') {
        const promptText = (clip.soundPrompt || '').trim();
        if (!promptText) throw new Error('Sound prompt is empty.');

        // Check local cache first so we never burn duplicate credits
        const cached = await storage.findCachedSoundAsset(
          clip.provider,
          promptText,
          clip.durationSec
        );
        if (cached) {
          const decoded = await getDecodedBufferForKey(cached.audioBlobKey);
          const metrics = decoded ? analyzeAudioBuffer(decoded) : undefined;
          return {
            ...clip,
            assetId: cached.id,
            audioBlobKey: cached.audioBlobKey,
            sourceFormat: cached.sourceFormat,
            sourceSampleRate: cached.sampleRate,
            durationSec: Number(Math.max(clip.durationSec, cached.duration).toFixed(2)),
            trimEndSec: cached.duration,
            fadeCurve: clip.fadeCurve || 'equal_power',
            signalMetrics: metrics,
            status: 'ready',
            errorMessage: undefined,
          };
        }

        const { data } = await safeFetchJson<any>('/api/audio/sfx', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: clip.provider,
            prompt: promptText,
            durationSeconds: clip.durationSec,
            loop: Boolean(clip.loop),
            preferredQuality: String(mixSettings.sampleRate),
          }),
        });

        const blobKey = `mt_sfx_${clip.id}_${Date.now()}`;
        await storage.saveBase64AudioAsBlob(blobKey, data.audioBase64, data.mimeType || 'audio/wav');
        const ab = await storage.getAudioArrayBuffer(blobKey);
        if (!ab) throw new Error('Could not persist generated sound.');
        const decoded = await audioEngine.decodeArrayBuffer(ab);
        rawBufferCacheRef.current.set(blobKey, decoded);
        const metrics = analyzeAudioBuffer(decoded);

        const asset: SoundAsset = {
          id: `asset_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: clip.label,
          category:
            clip.elementType === 'ambience'
              ? 'environmental_ambience'
              : clip.elementType === 'mechanical'
              ? 'mechanical_sounds'
              : clip.elementType === 'anomalous_texture'
              ? 'anomalous_ambience'
              : 'foley_physical',
          prompt: promptText,
          provider: clip.provider,
          modelUsed: data.modelUsed || clip.provider,
          sourceFormat: data.sourceFormat || `${decoded.sampleRate} Hz`,
          sampleRate: decoded.sampleRate,
          channels: decoded.numberOfChannels,
          duration: decoded.duration,
          audioBlobKey: blobKey,
          favorite: false,
          loopable: Boolean(clip.loop),
          isImported: false,
          promptHash: hashAssetPrompt(clip.provider, promptText, clip.durationSec),
          tags: ['scene-director', clip.elementType],
          createdAt: Date.now(),
        };
        await handleSaveSoundAsset(asset);

        return {
          ...clip,
          assetId: asset.id,
          audioBlobKey: blobKey,
          sourceFormat: asset.sourceFormat,
          sourceSampleRate: decoded.sampleRate,
          durationSec: clip.loop ? clip.durationSec : Number(decoded.duration.toFixed(2)),
          trimEndSec: decoded.duration,
          fadeCurve: clip.fadeCurve || 'equal_power',
          signalMetrics: metrics,
          status: 'ready',
          errorMessage: undefined,
        };
      }

      return clip;
    } catch (err: any) {
      return {
        ...clip,
        status: 'error',
        errorMessage: err?.message || 'Generation failed',
      };
    }
  };

  const handleSendPlanToMultitrack = async (
    plan: SceneProductionPlan,
    autoGenerateAll: boolean
  ) => {
    const newClips: TimelineClip[] = plan.elements.map((el: ScenePlanElement) => {
      const matchedChar = plan.detectedCharacters.find(
        (c) =>
          el.speakerName &&
          c.name.toLowerCase() === el.speakerName.toLowerCase()
      );
      const label =
        el.provider === 'gemini_tts'
          ? `${el.speakerName || 'Speaker'}: ${(el.spokenText || '').slice(0, 34)}`
          : el.provider === 'local_dsp'
          ? `Hardware: ${el.localSfxToken || 'cue'}`
          : (el.soundPrompt || el.elementType).slice(0, 38);

      return {
        id: `clip_${el.id}`,
        trackId: el.trackType,
        label,
        elementType: el.elementType,
        provider: el.provider,
        startTimeSec: el.startTimeSec,
        durationSec: el.durationSec,
        trimStartSec: 0,
        trimEndSec: el.durationSec,
        fadeInSec: el.fadeInSec,
        fadeOutSec: el.fadeOutSec,
        fadeCurve: 'equal_power',
        crossfadeSec: 0,
        loop: el.loop,
        volume: el.volume,
        gainTrimDb: 0,
        pan: el.pan,
        distanceMeters: el.distanceMeters,
        perspective: el.perspective,
        duckOnDialogue: el.duckOnDialogue,
        allowOverlap: el.allowOverlap,
        intentionalSilence: el.intentionalSilence || el.elementType === 'silence',
        continuityState: el.performanceContinuity,
        speakerName: el.speakerName,
        voiceId: matchedChar?.assignedVoiceId || 'Charon',
        spokenText: el.spokenText,
        emotion: el.emotion,
        physicalState: el.physicalState,
        performanceStyle: el.performanceStyle,
        soundPrompt: el.soundPrompt,
        localSfxToken: el.localSfxToken,
        status: el.elementType === 'silence' ? 'silence' : 'planned',
      };
    });

    if (plan.recommendedPerspective) {
      setSharedBusSettings((prev) => ({
        ...prev,
        devicePerspectiveId: plan.recommendedPerspective,
      }));
    }

    replaceClipsWithUndo(newClips, true);
    setActiveSection('multitrack');

    if (!autoGenerateAll) return;

    setIsBatchGenerating(true);
    let working = [...newClips];
    for (let i = 0; i < working.length; i++) {
      const target = working[i];
      if (target.elementType === 'silence') continue;
      setBatchProgressLabel(`Generating ${i + 1}/${working.length}: ${target.label.slice(0, 26)}`);
      working[i] = { ...target, status: 'generating' };
      setClips([...working]);
      const completed = await generateSingleTimelineClip(target, working);
      working[i] = completed;
      setClips([...working]);
    }

    // In Professional Production mode, automatically tighten silence padding, match loudness, & span ambience
    if (qualityMode === 'professional_production') {
      working = recalculateContinuousTimeline(working, true);
      setClips([...working]);
    }

    setIsBatchGenerating(false);
    setBatchProgressLabel(null);
  };

  const handleGenerateMissingClips = async () => {
    setIsBatchGenerating(true);
    let updated = [...clips];
    for (let i = 0; i < updated.length; i++) {
      const c = updated[i];
      if (c.status !== 'planned' || c.elementType === 'silence') continue;
      setBatchProgressLabel(`Generating ${i + 1}/${updated.length}`);
      updated[i] = { ...c, status: 'generating' };
      setClips([...updated]);
      updated[i] = await generateSingleTimelineClip(c, updated);
      setClips([...updated]);
    }
    if (qualityMode === 'professional_production') {
      updated = recalculateContinuousTimeline(updated, true);
      setClips([...updated]);
    }
    setIsBatchGenerating(false);
    setBatchProgressLabel(null);
  };

  const handleRegenerateClip = async (clipId: string) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return;
    setClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, status: 'generating', errorMessage: undefined } : c))
    );
    const updated = await generateSingleTimelineClip(target, clips);
    setClips((prev) => prev.map((c) => (c.id === clipId ? updated : c)));
  };

  const handleRecalculateContinuity = () => {
    const tightened = recalculateContinuousTimeline(clips, true);
    replaceClipsWithUndo(tightened, true);
  };

  const collectRenderableClips = async (): Promise<MultitrackRenderClip[]> => {
    const result: MultitrackRenderClip[] = [];
    for (const clip of clips) {
      if (clip.status !== 'ready' || !clip.audioBlobKey) continue;
      const buf = await getDecodedBufferForKey(clip.audioBlobKey);
      if (buf) result.push({ clip, buffer: buf });
    }
    return result;
  };

  const handleRunAiPostProduction = async (): Promise<PostProductionPlan> => {
    const analyzedClips = [...clips];
    for (let i = 0; i < analyzedClips.length; i++) {
      const c = analyzedClips[i];
      if (c.status === 'ready' && c.audioBlobKey && !c.signalMetrics) {
        const buf = await getDecodedBufferForKey(c.audioBlobKey);
        if (buf) {
          analyzedClips[i] = { ...c, signalMetrics: analyzeAudioBuffer(buf) };
        }
      }
    }
    setClips(analyzedClips);

    const readyMeta = analyzedClips
      .filter((c) => c.status === 'ready' && c.elementType !== 'silence')
      .map((c) => ({
        clipId: c.id,
        trackId: c.trackId,
        elementType: c.elementType,
        label: c.label,
        startTimeSec: c.startTimeSec,
        durationSec: c.durationSec,
        rmsDb: c.signalMetrics?.rmsDb ?? -22,
        peakDb: c.signalMetrics?.peakDb ?? -6,
        leadingSilenceSec: c.signalMetrics?.leadingSilenceSec ?? 0,
        trailingSilenceSec: c.signalMetrics?.trailingSilenceSec ?? 0,
        clippingSamples: c.signalMetrics?.clippingSamples ?? 0,
        pan: c.pan,
        loop: Boolean(c.loop),
        spokenText: c.spokenText,
        soundPrompt: c.soundPrompt,
      }));

    if (readyMeta.length === 0) {
      throw new Error('Generate or assign at least one ready audio clip before running Post-Production.');
    }

    const { data } = await safeFetchJson<PostProductionPlan>('/api/scene/post-produce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sceneTitle: activeScenePlan?.sceneTitle || activeProject.name,
        globalPerspective: sharedBusSettings.devicePerspectiveId,
        sharedRoomProfile: sharedBusSettings.sharedRoomProfile,
        clipsMetadata: readyMeta,
      }),
    });
    setLatestPostPlan(data);
    return data;
  };

  const handleApplyPostProductionPlan = (plan: PostProductionPlan) => {
    const decisionMap = new Map(plan.clipDecisions.map((d) => [d.clipId, d]));
    const updatedClips = clips.map((c) => {
      const d = decisionMap.get(c.id);
      if (!d) return c;
      const safeTrimIn = Math.max(0, d.trimStartSec ?? c.trimStartSec);
      const rawDur = c.signalMetrics?.durationSec || c.durationSec;
      const safeTrimOut =
        d.trimEndSec > safeTrimIn ? Math.min(rawDur, d.trimEndSec) : c.trimEndSec;
      const nextDur = c.loop
        ? c.durationSec
        : Math.max(0.2, Number((safeTrimOut - safeTrimIn).toFixed(3)));
      return {
        ...c,
        startTimeSec: Math.max(0, Number(d.startTimeSec.toFixed(3))),
        trimStartSec: Number(safeTrimIn.toFixed(3)),
        trimEndSec: Number(safeTrimOut.toFixed(3)),
        durationSec: nextDur,
        fadeInSec: Math.max(0.015, d.fadeInSec),
        fadeOutSec: Math.max(0.02, d.fadeOutSec),
        fadeCurve: d.fadeCurve || 'equal_power',
        gainTrimDb: Math.max(-12, Math.min(12, d.gainTrimDb)),
        reverbSend: Math.max(0, Math.min(1, d.reverbSend)),
        pan: Math.max(-1, Math.min(1, d.pan)),
        duckOnDialogue: d.duckOnDialogue,
      };
    });

    replaceClipsWithUndo(updatedClips, true);

    if (plan.ambienceAutomation?.length) {
      const autoPts = plan.ambienceAutomation.map((pt, i) => ({
        id: `auto_amb_${Date.now()}_${i}`,
        timeSec: pt.timeSec,
        volume: pt.volume,
        pan: pt.pan,
      }));
      setTracks((prev) =>
        prev.map((t) =>
          t.id === 'environmental_ambience' ? { ...t, automationPoints: autoPts } : t
        )
      );
    }

    setSharedBusSettings((prev) => ({
      ...prev,
      devicePerspectiveId: plan.recommendedPerspective || prev.devicePerspectiveId,
      sharedRoomProfile: (plan.recommendedRoomProfile as RoomImpulseProfile) || prev.sharedRoomProfile,
    }));
  };

  const handleRunQualityAudit = async (): Promise<SceneQaAuditReport> => {
    const renderClips = await collectRenderableClips();
    if (renderClips.length === 0) {
      throw new Error('No ready audio clips available to audit.');
    }
    const { buffer } = await audioEngine.renderMultitrackMix(
      tracks,
      renderClips,
      mixSettings,
      'master',
      sharedBusSettings,
      qualityMode
    );
    const report = runSceneQualityAudit(buffer, clips, tracks, sharedBusSettings);
    setLatestAuditReport(report);
    return report;
  };

  const handlePlayTimeline = async (fromTimeSec = 0) => {
    const renderClips = await collectRenderableClips();
    if (renderClips.length === 0) return;
    setIsMultitrackPlaying(true);
    setIsPlaying(true);
    await audioEngine.playMultitrackMix(
      tracks,
      renderClips,
      mixSettings,
      fromTimeSec,
      () => {
        setIsMultitrackPlaying(false);
        setIsPlaying(false);
      },
      sharedBusSettings,
      qualityMode,
      regionLoop
    );
  };

  const handleStopTimeline = () => {
    audioEngine.stopAllPlayback();
    setIsMultitrackPlaying(false);
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleExportStem = async (stemMode: MultitrackStemMode) => {
    const renderClips = await collectRenderableClips();
    if (renderClips.length === 0) return;
    const { wavBlob } = await audioEngine.renderMultitrackMix(
      tracks,
      renderClips,
      mixSettings,
      stemMode,
      sharedBusSettings,
      qualityMode
    );
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    const titleSlug = (activeScenePlan?.sceneTitle || activeProject.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `vocalis-${titleSlug}-${stemMode}-${mixSettings.sampleRate / 1000}k-${mixSettings.bitDepth}bit.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportFullBundle = async () => {
    const json = await storage.exportProjectBundle(
      activeProject,
      takes.filter((t) => t.projectId === activeProject.id),
      customCharacters,
      {
        id: activeProject.id,
        projectId: activeProject.id,
        tracks,
        clips,
        mixSettings,
        sharedBusSettings,
        qualityMode,
        activePlan: activeScenePlan,
        postProductionPlan: latestPostPlan,
        updatedAt: Date.now(),
      }
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.vocalis.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const showRightInspector =
    activeSection === 'studio' || activeSection === 'acoustic-lab' || activeSection === 'performance-director';

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0b0c0e] text-[#eceef2] overflow-hidden">
      <Header
        projects={projects}
        activeProject={activeProject}
        onSelectProject={async (id) => {
          setActiveProjectId(id);
          const mt = await storage.getMultitrackSession(id);
          if (mt) {
            setTracks(mt.tracks?.length ? mt.tracks : DEFAULT_MULTITRACK_TRACKS);
            setClips(mt.clips || []);
            setMixSettings(mt.mixSettings || DEFAULT_MASTER_MIX_SETTINGS);
            setSharedBusSettings(mt.sharedBusSettings || DEFAULT_SHARED_BUS_SETTINGS);
            setQualityMode(mt.qualityMode || 'professional_production');
            setActiveScenePlan(mt.activePlan || null);
            setLatestPostPlan(mt.postProductionPlan || null);
          } else {
            setTracks(DEFAULT_MULTITRACK_TRACKS);
            setClips([]);
            setMixSettings(DEFAULT_MASTER_MIX_SETTINGS);
            setSharedBusSettings(DEFAULT_SHARED_BUS_SETTINGS);
            setQualityMode('professional_production');
            setActiveScenePlan(null);
            setLatestPostPlan(null);
          }
        }}
        onCreateProject={async (name) => {
          const proj: ProjectData = {
            ...createInitialProject(),
            id: `proj_${Date.now()}`,
            name,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          await storage.saveProject(proj);
          setProjects((prev) => [proj, ...prev]);
          setActiveProjectId(proj.id);
        }}
        onExportProjectJson={handleExportFullBundle}
        onLoadBenchmark={handleLoadBenchmark}
        activeMode={activeProject.activeMode}
        onSelectMode={(mode: GenerationMode) => {
          updateActiveProject((p) => ({ ...p, activeMode: mode }));
          if (mode === 'scene') setActiveSection('scene-studio');
          if (mode === 'remaster') setActiveSection('acoustic-lab');
        }}
        workflowMode={workflowMode}
        onSelectWorkflowMode={handleSelectWorkflowMode}
        providerStatuses={providerStatuses}
        sessionSampleRate={mixSettings.sampleRate}
        sessionBitDepth={mixSettings.bitDepth}
        onOpenSettings={() => setActiveSection('settings')}
        activeModel={activeModel}
        onSynthesize={() => {
          if (activeSection === 'multitrack' || activeSection === 'mixing-mastering') {
            handlePlayTimeline(0);
          } else {
            handleSynthesize();
          }
        }}
        isGenerating={isGenerating || isStitching || isBatchGenerating}
        onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
        characterName={activeCharacter.name}
        voiceId={effectiveVoiceId}
      />

      {/* Main 3-Column DAW Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <SidebarNav
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          activeMode={activeProject.activeMode}
          onSelectMode={(mode) => updateActiveProject((p) => ({ ...p, activeMode: mode }))}
          workflowMode={workflowMode}
          onSelectWorkflowMode={handleSelectWorkflowMode}
          takesCount={takes.length}
          customVoicesCount={customVoices.length}
          segmentsCount={activeProject.segments.length}
          timelineClipsCount={clips.length}
          soundAssetsCount={soundAssets.length}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        {/* Center Main Canvas */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0b0c0e] overflow-hidden">
          {errorBanner && (
            <div className="mx-4 mt-3 px-3 py-2 bg-[#231414] border border-[#5b2a2a] rounded-sm flex flex-wrap items-center justify-between gap-2 text-xs text-[#eeb2b2]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorBanner.message}</span>
              </div>
              <div className="flex items-center gap-2">
                {errorBanner.canBrowserPreview && (
                  <button
                    onClick={() => {
                      audioEngine.synthesizeBrowserPreview(
                        activeProject.plainScript,
                        () => setIsPlaying(true),
                        () => setIsPlaying(false)
                      );
                    }}
                    className="h-7 px-2.5 bg-[#2d1d1d] hover:bg-[#3d2828] border border-[#6a3a3a] rounded-xs text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>Play Limited Browser Speech Preview</span>
                  </button>
                )}
                <button
                  onClick={() => setErrorBanner(null)}
                  className="p-1 text-[#b88989] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {activeSection === 'scene-director' && (
            <SceneDirectorView
              workflowMode={workflowMode}
              qualityMode={qualityMode}
              onChangeQualityMode={setQualityMode}
              providerStatuses={providerStatuses}
              characters={allCharacters}
              voices={allVoices}
              activePlan={activeScenePlan}
              onSavePlan={setActiveScenePlan}
              onSendPlanToMultitrack={handleSendPlanToMultitrack}
              isBatchGenerating={isBatchGenerating}
              batchProgressLabel={batchProgressLabel}
              existingClips={clips}
            />
          )}

          {activeSection === 'multitrack' && (
            <MultitrackTimelineView
              sceneTitle={activeScenePlan?.sceneTitle || activeProject.name}
              sampleRate={mixSettings.sampleRate}
              bitDepth={mixSettings.bitDepth}
              tracks={tracks}
              clips={clips}
              soundAssets={soundAssets}
              voices={allVoices}
              isPlaying={isMultitrackPlaying}
              currentTime={currentTime}
              qualityMode={qualityMode}
              onChangeQualityMode={setQualityMode}
              onUpdateTrack={(trackId, patch) =>
                setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, ...patch } : t)))
              }
              onUpdateClip={(clipId, patch) =>
                setClips((prev) => prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)))
              }
              onReplaceAllClips={replaceClipsWithUndo}
              onDeleteClip={(clipId) =>
                replaceClipsWithUndo(clips.filter((c) => c.id !== clipId), true)
              }
              onAddClipToTrack={(trackId) => {
                const startAt = clips
                  .filter((c) => c.trackId === trackId)
                  .reduce((m, c) => Math.max(m, c.startTimeSec + c.durationSec), 0);
                const isDialogue = trackId === 'dialogue_primary' || trackId === 'dialogue_secondary';
                const newClip: TimelineClip = {
                  id: `clip_${Date.now()}`,
                  trackId,
                  label: isDialogue ? 'New Dialogue Line' : 'New Sound Event',
                  elementType: isDialogue
                    ? 'dialogue'
                    : trackId === 'environmental_ambience'
                    ? 'ambience'
                    : trackId === 'mechanical_sounds'
                    ? 'mechanical'
                    : 'foley',
                  provider: isDialogue
                    ? 'gemini_tts'
                    : trackId === 'environmental_ambience' || trackId === 'anomalous_textures'
                    ? 'stable_audio'
                    : 'elevenlabs_sfx',
                  startTimeSec: Number(startAt.toFixed(1)),
                  durationSec: isDialogue ? 4.0 : 5.0,
                  trimStartSec: 0,
                  trimEndSec: 4.0,
                  fadeInSec: 0.05,
                  fadeOutSec: 0.1,
                  fadeCurve: 'equal_power',
                  crossfadeSec: 0,
                  loop: trackId === 'environmental_ambience',
                  volume: 0.9,
                  gainTrimDb: 0,
                  pan: 0,
                  distanceMeters: isDialogue ? 0.5 : 1.8,
                  perspective: isDialogue ? 'digital_voice_recorder' : 'room_environment',
                  duckOnDialogue: !isDialogue,
                  spokenText: isDialogue ? 'Report your position on sub-level two.' : undefined,
                  voiceId: isDialogue ? effectiveVoiceId : undefined,
                  soundPrompt: !isDialogue
                    ? 'Heavy metal security door closing smoothly in an empty underground concrete corridor, close microphone recording. Isolated sound effect, no music.'
                    : undefined,
                  status: 'planned',
                };
                replaceClipsWithUndo([...clips, newClip], true);
              }}
              onRegenerateClip={handleRegenerateClip}
              onAssignAssetToClip={async (clipId, asset) => {
                const decoded = await getDecodedBufferForKey(asset.audioBlobKey);
                const metrics = decoded ? analyzeAudioBuffer(decoded) : undefined;
                replaceClipsWithUndo(
                  clips.map((c) =>
                    c.id === clipId
                      ? {
                          ...c,
                          assetId: asset.id,
                          audioBlobKey: asset.audioBlobKey,
                          sourceFormat: asset.sourceFormat,
                          sourceSampleRate: asset.sampleRate,
                          durationSec: asset.duration,
                          trimStartSec: 0,
                          trimEndSec: asset.duration,
                          signalMetrics: metrics,
                          status: 'ready',
                          errorMessage: undefined,
                        }
                      : c
                  ),
                  true
                );
              }}
              onPlayTimeline={handlePlayTimeline}
              onStopTimeline={handleStopTimeline}
              onGenerateMissingClips={handleGenerateMissingClips}
              isBatchGenerating={isBatchGenerating}
              onGoToMixing={() => setActiveSection('mixing-mastering')}
              onUndoTimeline={handleUndoTimeline}
              onRedoTimeline={handleRedoTimeline}
              canUndoTimeline={timelineUndoStack.length > 0}
              canRedoTimeline={timelineRedoStack.length > 0}
              onRecalculateContinuity={handleRecalculateContinuity}
              onRunAiPostProduction={handleRunAiPostProduction}
              onApplyPostProductionPlan={handleApplyPostProductionPlan}
              latestPostPlan={latestPostPlan}
              onRunQualityAudit={handleRunQualityAudit}
              latestAuditReport={latestAuditReport}
              regionLoop={regionLoop}
              onChangeRegionLoop={setRegionLoop}
            />
          )}

          {activeSection === 'sound-design' && (
            <SoundDesignLabView
              providerStatuses={providerStatuses}
              onSaveSoundAsset={handleSaveSoundAsset}
              onSendAssetToTrack={handleSendAssetToTrack}
              onGoToSettings={() => setActiveSection('settings')}
            />
          )}

          {activeSection === 'mixing-mastering' && (
            <MixingMasteringView
              tracks={tracks}
              clips={clips}
              mixSettings={mixSettings}
              sharedBusSettings={sharedBusSettings}
              qualityMode={qualityMode}
              isPlaying={isMultitrackPlaying}
              onUpdateTrack={(trackId, patch) =>
                setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, ...patch } : t)))
              }
              onUpdateMixSettings={(patch) =>
                setMixSettings((prev) => ({ ...prev, ...patch }))
              }
              onUpdateSharedBusSettings={(patch) =>
                setSharedBusSettings((prev) => ({ ...prev, ...patch }))
              }
              onChangeQualityMode={setQualityMode}
              onPlayMix={() => handlePlayTimeline(0)}
              onStopMix={handleStopTimeline}
              onExportStem={handleExportStem}
              onExportProjectJson={handleExportFullBundle}
            />
          )}

          {activeSection === 'studio' && (
            <div className="flex-1 flex flex-col p-4 min-h-0 overflow-y-auto gap-3">
              <ScriptEditor
                script={activeProject.plainScript}
                onChangeScript={handleScriptChangeWithUndo}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                model={activeModel}
                emotion={emotion}
                physicalState={physicalState}
                context={context}
                pronunciationRules={activeProject.pronunciationRules}
                onApplyDictionary={() => {
                  const applied = applyPronunciationDictionary(
                    activeProject.plainScript,
                    activeProject.pronunciationRules
                  );
                  if (applied !== activeProject.plainScript) {
                    handleScriptChangeWithUndo(applied);
                  }
                }}
                onApplyLocalRealism={() => {
                  const updated = applyContextSensitiveRealism(
                    activeProject.plainScript,
                    emotion.primary,
                    physicalState,
                    activeModel
                  );
                  if (updated !== activeProject.plainScript) {
                    handleScriptChangeWithUndo(updated);
                  }
                }}
                onAiPolishScript={handleAiPolishScript}
                isPolishing={isPolishing}
                polishNote={polishNote}
                characterName={activeCharacter.name}
                characterRole={activeCharacter.role}
                strippedTagWarnings={strippedWarnings}
              />
            </div>
          )}

          {activeSection === 'voice-library' && (
            <VoiceLibraryView
              voices={allVoices}
              activeVoiceId={effectiveVoiceId}
              favoriteVoiceIds={favoriteVoiceIds}
              isLoadingRemote={isLoadingVoices}
              remoteError={voicesSyncError}
              onRefreshRemoteVoices={refreshRemoteVoices}
              onSelectVoice={(voice) => {
                setActiveVoiceOverride(voice.id);
                setActiveSection('studio');
              }}
              onToggleFavorite={(vid) => {
                const next = favoriteVoiceIds.includes(vid)
                  ? favoriteVoiceIds.filter((x) => x !== vid)
                  : [...favoriteVoiceIds, vid];
                setFavoriteVoiceIds(next);
                storage.setPref('favoriteVoiceIds', next);
              }}
              onSendToVoiceForgeRemix={(voice) => {
                setRemixSeedVoice(voice);
                setActiveSection('character-designer');
              }}
            />
          )}

          {activeSection === 'character-designer' && (
            <VoiceForge
              characters={allCharacters}
              activeCharacterId={activeCharacter.id}
              customVoices={customVoices}
              allVoices={allVoices}
              remixSeedVoice={remixSeedVoice}
              onSelectCharacter={loadCharacterIntoStudio}
              onSaveCharacter={async (char) => {
                await storage.saveCharacter(char);
                setCustomCharacters((prev) => [char, ...prev.filter((c) => c.id !== char.id)]);
              }}
              onDeleteCharacter={async (id) => {
                await storage.deleteCharacter(id);
                setCustomCharacters((prev) => prev.filter((c) => c.id !== id));
              }}
              onSaveCustomVoice={async (voice) => {
                await storage.saveCustomVoice(voice);
                setCustomVoices((prev) => [voice, ...prev.filter((v) => v.id !== voice.id)]);
              }}
              onDeleteCustomVoice={async (vid) => {
                fetch(`/api/voices/${encodeURIComponent(vid)}`, { method: 'DELETE' }).catch(() => {});
                await storage.deleteCustomVoice(vid);
                setCustomVoices((prev) => prev.filter((v) => v.id !== vid));
              }}
            />
          )}

          {activeSection === 'performance-director' && (
            <PerformanceDirectorView
              activeCharacter={activeCharacter}
              currentScript={activeProject.plainScript}
              onApplyDirectorResult={(res: DirectorAnalysisResult) => {
                setEmotion({
                  primary: res.recommendedEmotion,
                  secondary: res.recommendedSecondaryEmotion as any,
                  blendWeight: res.recommendedSecondaryEmotion ? 0.35 : 0,
                  intensity: 0.65,
                });
                setPhysicalState(res.recommendedPhysicalState);
                setContext(res.recommendedContext);
                setPerformanceControls((prev) => ({ ...prev, ...(res.performanceAdjustments || {}) }));
                setDirectorNoteOverride(res.conciseSpeechStyle);
                handleSelectAcousticPreset(res.recommendedAcousticPreset);
                setActiveSection('studio');
              }}
              onGenerateSceneSegmentsFromBeats={(res: DirectorAnalysisResult) => {
                const newSegs: DialogueSegment[] = (res.segmentProgression || []).map((beat, idx) => ({
                  id: `seg_dir_${Date.now()}_${idx}`,
                  order: idx,
                  characterId: activeCharacter.id,
                  characterName: activeCharacter.name,
                  voiceId: effectiveVoiceId,
                  dialogue: beat.directionNote,
                  emotion: { primary: beat.emotion, blendWeight: 0, intensity: 0.6 },
                  physicalState: beat.physicalState,
                  context: res.recommendedContext,
                  performanceNote: beat.phase,
                  performanceControls: { ...performanceControls, ...(res.performanceAdjustments || {}) },
                  pauseAfterMs: 320,
                  acousticPreset: res.recommendedAcousticPreset,
                  sfxCues: [],
                  volume: 1.0,
                  mute: false,
                  solo: false,
                  status: 'idle',
                }));
                updateActiveProject((p) => ({ ...p, segments: newSegs }));
                setActiveSection('scene-studio');
              }}
            />
          )}

          {activeSection === 'scene-studio' && (
            <SceneStudioView
              segments={activeProject.segments}
              characters={allCharacters}
              onChangeSegments={(nextSegs) => updateActiveProject((p) => ({ ...p, segments: nextSegs }))}
              onSynthesizeSegment={handleSynthesizeSegment}
              onSynthesizeAllAndStitch={handleSynthesizeAllAndStitch}
              onSynthesizeNativeTwoSpeaker={handleSynthesizeNativeTwoSpeaker}
              onPlaySegment={handlePlaySegment}
              isStitching={isStitching}
            />
          )}

          {activeSection === 'acoustic-lab' && (
            <AcousticRack
              settings={acousticSettings}
              onSelectPreset={handleSelectAcousticPreset}
              onUpdate={handleUpdateAcoustic}
              onRemasterActive={handleRemasterActiveTake}
              hasActiveAudio={Boolean(activeBuffer)}
            />
          )}

          {activeSection === 'sound-library' && (
            <SoundLibraryView
              activeModel={activeModel}
              soundAssets={soundAssets}
              onImportAudioFile={handleImportAudioFile}
              onToggleFavoriteAsset={async (assetId) => {
                const updated = soundAssets.map((a) =>
                  a.id === assetId ? { ...a, favorite: !a.favorite } : a
                );
                setSoundAssets(updated);
                const found = updated.find((a) => a.id === assetId);
                if (found) await storage.saveSoundAsset(found);
              }}
              onDeleteAsset={async (asset) => {
                await storage.deleteSoundAsset(asset);
                setSoundAssets((prev) => prev.filter((a) => a.id !== asset.id));
              }}
              onRenameAsset={async (assetId, name) => {
                const updated = soundAssets.map((a) => (a.id === assetId ? { ...a, name } : a));
                setSoundAssets(updated);
                const found = updated.find((a) => a.id === assetId);
                if (found) await storage.saveSoundAsset(found);
              }}
              onSendAssetToTrack={handleSendAssetToTrack}
              onInsertIntoScript={(token) => {
                handleScriptChangeWithUndo(`${activeProject.plainScript.trim()} ${token}`.trim());
                setActiveSection('studio');
              }}
              onOpenSoundLab={() => setActiveSection('sound-design')}
            />
          )}

          {activeSection === 'archives' && (
            <ClipLibrary
              takes={takes}
              folders={activeProject.folders}
              activeTakeId={activeTake?.id || null}
              onSelectTake={handleSelectArchivedTake}
              onRenameTake={async (takeId, newTitle) => {
                const updated = takes.map((t) => (t.id === takeId ? { ...t, title: newTitle } : t));
                setTakes(updated);
                const found = updated.find((t) => t.id === takeId);
                if (found) await storage.saveTake(found);
              }}
              onDeleteTake={async (take) => {
                await storage.deleteTake(take);
                setTakes((prev) => prev.filter((t) => t.id !== take.id));
                if (activeTake?.id === take.id) {
                  setActiveTake(null);
                  setActiveBuffer(null);
                }
              }}
              onExportTakeWav={async (take) => {
                let buf = rawBufferCacheRef.current.get(take.audioBlobKey);
                if (!buf) {
                  const ab = await storage.getAudioArrayBuffer(take.audioBlobKey);
                  if (ab) buf = await audioEngine.decodeArrayBuffer(ab);
                }
                if (buf) await handleExportWav(buf, take.acousticSettings, take.title);
              }}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsAndQaView
              activeModel={activeModel}
              onChangeModel={(m) => {
                setActiveModel(m);
                storage.setPref('activeModel', m);
              }}
              autosaveEnabled={autosaveEnabled}
              onToggleAutosave={setAutosaveEnabled}
              pronunciationRules={activeProject.pronunciationRules}
              onChangeRules={(rules: PronunciationRule[]) =>
                updateActiveProject((p) => ({ ...p, pronunciationRules: rules }))
              }
              activeCharacter={activeCharacter}
              latestQaReport={latestQaReport}
              providerStatuses={providerStatuses}
              onRefreshProviders={refreshProviderStatuses}
            />
          )}
        </main>

        {/* Right Performance & DSP Inspector */}
        {showRightInspector && (
          <RightInspector
            emotion={emotion}
            onChangeEmotion={setEmotion}
            physicalState={physicalState}
            onChangePhysicalState={setPhysicalState}
            context={context}
            onChangeContext={setContext}
            performance={performanceControls}
            onChangePerformance={setPerformanceControls}
            acousticSettings={acousticSettings}
            onSelectAcousticPreset={handleSelectAcousticPreset}
            onUpdateAcoustic={handleUpdateAcoustic}
            compiledStylePreview={compiledStylePreview}
          />
        )}
      </div>

      {/* Persistent Waveform Monitor & Transport Bar */}
      <AudioPlayerVisualizer
        activeBuffer={activeBuffer}
        activeTake={activeTake}
        qaReport={latestQaReport}
        acousticSettings={acousticSettings}
        onUpdateAcoustic={handleUpdateAcoustic}
        isPlaying={isPlaying}
        isLooping={isLooping}
        currentTime={currentTime}
        duration={duration}
        onPlay={handlePlay}
        onPause={handlePause}
        onStop={handleStop}
        onSeek={handleSeek}
        onToggleLoop={() => {
          const next = !isLooping;
          setIsLooping(next);
          audioEngine.setLoop(next);
        }}
        onExportWav={() => handleExportWav()}
        onRemaster={handleRemasterActiveTake}
        onSaveArchive={handleSaveArchiveSnapshot}
        isExporting={isExporting}
        compactMode={activeSection !== 'studio' && activeSection !== 'acoustic-lab'}
      />
    </div>
  );
}
