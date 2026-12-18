import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Magnet,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Repeat,
  Scissors,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AcousticPerspectiveId,
  FadeCurveType,
  MultitrackTrackType,
  PostProductionPlan,
  ProductionQualityMode,
  SceneQaAuditReport,
  SoundAsset,
  TimelineClip,
  TimelineTrack,
  VoiceCatalogEntry,
} from '../types/voice';
import { ACOUSTIC_PERSPECTIVES } from '../data/perspectives';

interface MultitrackTimelineViewProps {
  sceneTitle: string;
  sampleRate: number;
  bitDepth: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  soundAssets: SoundAsset[];
  voices: VoiceCatalogEntry[];
  isPlaying: boolean;
  currentTime: number;
  qualityMode: ProductionQualityMode;
  onChangeQualityMode: (mode: ProductionQualityMode) => void;
  onUpdateTrack: (trackId: MultitrackTrackType, patch: Partial<TimelineTrack>) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onReplaceAllClips: (nextClips: TimelineClip[], recordUndo?: boolean) => void;
  onDeleteClip: (clipId: string) => void;
  onAddClipToTrack: (trackId: Exclude<MultitrackTrackType, 'master_bus'>) => void;
  onRegenerateClip: (clipId: string) => Promise<void>;
  onAssignAssetToClip: (clipId: string, asset: SoundAsset) => void;
  onPlayTimeline: (fromTimeSec?: number) => Promise<void>;
  onStopTimeline: () => void;
  onGenerateMissingClips: () => Promise<void>;
  isBatchGenerating: boolean;
  onGoToMixing: () => void;
  onUndoTimeline: () => void;
  onRedoTimeline: () => void;
  canUndoTimeline: boolean;
  canRedoTimeline: boolean;
  onRecalculateContinuity: () => void;
  onRunAiPostProduction: () => Promise<PostProductionPlan>;
  onApplyPostProductionPlan: (plan: PostProductionPlan) => void;
  latestPostPlan: PostProductionPlan | null;
  onRunQualityAudit: () => Promise<SceneQaAuditReport>;
  latestAuditReport: SceneQaAuditReport | null;
  regionLoop: { startSec: number; endSec: number } | null;
  onChangeRegionLoop: (loop: { startSec: number; endSec: number } | null) => void;
}

const CLIP_COLORS: Record<
  TimelineClip['elementType'],
  { box: string; wave: string; badge: string }
> = {
  dialogue: {
    box: 'bg-[#17253a]/90 border-[#426ea6] text-[#e6f0ff]',
    wave: '#78a9e6',
    badge: 'text-[#9cc2f5]',
  },
  vocal_expression: {
    box: 'bg-[#22203a]/90 border-[#6460b0] text-[#e8e7ff]',
    wave: '#a29ee6',
    badge: 'text-[#bab7f2]',
  },
  foley: {
    box: 'bg-[#2b2214]/90 border-[#b07e2d] text-[#faebd0]',
    wave: '#d8a650',
    badge: 'text-[#eac379]',
  },
  ambience: {
    box: 'bg-[#122620]/90 border-[#2d7a5e] text-[#d3f5e6]',
    wave: '#55b08f',
    badge: 'text-[#7fd4b5]',
  },
  mechanical: {
    box: 'bg-[#281e1a]/90 border-[#9e5c3c] text-[#fae2d7]',
    wave: '#d1845e',
    badge: 'text-[#e5a687]',
  },
  recording_artifact: {
    box: 'bg-[#251b2a]/90 border-[#8b4a9c] text-[#f2def7]',
    wave: '#be7ed1',
    badge: 'text-[#d9a4e8]',
  },
  anomalous_texture: {
    box: 'bg-[#2a171f]/90 border-[#9e3c5f] text-[#fad7e4]',
    wave: '#d46a8e',
    badge: 'text-[#e89ab4]',
  },
  silence: {
    box: 'bg-[#15181e]/90 border-[#2e3440] text-[#7b8494]',
    wave: '#4a5364',
    badge: 'text-[#7b8494]',
  },
  transition: {
    box: 'bg-[#1e242b]/90 border-[#4a5b6e] text-[#dae3ed]',
    wave: '#7c93ad',
    badge: 'text-[#9db2c9]',
  },
  music: {
    box: 'bg-[#1d2619]/90 border-[#557a3c] text-[#e2f2d7]',
    wave: '#84b364',
    badge: 'text-[#a5cf88]',
  },
};

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function linearToDbString(val: number): string {
  if (val <= 0.001) return '-∞ dB';
  const db = 20 * Math.log10(val);
  return `${db >= 0 ? '+' : ''}${db.toFixed(0)} dB`;
}

function buildSvgFadePath(
  width: number,
  height: number,
  fadeInPx: number,
  fadeOutPx: number,
  curve: FadeCurveType
): string {
  const w = Math.max(4, width);
  const h = Math.max(4, height);
  const fi = Math.min(w * 0.48, Math.max(0, fadeInPx));
  const fo = Math.min(w * 0.48, Math.max(0, fadeOutPx));

  const pts: string[] = [];
  if (fi > 1) {
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      let yNorm = t;
      if (curve === 'equal_power') yNorm = Math.sin(t * Math.PI * 0.5);
      else if (curve === 's_curve') yNorm = 0.5 * (1 - Math.cos(Math.PI * t));
      else if (curve === 'exponential') yNorm = Math.pow(t, 2.2);
      const x = t * fi;
      const y = h - yNorm * (h - 2) - 1;
      pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
  } else {
    pts.push(`M 0 1`);
  }

  const outStart = w - fo;
  pts.push(`L ${outStart.toFixed(1)} 1`);

  if (fo > 1) {
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      let yNorm = 1 - t;
      if (curve === 'equal_power') yNorm = Math.cos(t * Math.PI * 0.5);
      else if (curve === 's_curve') yNorm = 0.5 * (1 + Math.cos(Math.PI * t));
      else if (curve === 'exponential') yNorm = Math.pow(1 - t, 2.2);
      const x = outStart + t * fo;
      const y = h - yNorm * (h - 2) - 1;
      pts.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
  } else {
    pts.push(`L ${w.toFixed(1)} 1`);
  }

  return pts.join(' ');
}

export const MultitrackTimelineView: React.FC<MultitrackTimelineViewProps> = ({
  sceneTitle,
  sampleRate,
  bitDepth,
  tracks,
  clips,
  soundAssets,
  voices,
  isPlaying,
  currentTime,
  qualityMode,
  onChangeQualityMode,
  onUpdateTrack,
  onUpdateClip,
  onReplaceAllClips,
  onDeleteClip,
  onAddClipToTrack,
  onRegenerateClip,
  onAssignAssetToClip,
  onPlayTimeline,
  onStopTimeline,
  onGenerateMissingClips,
  isBatchGenerating,
  onGoToMixing,
  onUndoTimeline,
  onRedoTimeline,
  canUndoTimeline,
  canRedoTimeline,
  onRecalculateContinuity,
  onRunAiPostProduction,
  onApplyPostProductionPlan,
  latestPostPlan,
  onRunQualityAudit,
  latestAuditReport,
  regionLoop,
  onChangeRegionLoop,
}) => {
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>(
    clips[0]?.id ? [clips[0].id] : []
  );
  const [pxPerSec, setPxPerSec] = useState(30);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [trackHeight, setTrackHeight] = useState<'compact' | 'normal' | 'tall'>('normal');
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [isRunningPostProd, setIsRunningPostProd] = useState(false);
  const [postProdModalOpen, setPostProdModalOpen] = useState(false);
  const [postProdError, setPostProdError] = useState<string | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  // Dragging clip state
  const dragRef = useRef<{
    clipId: string;
    startX: number;
    origStartSec: number;
    snapshot: TimelineClip[];
  } | null>(null);

  const selectedClipId = selectedClipIds[selectedClipIds.length - 1] || null;
  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) || null,
    [clips, selectedClipId]
  );

  const maxTimelineEnd = useMemo(() => {
    const maxClipEnd = clips.reduce(
      (max, c) => Math.max(max, (c.startTimeSec || 0) + (c.durationSec || 2)),
      24
    );
    return Math.max(28, Math.ceil(maxClipEnd + 6));
  }, [clips]);

  const missingCount = useMemo(
    () => clips.filter((c) => c.status === 'planned' && c.elementType !== 'silence').length,
    [clips]
  );

  const rulerTicks = useMemo(() => {
    const step = pxPerSec < 18 ? 10 : pxPerSec < 36 ? 5 : 2;
    const ticks: number[] = [];
    for (let t = 0; t <= maxTimelineEnd; t += step) ticks.push(t);
    return ticks;
  }, [maxTimelineEnd, pxPerSec]);

  const rowHeightClass =
    trackHeight === 'compact'
      ? 'h-[52px]'
      : trackHeight === 'tall'
      ? 'h-[92px]'
      : 'h-[70px]';

  const handleClipMouseDown = (e: React.MouseEvent, clip: TimelineClip) => {
    e.stopPropagation();
    if (e.shiftKey) {
      setSelectedClipIds((prev) =>
        prev.includes(clip.id) ? prev.filter((id) => id !== clip.id) : [...prev, clip.id]
      );
      return;
    }
    setSelectedClipIds([clip.id]);

    dragRef.current = {
      clipId: clip.id,
      startX: e.clientX,
      origStartSec: clip.startTimeSec,
      snapshot: clips,
    };

    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      let nextStart = Math.max(0, dragRef.current.origStartSec + dx / pxPerSec);

      if (snapEnabled) {
        // Snap to 0.25s grid OR nearby clip edges within 0.22s
        const snapThresh = 0.22;
        let snapped = Math.round(nextStart * 4) / 4;
        for (const other of dragRef.current.snapshot) {
          if (other.id === dragRef.current.clipId) continue;
          const otherEnd = other.startTimeSec + other.durationSec;
          if (Math.abs(nextStart - other.startTimeSec) < snapThresh) {
            snapped = other.startTimeSec;
            break;
          }
          if (Math.abs(nextStart - otherEnd) < snapThresh) {
            snapped = otherEnd;
            break;
          }
        }
        nextStart = Math.max(0, Number(snapped.toFixed(3)));
      } else {
        nextStart = Math.max(0, Number(nextStart.toFixed(3)));
      }

      onUpdateClip(dragRef.current.clipId, { startTimeSec: nextStart });
    };

    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSplitAtPlayhead = () => {
    if (!selectedClip) return;
    const relSplit = currentTime - selectedClip.startTimeSec;
    if (relSplit <= 0.15 || relSplit >= selectedClip.durationSec - 0.15) return;

    const firstHalf: TimelineClip = {
      ...selectedClip,
      durationSec: Number(relSplit.toFixed(3)),
      trimEndSec: Number(((selectedClip.trimStartSec || 0) + relSplit).toFixed(3)),
      fadeOutSec: 0.025,
      fadeCurve: 'equal_power',
    };
    const secondHalf: TimelineClip = {
      ...selectedClip,
      id: `${selectedClip.id}_part2_${Date.now().toString().slice(-4)}`,
      label: `${selectedClip.label} (Part 2)`,
      startTimeSec: Number(currentTime.toFixed(3)),
      durationSec: Number((selectedClip.durationSec - relSplit).toFixed(3)),
      trimStartSec: Number(((selectedClip.trimStartSec || 0) + relSplit).toFixed(3)),
      fadeInSec: 0.025,
      fadeCurve: 'equal_power',
    };

    const next = clips.flatMap((c) => (c.id === selectedClip.id ? [firstHalf, secondHalf] : [c]));
    onReplaceAllClips(next, true);
    setSelectedClipIds([secondHalf.id]);
  };

  const handleRegenOne = async (clipId: string) => {
    setRegeneratingId(clipId);
    try {
      await onRegenerateClip(clipId);
    } finally {
      setRegeneratingId(null);
    }
  };

  const triggerAiPostProduction = async () => {
    setIsRunningPostProd(true);
    setPostProdError(null);
    try {
      await onRunAiPostProduction();
      setPostProdModalOpen(true);
    } catch (err: any) {
      setPostProdError(err?.message || 'AI Post-Production failed.');
    } finally {
      setIsRunningPostProd(false);
    }
  };

  const triggerQualityAudit = async () => {
    setIsAuditing(true);
    setAuditError(null);
    try {
      await onRunQualityAudit();
      setAuditModalOpen(true);
    } catch (err: any) {
      setAuditError(err?.message || 'Scene Quality Audit failed.');
    } finally {
      setIsAuditing(false);
    }
  };

  const toggleRegionLoop = () => {
    if (regionLoop) {
      onChangeRegionLoop(null);
    } else if (selectedClip) {
      onChangeRegionLoop({
        startSec: Math.max(0, Number((selectedClip.startTimeSec - 0.5).toFixed(2))),
        endSec: Number((selectedClip.startTimeSec + selectedClip.durationSec + 0.8).toFixed(2)),
      });
    } else {
      onChangeRegionLoop({ startSec: 0, endSec: Math.min(12, maxTimelineEnd) });
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#0b0c0e]">
      {/* Post-Production Header Strip (Matches Reference Mockup Aesthetic) */}
      <div className="px-4 py-2 bg-[#0e1014] border-b border-[#22262e] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-display font-semibold text-white">
                VOCALIS — Post-Production
              </span>
              <span className="text-[11px] font-mono text-[#8d96a5] uppercase">
                PROJECT: {sceneTitle}
              </span>
            </div>
          </div>
          <div className="hidden lg:flex items-center bg-[#14171e] border border-[#242a36] rounded-xs p-0.5 text-[10px] font-mono">
            {(
              [
                { id: 'raw_assembly', label: 'Raw Assembly' },
                { id: 'professional_production', label: 'Professional Production' },
                { id: 'manual_studio', label: 'Manual Studio' },
              ] as Array<{ id: ProductionQualityMode; label: string }>
            ).map((qm) => (
              <button
                key={qm.id}
                onClick={() => onChangeQualityMode(qm.id)}
                className={`px-2 py-0.5 rounded-xs cursor-pointer ${
                  qualityMode === qm.id
                    ? 'bg-[#c89b3c] text-[#0b0c0e] font-semibold'
                    : 'text-[#8e97a6] hover:text-white'
                }`}
              >
                {qm.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono text-[#9ea7b6]">
          <span>
            {sampleRate / 1000} kHz · {bitDepth}-bit
          </span>
          <button
            onClick={triggerQualityAudit}
            disabled={isAuditing || clips.every((c) => c.status !== 'ready')}
            className="h-7 px-2.5 rounded-xs border border-[#2d3847] bg-[#141922] hover:bg-[#1b222e] disabled:opacity-40 text-[#9cc2f5] flex items-center gap-1.5 cursor-pointer"
          >
            {isAuditing ? <Loader2 className="w-3 h-3 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            <span>Scene QA Audit</span>
            {latestAuditReport && (
              <span className="text-[#c89b3c] font-bold">{latestAuditReport.overallScore}%</span>
            )}
          </button>
        </div>
      </div>

      {/* Main Transport & Precision Editing Toolbar */}
      <div className="px-4 py-2 bg-[#101318] border-b border-[#22262e] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => (isPlaying ? onStopTimeline() : onPlayTimeline(currentTime >= maxTimelineEnd - 1 ? 0 : currentTime))}
            disabled={clips.every((c) => c.status !== 'ready')}
            className="h-7 px-3 rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] disabled:opacity-40 text-[#0b0c0e] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Stop' : 'Play'}</span>
          </button>

          <button
            onClick={onStopTimeline}
            className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#161a22] text-[#c5ccd8] hover:text-white cursor-pointer"
            title="Stop & Reset Playhead"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>

          <span className="font-mono text-xs text-white bg-[#0b0c0e] border border-[#242934] px-2 py-0.5 rounded-xs tabular-nums">
            {currentTime.toFixed(2)}s / {maxTimelineEnd.toFixed(0)}s
          </span>

          <div className="h-4 w-px bg-[#252b35] mx-0.5" />

          <button
            onClick={onUndoTimeline}
            disabled={!canUndoTimeline}
            className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#151921] text-[#b4bcc9] hover:text-white disabled:opacity-35 cursor-pointer"
            title="Undo Timeline Edit"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onRedoTimeline}
            disabled={!canRedoTimeline}
            className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#151921] text-[#b4bcc9] hover:text-white disabled:opacity-35 cursor-pointer"
            title="Redo Timeline Edit"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setSnapEnabled((v) => !v)}
            className={`h-7 px-2 rounded-xs border text-[11px] flex items-center gap-1 cursor-pointer ${
              snapEnabled
                ? 'bg-[#1c2432] border-[#3d567a] text-[#cfe0f7]'
                : 'bg-[#151921] border-[#2a313e] text-[#8d96a5]'
            }`}
            title="Snap clips to 0.25s grid and clip boundaries"
          >
            <Magnet className="w-3 h-3" />
            <span>Snap</span>
          </button>

          <button
            onClick={handleSplitAtPlayhead}
            disabled={!selectedClip || currentTime <= selectedClip.startTimeSec + 0.15 || currentTime >= selectedClip.startTimeSec + selectedClip.durationSec - 0.15}
            className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#151921] text-[11px] text-[#c5ccd8] hover:text-white disabled:opacity-35 flex items-center gap-1 cursor-pointer"
            title="Split Selected Clip at Playhead"
          >
            <Scissors className="w-3 h-3" />
            <span>Split</span>
          </button>

          <button
            onClick={toggleRegionLoop}
            className={`h-7 px-2 rounded-xs border text-[11px] flex items-center gap-1 cursor-pointer ${
              regionLoop
                ? 'bg-[#2a2112] border-[#7a5d28] text-[#e6c278]'
                : 'bg-[#151921] border-[#2a313e] text-[#8d96a5]'
            }`}
            title="Loop Selected Region"
          >
            <Repeat className="w-3 h-3" />
            <span>{regionLoop ? `Loop ${regionLoop.startSec.toFixed(1)}–${regionLoop.endSec.toFixed(1)}s` : 'Loop Region'}</span>
          </button>

          {missingCount > 0 && (
            <button
              onClick={onGenerateMissingClips}
              disabled={isBatchGenerating}
              className="h-7 px-2.5 rounded-xs bg-[#1e293b] hover:bg-[#27364f] border border-[#3a5275] text-[#cfe0f7] text-xs flex items-center gap-1.5 cursor-pointer"
            >
              {isBatchGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              <span>Generate {missingCount} Clips</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onRecalculateContinuity}
            disabled={clips.length === 0}
            className="h-7 px-2.5 rounded-xs border border-[#2d3847] bg-[#141922] hover:bg-[#1c2330] disabled:opacity-40 text-[11px] text-[#b9cde6] flex items-center gap-1 cursor-pointer"
            title="Trim digital silence, match loudness, & stretch continuous ambience"
          >
            <Wand2 className="w-3 h-3 text-[#7bc49d]" />
            <span>Auto-Tighten Scene</span>
          </button>

          <button
            onClick={triggerAiPostProduction}
            disabled={isRunningPostProd || clips.every((c) => c.status !== 'ready')}
            className="h-7 px-2.5 rounded-xs border border-[#544423] bg-[#211b10] hover:bg-[#2b2314] disabled:opacity-40 text-[11px] text-[#ebca80] flex items-center gap-1 cursor-pointer"
          >
            {isRunningPostProd ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            <span>AI Post-Production Director</span>
          </button>

          <select
            value={trackHeight}
            onChange={(e) => setTrackHeight(e.target.value as any)}
            aria-label="Track Height"
            className="h-7 px-1.5 text-[11px] bg-[#151921] border border-[#2a313e] rounded-xs text-[#c5ccd8]"
          >
            <option value="compact">Compact Rows</option>
            <option value="normal">Normal Rows</option>
            <option value="tall">Tall Waveforms</option>
          </select>

          <label className="flex items-center gap-1.5 text-[11px] text-[#8d96a5]">
            Zoom
            <input
              type="range"
              min={12}
              max={64}
              value={pxPerSec}
              onChange={(e) => setPxPerSec(Number(e.target.value))}
              className="w-20"
            />
          </label>

          <button
            onClick={onGoToMixing}
            className="h-7 px-2.5 rounded-xs border border-[#2e3544] bg-[#161a22] hover:bg-[#1e242f] text-xs text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-[#c89b3c]" />
            <span>Console &amp; Stems</span>
          </button>
        </div>
      </div>

      {(postProdError || auditError) && (
        <div className="mx-4 mt-2 px-3 py-1.5 bg-[#241313] border border-[#5b2a2a] rounded-xs text-xs text-[#eeb2b2] flex items-center justify-between">
          <span>{postProdError || auditError}</span>
          <button
            onClick={() => {
              setPostProdError(null);
              setAuditError(null);
            }}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Multitrack DAW Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 overflow-auto">
          <div className="min-w-max flex flex-col">
            {/* Time Ruler */}
            <div className="flex sticky top-0 z-20 bg-[#12151b] border-b border-[#262b35]">
              <div className="w-60 shrink-0 sticky left-0 z-30 bg-[#12151b] border-r border-[#262b35] px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-[#7e8796] flex items-center justify-between">
                <span>Production Tracks</span>
                {selectedClipIds.length > 1 && (
                  <span className="text-[#c89b3c]">{selectedClipIds.length} selected</span>
                )}
              </div>
              <div
                className="relative h-7 bg-[#0f1217] cursor-pointer"
                style={{ width: `${maxTimelineEnd * pxPerSec}px` }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const clickSec = Math.max(0, (e.clientX - rect.left) / pxPerSec);
                  onPlayTimeline(clickSec);
                }}
              >
                {/* Region loop highlight bar */}
                {regionLoop && (
                  <div
                    className="absolute top-0 bottom-0 bg-[#c89b3c]/20 border-x border-[#c89b3c] pointer-events-none"
                    style={{
                      left: `${regionLoop.startSec * pxPerSec}px`,
                      width: `${Math.max(8, (regionLoop.endSec - regionLoop.startSec) * pxPerSec)}px`,
                    }}
                  />
                )}

                {rulerTicks.map((t) => (
                  <div
                    key={t}
                    className="absolute top-0 bottom-0 border-l border-[#242934] pl-1 text-[10px] font-mono text-[#768090] select-none"
                    style={{ left: `${t * pxPerSec}px` }}
                  >
                    {formatTimecode(t)}
                  </div>
                ))}

                {/* Gold Playhead Triangle Marker */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#c89b3c] pointer-events-none z-20"
                  style={{ left: `${currentTime * pxPerSec}px` }}
                >
                  <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-[#c89b3c] -translate-x-[4px]" />
                </div>
              </div>
            </div>

            {/* 10 Track Rows */}
            {tracks.map((track) => {
              const trackClips = clips.filter((c) => c.trackId === track.id);
              const autoPts = track.automationPoints || [];
              const trackAutoPath =
                autoPts.length >= 2
                  ? autoPts
                      .slice()
                      .sort((a, b) => a.timeSec - b.timeSec)
                      .map((pt, idx) => {
                        const x = pt.timeSec * pxPerSec;
                        const yPct = Math.max(8, Math.min(92, (1 - Math.min(1.5, pt.volume) / 1.5) * 100));
                        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${yPct.toFixed(1)}`;
                      })
                      .join(' ')
                  : null;

              return (
                <div
                  key={track.id}
                  className={`flex border-b border-[#1c2028] ${rowHeightClass} bg-[#0c0e12]`}
                >
                  {/* Sticky Track Header */}
                  <div className="w-60 shrink-0 sticky left-0 z-10 bg-[#111419] border-r border-[#22262e] px-2.5 py-1.5 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium text-[#e4e8f0] truncate">
                        {track.name}
                      </span>
                      {!track.isMaster && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => onUpdateTrack(track.id, { mute: !track.mute })}
                            className={`w-5 h-5 text-[10px] font-mono rounded-xs border cursor-pointer ${
                              track.mute
                                ? 'bg-[#5a2828] border-[#8b3e3e] text-white'
                                : 'bg-[#171b22] border-[#2a313e] text-[#8d96a5]'
                            }`}
                            title="Mute Track"
                          >
                            M
                          </button>
                          <button
                            onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                            className={`w-5 h-5 text-[10px] font-mono rounded-xs border cursor-pointer ${
                              track.solo
                                ? 'bg-[#c89b3c] border-[#e0b24c] text-[#0b0c0e] font-bold'
                                : 'bg-[#171b22] border-[#2a313e] text-[#8d96a5]'
                            }`}
                            title="Solo Track"
                          >
                            S
                          </button>
                          <button
                            onClick={() => onAddClipToTrack(track.id as any)}
                            className="w-5 h-5 text-[10px] rounded-xs border border-[#2a313e] bg-[#171b22] text-[#9aa3b2] hover:text-white flex items-center justify-center cursor-pointer"
                            title="Add Clip to Track"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[10px] font-mono text-[#7d8696]">
                      <Volume2 className="w-3 h-3 shrink-0" />
                      <input
                        type="range"
                        min={0}
                        max={1.4}
                        step={0.05}
                        value={track.volume}
                        onChange={(e) => onUpdateTrack(track.id, { volume: Number(e.target.value) })}
                        className="flex-1"
                      />
                      <span className="w-11 text-right tabular-nums">
                        {linearToDbString(track.volume)}
                      </span>
                    </div>
                  </div>

                  {/* Track Canvas with Real Waveforms, Fade Curves & Automation Overlay */}
                  <div
                    className="relative bg-[#0c0e12]"
                    style={{ width: `${maxTimelineEnd * pxPerSec}px` }}
                  >
                    {/* Playhead Line */}
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-[#c89b3c]/75 pointer-events-none z-20"
                      style={{ left: `${currentTime * pxPerSec}px` }}
                    />

                    {track.isMaster ? (
                      <div className="h-full flex items-center px-3 text-[11px] font-mono text-[#6a7383] gap-3">
                        <span>
                          Master Perspective Bus · Shared Room Reverb, Continuous Room Tone &amp; Mastering Limiter Active
                        </span>
                      </div>
                    ) : (
                      <>
                        {trackClips.map((clip) => {
                          const leftPx = Math.max(0, clip.startTimeSec * pxPerSec);
                          const widthPx = Math.max(44, clip.durationSec * pxPerSec);
                          const isSelected = selectedClipIds.includes(clip.id);
                          const theme = CLIP_COLORS[clip.elementType] || CLIP_COLORS.foley;
                          const peaks = clip.signalMetrics?.waveformPeaks;
                          const fadeInPx = Math.max(0, (clip.fadeInSec || 0) * pxPerSec);
                          const fadeOutPx = Math.max(0, (clip.fadeOutSec || 0) * pxPerSec);
                          const fadePath = buildSvgFadePath(
                            widthPx,
                            46,
                            fadeInPx,
                            fadeOutPx,
                            clip.fadeCurve || 'equal_power'
                          );

                          return (
                            <div
                              key={clip.id}
                              onMouseDown={(e) => handleClipMouseDown(e, clip)}
                              className={`absolute top-1.5 bottom-1.5 rounded-xs border overflow-hidden cursor-grab active:cursor-grabbing select-none ${theme.box} ${
                                isSelected ? 'ring-2 ring-[#c89b3c] z-10' : 'opacity-95 hover:opacity-100'
                              }`}
                              style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                              title={`${clip.label} (${clip.durationSec.toFixed(2)}s · drag to move)`}
                            >
                              {/* Real Audio Signal Waveform Visualization */}
                              {peaks && peaks.length > 0 && clip.elementType !== 'silence' && (
                                <svg
                                  viewBox={`0 0 ${peaks.length} 40`}
                                  preserveAspectRatio="none"
                                  className="absolute inset-0 w-full h-full pointer-events-none opacity-60"
                                >
                                  {peaks.map((pk, idx) => {
                                    const barH = Math.max(1.5, pk * 34);
                                    const y = (40 - barH) / 2;
                                    return (
                                      <rect
                                        key={idx}
                                        x={idx + 0.15}
                                        y={y}
                                        width={0.7}
                                        height={barH}
                                        fill={theme.wave}
                                      />
                                    );
                                  })}
                                </svg>
                              )}

                              {/* Fade Curve Envelope Overlay */}
                              {clip.elementType !== 'silence' && (
                                <svg
                                  viewBox={`0 0 ${widthPx} 46`}
                                  preserveAspectRatio="none"
                                  className="absolute inset-0 w-full h-full pointer-events-none"
                                >
                                  <path
                                    d={fadePath}
                                    fill="none"
                                    stroke="#e2e8f0"
                                    strokeOpacity={0.55}
                                    strokeWidth={1.3}
                                  />
                                </svg>
                              )}

                              {/* Clip Header & Footer Readout */}
                              <div className="relative z-10 h-full px-1.5 py-0.5 flex flex-col justify-between pointer-events-none">
                                <div className="flex items-center justify-between gap-1 text-[10px] font-medium leading-tight drop-shadow">
                                  <span className="truncate">{clip.label}</span>
                                  {clip.status === 'generating' && (
                                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                                  )}
                                  {clip.status === 'error' && (
                                    <AlertCircle className="w-3 h-3 text-[#f08080] shrink-0" />
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-1 text-[9px] font-mono opacity-85">
                                  <span className={`truncate ${theme.badge}`}>
                                    {clip.intentionalSilence
                                      ? 'DROPOUT'
                                      : clip.status === 'planned'
                                      ? `PLANNED · ${clip.provider}`
                                      : clip.signalMetrics
                                      ? `${clip.signalMetrics.rmsDb.toFixed(0)} dBFS`
                                      : clip.provider}
                                  </span>
                                  <span className="tabular-nums shrink-0">{clip.durationSec.toFixed(1)}s</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {/* Track Volume Automation Polyline Overlay */}
                        {trackAutoPath && (
                          <svg
                            viewBox={`0 0 ${maxTimelineEnd * pxPerSec} 100`}
                            preserveAspectRatio="none"
                            className="absolute inset-0 w-full h-full pointer-events-none z-10"
                          >
                            <path
                              d={trackAutoPath}
                              fill="none"
                              stroke="#e2b95c"
                              strokeWidth={1.8}
                              strokeDasharray="none"
                            />
                            {autoPts.map((pt) => {
                              const cx = pt.timeSec * pxPerSec;
                              const cy = Math.max(8, Math.min(92, (1 - Math.min(1.5, pt.volume) / 1.5) * 100));
                              return <circle key={pt.id} cx={cx} cy={cy} r={3} fill="#f2cf78" />;
                            })}
                          </svg>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Clip & Signal Telemetry Inspector */}
        <aside className="w-80 shrink-0 bg-[#101318] border-l border-[#22262e] p-3.5 overflow-y-auto space-y-3">
          <div className="border-b border-[#22262e] pb-2 flex items-center justify-between">
            <span className="text-xs font-display font-semibold text-white">
              Clip &amp; Signal Inspector
            </span>
            {selectedClip && (
              <button
                onClick={() => {
                  onDeleteClip(selectedClip.id);
                  setSelectedClipIds((prev) => prev.filter((id) => id !== selectedClip.id));
                }}
                className="p-1 text-[#828b9a] hover:text-[#e07a7a] cursor-pointer"
                title="Delete Clip"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!selectedClip ? (
            <div className="text-xs text-[#7c8595] py-8 text-center">
              Click or drag any clip on the multitrack timeline to edit fades, trims, loudness matching, perspective, or regeneration.
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#8d96a5] mb-1">
                  Clip Label
                </label>
                <input
                  type="text"
                  value={selectedClip.label}
                  onChange={(e) => onUpdateClip(selectedClip.id, { label: e.target.value })}
                  className="w-full h-7 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                />
              </div>

              {/* Real Signal Telemetry Box */}
              {selectedClip.signalMetrics && (
                <div className="p-2 bg-[#0b0d11] border border-[#1f2531] rounded-xs space-y-1">
                  <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-[#8eb6e6]">
                    <Activity className="w-3 h-3" />
                    <span>Measured Audio Signal</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono text-[#a6afbd]">
                    <span>RMS: {selectedClip.signalMetrics.rmsDb.toFixed(1)} dBFS</span>
                    <span>Peak: {selectedClip.signalMetrics.peakDb.toFixed(1)} dBFS</span>
                    <span>Lead Sil: {selectedClip.signalMetrics.leadingSilenceSec.toFixed(2)}s</span>
                    <span>Trail Sil: {selectedClip.signalMetrics.trailingSilenceSec.toFixed(2)}s</span>
                  </div>
                </div>
              )}

              {selectedClip.errorMessage && (
                <div className="p-2 bg-[#231414] border border-[#5b2a2a] rounded-xs text-[11px] text-[#eeb2b2]">
                  {selectedClip.errorMessage}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-mono uppercase text-[#8d96a5] mb-1">
                  Source Coloration Perspective
                </label>
                <select
                  value={selectedClip.perspective}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      perspective: e.target.value as AcousticPerspectiveId,
                    })
                  }
                  className="w-full h-7 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                >
                  {ACOUSTIC_PERSPECTIVES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-[#8d96a5] mb-1">
                    Start Time (s)
                  </label>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    value={selectedClip.startTimeSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        startTimeSec: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full h-7 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[#8d96a5] mb-1">
                    Duration (s)
                  </label>
                  <input
                    type="number"
                    step={0.1}
                    min={0.1}
                    value={selectedClip.durationSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        durationSec: Math.max(0.1, Number(e.target.value)),
                      })
                    }
                    className="w-full h-7 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[#8d96a5] mb-1">
                    Trim In (s)
                  </label>
                  <input
                    type="number"
                    step={0.05}
                    min={0}
                    value={selectedClip.trimStartSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        trimStartSec: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full h-7 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[#8d96a5] mb-1">
                    Trim Out (s)
                  </label>
                  <input
                    type="number"
                    step={0.05}
                    min={0.1}
                    value={selectedClip.trimEndSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        trimEndSec: Math.max(0.1, Number(e.target.value)),
                      })
                    }
                    className="w-full h-7 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[#8d96a5] mb-1">
                    Fade In (s)
                  </label>
                  <input
                    type="number"
                    step={0.05}
                    min={0}
                    max={5}
                    value={selectedClip.fadeInSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        fadeInSec: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full h-7 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[#8d96a5] mb-1">
                    Fade Out (s)
                  </label>
                  <input
                    type="number"
                    step={0.05}
                    min={0}
                    max={5}
                    value={selectedClip.fadeOutSec}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, {
                        fadeOutSec: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full h-7 px-2 text-xs font-mono bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[#8d96a5] mb-1">
                  Fade Curve Shape
                </label>
                <select
                  value={selectedClip.fadeCurve || 'equal_power'}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, { fadeCurve: e.target.value as FadeCurveType })
                  }
                  className="w-full h-7 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                >
                  <option value="equal_power">Equal Power (Smooth Crossfade)</option>
                  <option value="s_curve">S-Curve (Natural Swell)</option>
                  <option value="exponential">Exponential Decay</option>
                  <option value="linear">Linear Ramp</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#b8c0cd]">Clip Gain Trim</span>
                  <span className="font-mono text-white tabular-nums">
                    {(selectedClip.gainTrimDb || 0) >= 0 ? '+' : ''}
                    {(selectedClip.gainTrimDb || 0).toFixed(1)} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={selectedClip.gainTrimDb || 0}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, { gainTrimDb: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#b8c0cd]">Stereo Pan</span>
                  <span className="font-mono text-white tabular-nums">
                    {selectedClip.pan === 0
                      ? 'CENTER'
                      : selectedClip.pan < 0
                      ? `L ${Math.abs(Math.round(selectedClip.pan * 100))}`
                      : `R ${Math.round(selectedClip.pan * 100)}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={selectedClip.pan}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, { pan: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#b8c0cd]">Mic Distance (Air Absorption)</span>
                  <span className="font-mono text-white tabular-nums">
                    {selectedClip.distanceMeters.toFixed(2)} m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={8}
                  step={0.1}
                  value={selectedClip.distanceMeters}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, { distanceMeters: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5 pt-1 border-t border-[#1e222b] text-[11px] text-[#b4bcc9]">
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Allow Overlap With Dialogue</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedClip.allowOverlap)}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { allowOverlap: e.target.checked })
                    }
                    className="accent-[#c89b3c]"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Intentional Dropout / Silence</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedClip.intentionalSilence)}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { intentionalSilence: e.target.checked })
                    }
                    className="accent-[#c89b3c]"
                  />
                </label>
              </div>

              {selectedClip.provider === 'gemini_tts' ? (
                <div className="space-y-2 pt-2 border-t border-[#1e222b]">
                  <label className="block text-[10px] font-mono uppercase text-[#8d96a5]">
                    Assigned Voice
                  </label>
                  <select
                    value={selectedClip.voiceId || 'Fenrir'}
                    onChange={(e) => onUpdateClip(selectedClip.id, { voiceId: e.target.value })}
                    className="w-full h-7 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                  >
                    {voices.slice(0, 80).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.displayName}
                      </option>
                    ))}
                  </select>
                  <label className="block text-[10px] font-mono uppercase text-[#8d96a5]">
                    Spoken Dialogue Text
                  </label>
                  <textarea
                    rows={3}
                    value={selectedClip.spokenText || ''}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { spokenText: e.target.value })
                    }
                    className="w-full p-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                  />
                </div>
              ) : selectedClip.elementType !== 'silence' ? (
                <div className="space-y-2 pt-2 border-t border-[#1e222b]">
                  <label className="block text-[10px] font-mono uppercase text-[#8d96a5]">
                    Sound Design Prompt
                  </label>
                  <textarea
                    rows={3}
                    value={selectedClip.soundPrompt || ''}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { soundPrompt: e.target.value })
                    }
                    className="w-full p-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                  />
                  {soundAssets.length > 0 && (
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[#8d96a5] mb-1">
                        Or Swap From Asset Library
                      </label>
                      <select
                        value={selectedClip.assetId || ''}
                        onChange={(e) => {
                          const found = soundAssets.find((a) => a.id === e.target.value);
                          if (found) onAssignAssetToClip(selectedClip.id, found);
                        }}
                        className="w-full h-7 px-2 text-xs bg-[#0b0c0e] border border-[#272c36] rounded-xs text-white"
                      >
                        <option value="">-- Select Saved / Imported Asset --</option>
                        {soundAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.duration.toFixed(1)}s · {a.sourceFormat})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ) : null}

              {selectedClip.elementType !== 'silence' && (
                <button
                  onClick={() => handleRegenOne(selectedClip.id)}
                  disabled={regeneratingId === selectedClip.id}
                  className="h-8 w-full rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] disabled:opacity-50 text-[#0b0c0e] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {regeneratingId === selectedClip.id ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Regenerating Clip...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Regenerate Single Clip Only</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* AI Post-Production Director Review Modal */}
      {postProdModalOpen && latestPostPlan && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#11141b] border border-[#2c3445] rounded-sm max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl">
            <div className="px-4 py-3 border-b border-[#222834] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#c89b3c]" />
                <span className="font-display text-sm font-semibold text-white">
                  AI Post-Production Director Plan
                </span>
              </div>
              <button onClick={() => setPostProdModalOpen(false)} className="text-[#8d96a5] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <p className="text-[#d6dce8] leading-relaxed">{latestPostPlan.summary}</p>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="p-2 bg-[#0b0d12] border border-[#202633] rounded-xs">
                  <span className="text-[#7c8595] block">Recommended Device Bus</span>
                  <span className="text-[#9cc2f5]">{latestPostPlan.recommendedPerspective}</span>
                </div>
                <div className="p-2 bg-[#0b0d12] border border-[#202633] rounded-xs">
                  <span className="text-[#7c8595] block">Shared Room Profile</span>
                  <span className="text-[#7bc49d]">{latestPostPlan.recommendedRoomProfile}</span>
                </div>
              </div>
              <div className="p-2.5 bg-[#0b0d12] border border-[#202633] rounded-xs text-[11px] text-[#aeb7c7]">
                <strong className="text-white block mb-0.5">Pacing &amp; Cohesion Notes:</strong>
                {latestPostPlan.pacingNotes}
              </div>
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-[#8d96a5]">
                  Clip Adjustments ({latestPostPlan.clipDecisions.length}) &amp; Ambience Automation ({latestPostPlan.ambienceAutomation.length} keyframes)
                </div>
                {latestPostPlan.clipDecisions.map((d) => (
                  <div
                    key={d.clipId}
                    className="p-2 bg-[#0c0e13] border border-[#1f242f] rounded-xs flex flex-col gap-0.5"
                  >
                    <div className="flex justify-between font-mono text-[10px] text-[#c89b3c]">
                      <span>{clips.find((c) => c.id === d.clipId)?.label || d.clipId}</span>
                      <span>
                        @{d.startTimeSec.toFixed(2)}s · {d.gainTrimDb >= 0 ? '+' : ''}
                        {d.gainTrimDb.toFixed(1)}dB · {d.fadeCurve}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#8d96a5]">{d.reason}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-4 py-3 border-t border-[#222834] flex justify-end gap-2">
              <button
                onClick={() => setPostProdModalOpen(false)}
                className="h-8 px-3 text-xs rounded-xs border border-[#2c3342] text-[#b8c0cd] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onApplyPostProductionPlan(latestPostPlan);
                  setPostProdModalOpen(false);
                }}
                className="h-8 px-3.5 text-xs font-semibold rounded-xs bg-[#c89b3c] hover:bg-[#d7aa48] text-[#0b0c0e] flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Apply Non-Destructive Edit &amp; Mix Plan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scene Quality Audit Report Modal */}
      {auditModalOpen && latestAuditReport && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#11141b] border border-[#2c3445] rounded-sm max-w-xl w-full max-h-[85vh] flex flex-col shadow-2xl">
            <div className="px-4 py-3 border-b border-[#222834] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#7bc49d]" />
                <span className="font-display text-sm font-semibold text-white">
                  Scene Master Quality &amp; Continuity Audit
                </span>
              </div>
              <button onClick={() => setAuditModalOpen(false)} className="text-[#8d96a5] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-4 gap-2 font-mono text-[11px]">
                <div className="p-2 bg-[#0b0d12] border border-[#202633] rounded-xs">
                  <span className="text-[#7c8595] block">Score</span>
                  <span className="text-[#c89b3c] text-sm font-bold">{latestAuditReport.overallScore}%</span>
                </div>
                <div className="p-2 bg-[#0b0d12] border border-[#202633] rounded-xs">
                  <span className="text-[#7c8595] block">Master RMS</span>
                  <span className="text-white">{latestAuditReport.renderedRmsDb.toFixed(1)} dBFS</span>
                </div>
                <div className="p-2 bg-[#0b0d12] border border-[#202633] rounded-xs">
                  <span className="text-[#7c8595] block">Master Peak</span>
                  <span className="text-white">{latestAuditReport.renderedPeakDb.toFixed(1)} dBFS</span>
                </div>
                <div className="p-2 bg-[#0b0d12] border border-[#202633] rounded-xs">
                  <span className="text-[#7c8595] block">Dlg Spread</span>
                  <span className="text-white">{latestAuditReport.dialogueLoudnessSpreadDb.toFixed(1)} dB</span>
                </div>
              </div>

              {(['technical', 'continuity'] as const).map((cat) => (
                <div key={cat} className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
                    {cat === 'technical' ? 'Technical Signal & Mastering Checks' : 'Acoustic & Performance Continuity Checks'}
                  </div>
                  {latestAuditReport.checks
                    .filter((ch) => ch.category === cat)
                    .map((ch) => (
                      <div
                        key={ch.id}
                        className="p-2.5 bg-[#0c0e13] border border-[#1f242f] rounded-xs flex items-start justify-between gap-2"
                      >
                        <div>
                          <div className="font-medium text-white flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                ch.status === 'pass'
                                  ? 'bg-[#7bc49d]'
                                  : ch.status === 'warn'
                                  ? 'bg-[#d4a656]'
                                  : 'bg-[#df7b7b]'
                              }`}
                            />
                            <span>{ch.label}</span>
                          </div>
                          <p className="text-[11px] text-[#8d96a5] mt-0.5">{ch.detail}</p>
                        </div>
                        {ch.measuredValue && (
                          <span className="font-mono text-[10px] text-[#b8c4d8] shrink-0">
                            {ch.measuredValue}
                          </span>
                        )}
                      </div>
                    ))}
                </div>
              ))}
            </div>
            <div className="px-4 py-3 border-t border-[#222834] flex justify-end">
              <button
                onClick={() => setAuditModalOpen(false)}
                className="h-8 px-4 text-xs font-semibold rounded-xs bg-[#1c222d] hover:bg-[#252d3c] text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
