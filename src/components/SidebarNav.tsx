import React from 'react';
import {
  Archive,
  AudioWaveform,
  Clapperboard,
  Compass,
  FolderKanban,
  Layers,
  Library,
  Mic,
  Settings2,
  Sliders,
  Sparkles,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import {
  GenerationMode,
  ProductionWorkflowMode,
  WorkspaceSection,
} from '../types/voice';

interface SidebarNavProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  activeMode: GenerationMode;
  onSelectMode: (mode: GenerationMode) => void;
  workflowMode: ProductionWorkflowMode;
  onSelectWorkflowMode: (mode: ProductionWorkflowMode) => void;
  takesCount: number;
  customVoicesCount: number;
  segmentsCount: number;
  timelineClipsCount: number;
  soundAssetsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const PRODUCTION_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'scene-director', label: 'Scene Director AI', sublabel: 'SCP Log to Plan', icon: Sparkles },
  { id: 'multitrack', label: 'Multitrack Timeline', sublabel: '10-Track Mix Canvas', icon: Layers },
  { id: 'sound-design', label: 'AI Sound Lab', sublabel: 'ElevenLabs & Stable', icon: Wand2 },
  { id: 'mixing-mastering', label: 'Mixing & Stems', sublabel: '48kHz 24-bit Console', icon: Sliders },
];

const VOICE_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'studio', label: 'Voice Studio', sublabel: 'Script & Live Take', icon: Mic },
  { id: 'voice-library', label: 'Voice Library', sublabel: 'Studio & Extended', icon: Library },
  { id: 'character-designer', label: 'Character Designer', sublabel: 'Voice Forge & 74 Cast', icon: UserPlus },
  { id: 'performance-director', label: 'Performance Director', sublabel: 'Acting Motivation AI', icon: Compass },
  { id: 'scene-studio', label: 'Dialogue Turns', sublabel: 'Segment Stitcher', icon: Clapperboard },
  { id: 'acoustic-lab', label: 'Acoustic Laboratory', sublabel: '10 Perspectives & DSP', icon: AudioWaveform },
  { id: 'sound-library', label: 'Asset Library', sublabel: 'Saved & Imported SFX', icon: FolderKanban },
  { id: 'archives', label: 'Recording Archives', sublabel: 'Saved Takes & Compare', icon: Archive },
  { id: 'settings', label: 'Providers & QA', sublabel: 'API Keys, Lexicon & QA', icon: Settings2 },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeSection,
  onSelectSection,
  workflowMode,
  onSelectWorkflowMode,
  takesCount,
  customVoicesCount,
  segmentsCount,
  timelineClipsCount,
  soundAssetsCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const renderButton = (item: {
    id: WorkspaceSection;
    label: string;
    sublabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }) => {
    const Icon = item.icon;
    const isActive = activeSection === item.id;
    let countBadge: number | null = null;
    if (item.id === 'multitrack' && timelineClipsCount > 0) countBadge = timelineClipsCount;
    if (item.id === 'sound-library' && soundAssetsCount > 0) countBadge = soundAssetsCount;
    if (item.id === 'archives' && takesCount > 0) countBadge = takesCount;
    if (item.id === 'character-designer' && customVoicesCount > 0) countBadge = customVoicesCount;
    if (item.id === 'scene-studio' && segmentsCount > 0) countBadge = segmentsCount;

    return (
      <button
        key={item.id}
        onClick={() => {
          onSelectSection(item.id);
          onCloseMobile();
        }}
        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-sm text-left transition-colors cursor-pointer ${
          isActive
            ? 'bg-[#1c212b] text-white border border-[#2f3746]'
            : 'text-[#9aa3b2] hover:bg-[#15181f] hover:text-[#e1e5ed] border border-transparent'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#c89b3c]' : 'text-[#6c7585]'}`} />
          <div className="min-w-0">
            <div className="text-xs font-medium truncate">{item.label}</div>
            <div className="text-[10px] text-[#687180] truncate">{item.sublabel}</div>
          </div>
        </div>
        {countBadge !== null && (
          <span className="font-mono text-[10px] text-[#8d96a5] bg-[#14171d] border border-[#252a34] px-1.5 py-0.2 rounded-xs tabular-nums">
            {countBadge}
          </span>
        )}
      </button>
    );
  };

  const renderNavBody = () => (
    <div className="flex flex-col h-full bg-[#0f1115] border-r border-[#22262e] w-56 select-none">
      <div className="px-3 py-2.5 border-b border-[#1d2129] flex items-center justify-between lg:hidden">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[#8d96a5]">Workstation</span>
        <button onClick={onCloseMobile} className="text-[#8d96a5] hover:text-white p-1">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-2 flex-1 overflow-y-auto space-y-0.5">
        <div className="px-2 pt-1 pb-1 text-[10px] font-mono uppercase tracking-wider text-[#c89b3c]">
          Scene Production
        </div>
        {PRODUCTION_ITEMS.map(renderButton)}

        <div className="px-2 pt-3 pb-1 text-[10px] font-mono uppercase tracking-wider text-[#626a78]">
          Voice &amp; Acoustics
        </div>
        {VOICE_ITEMS.map(renderButton)}
      </div>

      {/* Workflow Mode Footer */}
      <div className="p-2.5 border-t border-[#1e222b] bg-[#0c0e12]">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#626a78] mb-1.5">
          Workflow Mode
        </div>
        <div className="grid grid-cols-2 gap-1">
          {(
            [
              { id: 'voice_only', label: 'Voice Only' },
              { id: 'sfx_only', label: 'SFX Only' },
              { id: 'complete_scene', label: 'Full Scene' },
              { id: 'manual_production', label: 'Manual' },
            ] as Array<{ id: ProductionWorkflowMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => onSelectWorkflowMode(m.id)}
              className={`px-1.5 py-1 text-[10px] rounded-xs border text-center transition-colors cursor-pointer ${
                workflowMode === m.id
                  ? 'bg-[#202631] border-[#c89b3c] text-white font-medium'
                  : 'bg-[#13161b] border-[#20242d] text-[#7e8796] hover:text-[#c7cdd8]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-full">{renderNavBody()}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{renderNavBody()}</div>
        </div>
      )}
    </>
  );
};
