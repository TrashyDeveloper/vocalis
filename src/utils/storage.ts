import {
  CharacterProfile,
  MasterMixSettings,
  PostProductionPlan,
  ProductionQualityMode,
  ProjectData,
  RecordedTake,
  SceneProductionPlan,
  SharedBusSettings,
  SoundAsset,
  TimelineClip,
  TimelineTrack,
  VoiceCatalogEntry,
} from '../types/voice';

const DB_NAME = 'vocalis_v4_workstation';
const DB_VERSION = 2;

const STORES = {
  PROJECTS: 'projects',
  CHARACTERS: 'characters',
  CUSTOM_VOICES: 'customVoices',
  TAKES: 'takes',
  AUDIO_BLOBS: 'audioBlobs',
  PREFS: 'prefs',
  SOUND_ASSETS: 'soundAssets',
  MULTITRACK_SESSIONS: 'multitrackSessions',
} as const;

export interface MultitrackSessionRecord {
  id: string;
  projectId: string;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mixSettings: MasterMixSettings;
  sharedBusSettings?: SharedBusSettings;
  qualityMode?: ProductionQualityMode;
  activePlan: SceneProductionPlan | null;
  postProductionPlan?: PostProductionPlan | null;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.PROJECTS)) {
        db.createObjectStore(STORES.PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.CHARACTERS)) {
        db.createObjectStore(STORES.CHARACTERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.CUSTOM_VOICES)) {
        db.createObjectStore(STORES.CUSTOM_VOICES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.TAKES)) {
        const store = db.createObjectStore(STORES.TAKES, { keyPath: 'id' });
        store.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.AUDIO_BLOBS)) {
        db.createObjectStore(STORES.AUDIO_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORES.PREFS)) {
        db.createObjectStore(STORES.PREFS);
      }
      if (!db.objectStoreNames.contains(STORES.SOUND_ASSETS)) {
        const assetStore = db.createObjectStore(STORES.SOUND_ASSETS, { keyPath: 'id' });
        assetStore.createIndex('promptHash', 'promptHash', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.MULTITRACK_SESSIONS)) {
        db.createObjectStore(STORES.MULTITRACK_SESSIONS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function hashAssetPrompt(provider: string, prompt: string, durationSec?: number): string {
  const normalized = `${provider}::${prompt.trim().toLowerCase().replace(/\s+/g, ' ')}::${Math.round(durationSec || 0)}`;
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) | 0;
  }
  return `ph_${Math.abs(hash).toString(36)}`;
}

export const storage = {
  // Audio Blobs / ArrayBuffers (lossless binary storage)
  async saveAudioBlob(key: string, blob: Blob): Promise<void> {
    const buf = await blob.arrayBuffer();
    await withStore(STORES.AUDIO_BLOBS, 'readwrite', (s) => s.put(buf, key));
  },

  async saveBase64AudioAsBlob(key: string, base64: string, mimeType = 'audio/wav'): Promise<void> {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    await this.saveAudioBlob(key, new Blob([bytes], { type: mimeType }));
  },

  async saveBase64WavAsBlob(key: string, base64: string, mimeType = 'audio/wav'): Promise<void> {
    return this.saveBase64AudioAsBlob(key, base64, mimeType);
  },

  async getAudioArrayBuffer(key: string): Promise<ArrayBuffer | null> {
    const res = await withStore<ArrayBuffer | undefined>(STORES.AUDIO_BLOBS, 'readonly', (s) => s.get(key));
    return res || null;
  },

  async deleteAudioBlob(key: string): Promise<void> {
    await withStore(STORES.AUDIO_BLOBS, 'readwrite', (s) => s.delete(key));
  },

  // Projects
  async listProjects(): Promise<ProjectData[]> {
    const all = await withStore<ProjectData[]>(STORES.PROJECTS, 'readonly', (s) => s.getAll());
    return (all || []).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async saveProject(project: ProjectData): Promise<void> {
    await withStore(STORES.PROJECTS, 'readwrite', (s) => s.put(project));
  },

  async deleteProject(projectId: string): Promise<void> {
    await withStore(STORES.PROJECTS, 'readwrite', (s) => s.delete(projectId));
  },

  // Sound Assets Library + Prompt Cache
  async listSoundAssets(): Promise<SoundAsset[]> {
    const all = await withStore<SoundAsset[]>(STORES.SOUND_ASSETS, 'readonly', (s) => s.getAll());
    return (all || []).sort((a, b) => b.createdAt - a.createdAt);
  },

  async findCachedSoundAsset(provider: string, prompt: string, durationSec?: number): Promise<SoundAsset | null> {
    const targetHash = hashAssetPrompt(provider, prompt, durationSec);
    const all = await this.listSoundAssets();
    return all.find((a) => a.promptHash === targetHash) || null;
  },

  async saveSoundAsset(asset: SoundAsset): Promise<void> {
    await withStore(STORES.SOUND_ASSETS, 'readwrite', (s) => s.put(asset));
  },

  async deleteSoundAsset(asset: SoundAsset): Promise<void> {
    await withStore(STORES.SOUND_ASSETS, 'readwrite', (s) => s.delete(asset.id));
    if (asset.audioBlobKey) {
      await this.deleteAudioBlob(asset.audioBlobKey);
    }
  },

  // Multitrack Production Sessions
  async getMultitrackSession(projectId: string): Promise<MultitrackSessionRecord | null> {
    const res = await withStore<MultitrackSessionRecord | undefined>(
      STORES.MULTITRACK_SESSIONS,
      'readonly',
      (s) => s.get(projectId)
    );
    return res || null;
  },

  async saveMultitrackSession(session: MultitrackSessionRecord): Promise<void> {
    await withStore(STORES.MULTITRACK_SESSIONS, 'readwrite', (s) => s.put(session));
  },

  // Custom / Saved Characters
  async listCharacters(): Promise<CharacterProfile[]> {
    const all = await withStore<CharacterProfile[]>(STORES.CHARACTERS, 'readonly', (s) => s.getAll());
    return all || [];
  },

  async saveCharacter(character: CharacterProfile): Promise<void> {
    await withStore(STORES.CHARACTERS, 'readwrite', (s) => s.put(character));
  },

  async deleteCharacter(characterId: string): Promise<void> {
    await withStore(STORES.CHARACTERS, 'readwrite', (s) => s.delete(characterId));
  },

  // Custom Designed Voices
  async listCustomVoices(): Promise<VoiceCatalogEntry[]> {
    const all = await withStore<VoiceCatalogEntry[]>(STORES.CUSTOM_VOICES, 'readonly', (s) => s.getAll());
    return (all || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  },

  async saveCustomVoice(voice: VoiceCatalogEntry): Promise<void> {
    await withStore(STORES.CUSTOM_VOICES, 'readwrite', (s) => s.put(voice));
  },

  async deleteCustomVoice(voiceId: string): Promise<void> {
    await withStore(STORES.CUSTOM_VOICES, 'readwrite', (s) => s.delete(voiceId));
  },

  // Recorded Takes
  async listTakes(projectId?: string): Promise<RecordedTake[]> {
    const all = await withStore<RecordedTake[]>(STORES.TAKES, 'readonly', (s) => s.getAll());
    const filtered = projectId ? (all || []).filter((t) => t.projectId === projectId) : all || [];
    return filtered.sort((a, b) => b.createdAt - a.createdAt);
  },

  async saveTake(take: RecordedTake): Promise<void> {
    await withStore(STORES.TAKES, 'readwrite', (s) => s.put(take));
  },

  async deleteTake(take: RecordedTake): Promise<void> {
    await withStore(STORES.TAKES, 'readwrite', (s) => s.delete(take.id));
    if (take.audioBlobKey) {
      await this.deleteAudioBlob(take.audioBlobKey);
    }
  },

  // Preferences
  async getPref<T>(key: string, fallback: T): Promise<T> {
    const val = await withStore<T | undefined>(STORES.PREFS, 'readonly', (s) => s.get(key));
    return val !== undefined ? val : fallback;
  },

  async setPref<T>(key: string, val: T): Promise<void> {
    await withStore(STORES.PREFS, 'readwrite', (s) => s.put(val, key));
  },

  // Project Export
  async exportProjectBundle(
    project: ProjectData,
    takes: RecordedTake[],
    customCharacters: CharacterProfile[],
    multitrackSession?: MultitrackSessionRecord | null
  ): Promise<string> {
    return JSON.stringify(
      {
        schemaVersion: 'vocalis-5.0',
        exportedAt: new Date().toISOString(),
        project,
        takesMetadata: takes,
        customCharacters,
        multitrackSession: multitrackSession || null,
      },
      null,
      2
    );
  },
};
