import React, { useEffect, useRef } from 'react';
import {
  Activity,
  BookmarkPlus,
  Download,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Square,
  Volume2,
} from 'lucide-react';
import { AcousticSettings, QaEvaluationReport, RecordedTake } from '../types/voice';
import { audioEngine } from '../utils/audioEngine';

interface AudioPlayerVisualizerProps {
  activeBuffer: AudioBuffer | null;
  activeTake: RecordedTake | null;
  qaReport: QaEvaluationReport | null;
  acousticSettings: AcousticSettings;
  onUpdateAcoustic: (patch: Partial<AcousticSettings>) => void;
  isPlaying: boolean;
  isLooping: boolean;
  currentTime: number;
  duration: number;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onSeek: (time: number) => void;
  onToggleLoop: () => void;
  onExportWav: () => void;
  onRemaster: () => void;
  onSaveArchive: () => void;
  isExporting: boolean;
  compactMode?: boolean;
}

function formatTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export const AudioPlayerVisualizer: React.FC<AudioPlayerVisualizerProps> = ({
  activeBuffer,
  activeTake,
  qaReport,
  acousticSettings,
  onUpdateAcoustic,
  isPlaying,
  isLooping,
  currentTime,
  duration,
  onPlay,
  onPause,
  onStop,
  onSeek,
  onToggleLoop,
  onExportWav,
  onRemaster,
  onSaveArchive,
  isExporting,
  compactMode = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.fillStyle = '#090a0d';
      ctx.fillRect(0, 0, width, height);

      // Subtle dB grid lines
      ctx.strokeStyle = '#171b22';
      ctx.lineWidth = 1;
      [0.25, 0.5, 0.75].forEach((frac) => {
        ctx.beginPath();
        ctx.moveTo(0, height * frac);
        ctx.lineTo(width, height * frac);
        ctx.stroke();
      });

      const analyser = audioEngine.getAnalyser();
      if (isPlaying && analyser) {
        const freqData = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(freqData);
        const barCount = Math.min(84, freqData.length);
        const barW = width / barCount;
        for (let i = 0; i < barCount; i++) {
          const val = freqData[i] / 255;
          const barH = val * (height * 0.85);
          ctx.fillStyle = acousticSettings.bypassDSP ? '#7d8696' : '#c89b3c';
          ctx.fillRect(i * barW + 1, height - barH, Math.max(1, barW - 2), barH);
        }
      } else if (activeBuffer) {
        // Static high-precision waveform from decoded PCM
        const data = activeBuffer.getChannelData(0);
        const step = Math.max(1, Math.floor(data.length / width));
        const midY = height / 2;
        ctx.fillStyle = acousticSettings.bypassDSP ? '#6e7685' : '#5d87b8';
        for (let x = 0; x < width; x++) {
          let min = 1.0;
          let max = -1.0;
          const base = x * step;
          for (let j = 0; j < step && base + j < data.length; j += Math.max(1, Math.floor(step / 12))) {
            const sample = data[base + j];
            if (sample < min) min = sample;
            if (sample > max) max = sample;
          }
          const yTop = midY + min * (midY * 0.86);
          const yBot = midY + max * (midY * 0.86);
          ctx.fillRect(x, yTop, 1, Math.max(1, yBot - yTop));
        }

        // Playhead line
        if (duration > 0) {
          const px = Math.min(width - 1, Math.max(0, (currentTime / duration) * width));
          ctx.fillStyle = '#eceef2';
          ctx.fillRect(px, 0, 1.5, height);
        }
      } else {
        ctx.fillStyle = '#3b4250';
        ctx.font = '11px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('NO AUDIO LOADED — SYNTHESIZE SCRIPT OR LOAD AN ARCHIVE TAKE', width / 2, height / 2 + 4);
      }

      if (isPlaying) {
        rafRef.current = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [activeBuffer, isPlaying, currentTime, duration, acousticSettings.bypassDSP]);

  return (
    <div className="bg-[#0f1115] border-t border-[#22262e] select-none">
      {!compactMode && (
        <div className="px-4 pt-3 pb-2 border-b border-[#1c2028]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Activity className="w-3.5 h-3.5 text-[#c89b3c] shrink-0" />
              <span className="text-xs font-medium text-[#eceef2] truncate">
                {activeTake ? activeTake.title : 'Master Output Monitor'}
              </span>
              {activeTake && (
                <span className="font-mono text-[10px] text-[#8d96a5] border border-[#262b35] px-1.5 py-0.5 rounded-xs">
                  {activeTake.source === 'browser_speech_preview'
                    ? 'Browser Speech Preview (Limited)'
                    : `${activeTake.modelUsed} · ${activeTake.voiceId}`}
                </span>
              )}
              {qaReport && (
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs border tabular-nums ${
                    qaReport.checks.every((c) => c.severity !== 'fail')
                      ? 'border-[#2b4c3b] text-[#7bc49d] bg-[#101c16]'
                      : 'border-[#5a2b2b] text-[#df7b7b] bg-[#1e1111]'
                  }`}
                >
                  Peak {qaReport.peakDb} dBFS · RMS {qaReport.rmsDb} dBFS · {qaReport.estimatedWordsPerMinute} WPM
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={onRemaster}
                disabled={!activeBuffer}
                title="Re-render active raw take through current DSP chain without resynthesizing voice"
                className="h-7 px-2.5 text-[11px] rounded-sm border border-[#292f3b] bg-[#161a22] text-[#c5ccd8] hover:text-white disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Remaster DSP</span>
              </button>
              <button
                onClick={onSaveArchive}
                disabled={!activeBuffer}
                className="h-7 px-2.5 text-[11px] rounded-sm border border-[#292f3b] bg-[#161a22] text-[#c5ccd8] hover:text-white disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <BookmarkPlus className="w-3 h-3" />
                <span>Snapshot Take</span>
              </button>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={920}
            height={78}
            onClick={(e) => {
              if (!activeBuffer || duration <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / rect.width;
              onSeek(Math.max(0, Math.min(duration, ratio * duration)));
            }}
            className="w-full h-20 rounded-xs border border-[#1e222b] cursor-crosshair block"
          />
        </div>
      )}

      {/* Persistent Transport Bar */}
      <div className="px-3 sm:px-4 h-12 flex items-center justify-between gap-3 bg-[#0c0e12]">
        <div className="flex items-center gap-1.5">
          <button
            onClick={isPlaying ? onPause : onPlay}
            disabled={!activeBuffer}
            className="h-8 w-8 rounded-sm bg-[#1c212b] hover:bg-[#272e3b] disabled:opacity-35 border border-[#303847] text-white flex items-center justify-center cursor-pointer"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          </button>
          <button
            onClick={onStop}
            disabled={!activeBuffer}
            className="h-8 w-8 rounded-sm bg-[#15181f] hover:bg-[#20252f] disabled:opacity-35 border border-[#262b35] text-[#c4cbd6] flex items-center justify-center cursor-pointer"
            aria-label="Stop"
          >
            <Square className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onToggleLoop}
            className={`h-8 w-8 rounded-sm border flex items-center justify-center cursor-pointer ${
              isLooping
                ? 'bg-[#222936] border-[#5d87b8] text-[#8ab4e8]'
                : 'bg-[#15181f] border-[#262b35] text-[#7c8594] hover:text-white'
            }`}
            aria-label="Loop playback"
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scrubber + Timecode */}
        <div className="flex-1 flex items-center gap-2.5 min-w-0 max-w-xl">
          <span className="font-mono text-[11px] text-[#9aa3b2] tabular-nums w-12 text-right">
            {formatTimecode(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0.1, duration)}
            step={0.05}
            value={Math.min(currentTime, duration || 0)}
            disabled={!activeBuffer}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="flex-1"
            aria-label="Playback position"
          />
          <span className="font-mono text-[11px] text-[#6d7583] tabular-nums w-12">
            {formatTimecode(duration)}
          </span>
        </div>

        {/* Right Controls: A/B Bypass, Volume, Export WAV */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => onUpdateAcoustic({ bypassDSP: !acousticSettings.bypassDSP })}
            title="A/B Compare: Toggle raw synthesis vs Layer E DSP chain"
            className={`hidden sm:flex h-7 px-2.5 text-[11px] font-mono rounded-xs border items-center gap-1.5 cursor-pointer ${
              acousticSettings.bypassDSP
                ? 'bg-[#c89b3c] border-[#c89b3c] text-[#0b0c0e] font-semibold'
                : 'bg-[#161a21] border-[#29303d] text-[#a7b0bf] hover:text-white'
            }`}
          >
            <span>{acousticSettings.bypassDSP ? 'A: RAW' : 'B: DSP'}</span>
          </button>

          <div className="hidden md:flex items-center gap-1.5 w-24">
            <Volume2 className="w-3.5 h-3.5 text-[#7d8696] shrink-0" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={acousticSettings.volume}
              onChange={(e) => onUpdateAcoustic({ volume: Number(e.target.value) })}
              className="w-full"
              aria-label="Master volume"
            />
          </div>

          <button
            onClick={onExportWav}
            disabled={!activeBuffer || isExporting}
            className="h-8 px-3 rounded-sm bg-[#1f2633] hover:bg-[#293244] disabled:opacity-40 border border-[#364154] text-[#eceef2] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#5d87b8]" />
            <span>{isExporting ? 'Rendering...' : 'Export WAV'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
