import React, { useState } from 'react';
import {
  AudioLines,
  Download,
  FolderPlus,
  Menu,
  Play,
  Radio,
  Sparkles,
} from 'lucide-react';
import {
  GenerationMode,
  ProductionWorkflowMode,
  ProjectData,
  ProviderStatusMap,
  SessionBitDepth,
  SessionSampleRate,
  TtsModelId,
} from '../types/voice';

interface HeaderProps {
  projects: ProjectData[];
  activeProject: ProjectData;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onExportProjectJson: () => void;
  onLoadBenchmark: (benchmarkId: 'facility_pa' | 'chaos_insurgency' | 'storyteller' | 'cassette_log') => void;
  activeMode: GenerationMode;
  onSelectMode: (mode: GenerationMode) => void;
  workflowMode: ProductionWorkflowMode;
  onSelectWorkflowMode: (mode: ProductionWorkflowMode) => void;
  providerStatuses: ProviderStatusMap | null;
  sessionSampleRate: SessionSampleRate;
  sessionBitDepth: SessionBitDepth;
  onOpenSettings: () => void;
  activeModel: TtsModelId;
  onSynthesize: () => void;
  isGenerating: boolean;
  onToggleMobileNav: () => void;
  characterName: string;
  voiceId: string;
}

export const Header: React.FC<HeaderProps> = ({
  projects,
  activeProject,
  onSelectProject,
  onCreateProject,
  onExportProjectJson,
  onLoadBenchmark,
  workflowMode,
  onSelectWorkflowMode,
  providerStatuses,
  sessionSampleRate,
  sessionBitDepth,
  onOpenSettings,
  activeModel,
  onSynthesize,
  isGenerating,
  onToggleMobileNav,
  characterName,
  voiceId,
}) => {
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    onCreateProject(newProjectName.trim());
    setNewProjectName('');
    setCreatingProject(false);
  };

  return (
    <header className="h-13 shrink-0 bg-[#101216] border-b border-[#22262e] px-3 sm:px-4 flex items-center justify-between gap-2 select-none">
      {/* Left: Brand & Project Selector */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onToggleMobileNav}
          className="lg:hidden p-1.5 rounded border border-[#262a33] text-[#a4abb8] hover:text-white hover:bg-[#1a1d24]"
          aria-label="Toggle workspace navigation"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded bg-[#1a1f28] border border-[#2d3442] flex items-center justify-center">
            <AudioLines className="w-4 h-4 text-[#c89b3c]" />
          </div>
          <div className="leading-none">
            <div className="flex items-center gap-1.5">
              <span className="font-display font-semibold tracking-tight text-sm text-[#f3f5f8]">VOCALIS</span>
              <span className="font-mono text-[10px] text-[#c89b3c] border border-[#3d321c] bg-[#1a160f] px-1 py-0.5 rounded-sm">
                6.0
              </span>
            </div>
            <p className="hidden sm:block text-[10px] text-[#6d7583] mt-0.5 truncate">
              Seamless Scene Post-Production
            </p>
          </div>
        </div>

        <div className="h-5 w-px bg-[#22262e] hidden md:block" />

        {/* Project Switcher */}
        <div className="hidden md:flex items-center gap-1.5">
          {creatingProject ? (
            <form onSubmit={handleCreate} className="flex items-center gap-1">
              <input
                type="text"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Project name..."
                autoFocus
                className="h-7 px-2 text-xs bg-[#0b0c0e] border border-[#323846] rounded-sm text-white focus:outline-none focus:border-[#c89b3c] w-36"
              />
              <button
                type="submit"
                className="h-7 px-2 text-xs bg-[#c89b3c] text-[#0b0c0e] font-medium rounded-sm hover:bg-[#d9ab49]"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setCreatingProject(false)}
                className="h-7 px-2 text-xs text-[#8d96a5] hover:text-white"
              >
                Cancel
              </button>
            </form>
          ) : (
            <>
              <select
                value={activeProject.id}
                onChange={(e) => onSelectProject(e.target.value)}
                aria-label="Active project"
                className="h-7 px-2 text-xs bg-[#161920] border border-[#272c36] rounded-sm text-[#e1e5ed] focus:outline-none focus:border-[#5d87b8] max-w-40 truncate"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setCreatingProject(true)}
                title="New Project"
                className="h-7 px-2 rounded-sm border border-[#272c36] bg-[#161920] text-[#9aa3b2] hover:text-white hover:border-[#394150] flex items-center gap-1 text-xs cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onExportProjectJson}
                title="Export Project Bundle (.json)"
                className="h-7 px-2 rounded-sm border border-[#272c36] bg-[#161920] text-[#9aa3b2] hover:text-white hover:border-[#394150] flex items-center gap-1 text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Center: Workflow Switcher + Quick Voice Presets */}
      <div className="hidden xl:flex items-center gap-2">
        <div className="flex items-center bg-[#15181e] border border-[#252a34] rounded-sm p-0.5">
          {(
            [
              { id: 'voice_only', label: 'Voice Only' },
              { id: 'sfx_only', label: 'SFX Only' },
              { id: 'complete_scene', label: 'Complete Scene' },
              { id: 'manual_production', label: 'Manual' },
            ] as Array<{ id: ProductionWorkflowMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => onSelectWorkflowMode(m.id)}
              className={`px-2 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                workflowMode === m.id
                  ? 'bg-[#252b36] text-white border border-[#384152]'
                  : 'text-[#828b9a] hover:text-[#d0d5df]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="h-4 w-px bg-[#22262e]" />

        <div className="flex items-center gap-1">
          <button
            onClick={() => onLoadBenchmark('facility_pa')}
            className="h-7 px-2 text-[11px] rounded-sm border border-[#252a34] bg-[#14171d] text-[#c2c8d4] hover:text-white hover:border-[#3b4354] whitespace-nowrap cursor-pointer"
          >
            Priority 1 PA
          </button>
          <button
            onClick={() => onLoadBenchmark('chaos_insurgency')}
            className="h-7 px-2 text-[11px] rounded-sm border border-[#252a34] bg-[#14171d] text-[#c2c8d4] hover:text-white hover:border-[#3b4354] whitespace-nowrap cursor-pointer"
          >
            Chaos Insurgency
          </button>
          <button
            onClick={() => onLoadBenchmark('storyteller')}
            className="h-7 px-2 text-[11px] rounded-sm border border-[#252a34] bg-[#14171d] text-[#c2c8d4] hover:text-white hover:border-[#3b4354] whitespace-nowrap cursor-pointer"
          >
            Storyteller
          </button>
          <button
            onClick={() => onLoadBenchmark('cassette_log')}
            className="h-7 px-2 text-[11px] rounded-sm border border-[#252a34] bg-[#14171d] text-[#c2c8d4] hover:text-white hover:border-[#3b4354] whitespace-nowrap flex items-center gap-1 cursor-pointer"
          >
            <Radio className="w-3 h-3 text-[#c89b3c]" />
            80s Cassette
          </button>
        </div>
      </div>

      {/* Right: Provider Readiness, Session Rate, Active Voice & Synthesize */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenSettings}
          title="Multi-Provider API Status & Key Setup Guide"
          className="hidden 2xl:flex items-center gap-1.5 h-7 px-2 rounded-xs bg-[#14171e] border border-[#252b36] hover:border-[#3c4557] text-[10px] font-mono cursor-pointer"
        >
          <span className={providerStatuses?.geminiTts.configured ? 'text-[#7bc49d]' : 'text-[#df7b7b]'}>
            ● GEM
          </span>
          <span className={providerStatuses?.elevenlabsSfx.configured ? 'text-[#7bc49d]' : 'text-[#d4a656]'}>
            ● EL
          </span>
          <span className={providerStatuses?.stableAudio.configured ? 'text-[#7bc49d]' : 'text-[#d4a656]'}>
            ● STBL
          </span>
          <span className="text-[#8d96a5] pl-1 border-l border-[#252b36]">
            {sessionSampleRate / 1000}k/{sessionBitDepth}b
          </span>
        </button>

        <div className="hidden sm:flex flex-col items-end leading-tight max-w-40">
          <span className="text-xs text-[#e2e6ee] font-medium truncate w-full text-right">
            {characterName}
          </span>
          <span className="text-[10px] font-mono text-[#7d8696] truncate w-full text-right">
            {voiceId} · {activeModel === 'gemini-3.8-flash-tts' ? 'Flash TTS' : 'Lite TTS'}
          </span>
        </div>

        <button
          onClick={onSynthesize}
          disabled={isGenerating}
          className="h-8 px-3.5 rounded-sm bg-[#c89b3c] hover:bg-[#d7aa48] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isGenerating ? (
            <>
              <Sparkles className="w-3.5 h-3.5 animate-spin" />
              <span>Working...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Synthesize</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
