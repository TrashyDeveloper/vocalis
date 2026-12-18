import React, { useRef } from 'react';
import {
  AlertTriangle,
  BookOpen,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  AUDIO_MIXER_SFX,
  VOCAL_EXPRESSIONS,
  isExpressionSupportedOnModel,
} from '../data/expressions';
import {
  EmotionalState,
  PhysicalCondition,
  PronunciationRule,
  SituationalContextId,
  TtsModelId,
} from '../types/voice';
import { audioEngine } from '../utils/audioEngine';

interface ScriptEditorProps {
  script: string;
  onChangeScript: (next: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  model: TtsModelId;
  emotion: EmotionalState;
  physicalState: PhysicalCondition;
  context: SituationalContextId;
  pronunciationRules: PronunciationRule[];
  onApplyDictionary: () => void;
  onApplyLocalRealism: () => void;
  onAiPolishScript: () => Promise<void>;
  isPolishing: boolean;
  polishNote: string | null;
  characterName: string;
  characterRole: string;
  strippedTagWarnings: string[];
}

export const ScriptEditor: React.FC<ScriptEditorProps> = ({
  script,
  onChangeScript,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  model,
  pronunciationRules,
  onApplyDictionary,
  onApplyLocalRealism,
  onAiPolishScript,
  isPolishing,
  polishNote,
  characterName,
  characterRole,
  strippedTagWarnings,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const insertTokenAtCursor = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChangeScript(`${script.trim()} ${token}`.trim());
      return;
    }
    const start = el.selectionStart ?? script.length;
    const end = el.selectionEnd ?? script.length;
    const prefix = script.slice(0, start);
    const suffix = script.slice(end);
    const padLeft = prefix.length > 0 && !/\s$/.test(prefix) ? ' ' : '';
    const padRight = suffix.length > 0 && !/^\s/.test(suffix) ? ' ' : '';
    const updated = `${prefix}${padLeft}${token}${padRight}${suffix}`;
    onChangeScript(updated);
    setTimeout(() => {
      el.focus();
      const pos = start + padLeft.length + token.length + padRight.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const wordCount = script
    .replace(/<[^>]+>/g, '')
    .replace(/\[[^\]]+\]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const estSeconds = Math.round((wordCount / 145) * 60);

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0">
      {/* Top Toolbar */}
      <div className="bg-[#12151b] border border-[#22262e] rounded-sm p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div>
            <div className="text-xs font-medium text-[#eceef2] truncate">
              {characterName} <span className="text-[#788191] font-normal">· {characterRole}</span>
            </div>
            <div className="text-[11px] font-mono text-[#768090] tabular-nums">
              {wordCount} words · ~{estSeconds}s est. · {pronunciationRules.filter((r) => r.enabled).length} lexicon rules active
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo Script Edit"
            className="h-7 px-2 rounded-xs border border-[#272c36] bg-[#161a22] text-[#a8b1c0] hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo Script Edit"
            className="h-7 px-2 rounded-xs border border-[#272c36] bg-[#161a22] text-[#a8b1c0] hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onApplyDictionary}
            className="h-7 px-2.5 text-[11px] rounded-xs border border-[#272c36] bg-[#161a22] text-[#c2c8d4] hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <BookOpen className="w-3 h-3 text-[#5d87b8]" />
            <span>Apply Lexicon</span>
          </button>

          <button
            onClick={onApplyLocalRealism}
            className="h-7 px-2.5 text-[11px] rounded-xs border border-[#272c36] bg-[#161a22] text-[#c2c8d4] hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <Wand2 className="w-3 h-3 text-[#c89b3c]" />
            <span>Natural Breaths</span>
          </button>

          <button
            onClick={onAiPolishScript}
            disabled={isPolishing || !script.trim()}
            className="h-7 px-2.5 text-[11px] rounded-xs border border-[#3a4254] bg-[#1b212d] text-[#eceef2] hover:bg-[#232b3a] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className={`w-3 h-3 text-[#c89b3c] ${isPolishing ? 'animate-spin' : ''}`} />
            <span>{isPolishing ? 'Analyzing Beats...' : 'AI Cadence Pass'}</span>
          </button>
        </div>
      </div>

      {polishNote && (
        <div className="px-3 py-2 bg-[#141923] border border-[#2b3648] rounded-sm text-[11px] text-[#aeb9c9]">
          <strong className="text-[#c89b3c]">Director Cadence Pass:</strong> {polishNote}
        </div>
      )}

      {strippedTagWarnings.length > 0 && (
        <div className="px-3 py-2 bg-[#1e1712] border border-[#4a3723] rounded-sm text-[11px] text-[#dfc08d] flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            Removed unsupported markup for {model}: {strippedTagWarnings.join(', ')}
          </span>
        </div>
      )}

      {/* Main Script Textarea */}
      <div className="flex-1 flex flex-col min-h-52 bg-[#0d0f13] border border-[#22262e] rounded-sm overflow-hidden">
        <div className="px-3 py-1.5 border-b border-[#1c2028] bg-[#11141a] flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#6f7888]">
          <span>Spoken Transcript (Your words remain unaltered)</span>
          <span>UTF-8 · Clean Dialogue</span>
        </div>
        <textarea
          ref={textareaRef}
          value={script}
          onChange={(e) => onChangeScript(e.target.value)}
          placeholder="Enter spoken dialogue here. Use the palettes below for supported breaths, pauses, or timeline SFX markers..."
          className="flex-1 w-full p-3.5 bg-transparent text-[#eef0f4] text-sm leading-relaxed resize-none focus:outline-none placeholder:text-[#4e5563]"
        />
      </div>

      {/* Two-Column Cue Insertion Bar: Native Vocal Expressions vs Web Audio Mixer SFX */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {/* Human Vocal Expressions */}
        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
              Human Vocal Expressions
            </span>
            <span className="text-[10px] font-mono text-[#6a7383]">
              {model === 'gemini-3.8-flash-tts' ? 'Full Flash Tag Support' : 'Lite: Punctuation Only'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {VOCAL_EXPRESSIONS.map((item) => {
              const supported = isExpressionSupportedOnModel(item, model);
              return (
                <button
                  key={item.id}
                  onClick={() => insertTokenAtCursor(item.token)}
                  disabled={!supported}
                  title={
                    supported
                      ? `${item.label}: ${item.description}`
                      : `${item.label} requires gemini-3.8-flash-tts`
                  }
                  className={`px-2 py-1 text-[11px] font-mono rounded-xs border transition-colors ${
                    supported
                      ? 'bg-[#171b23] border-[#29303d] text-[#ccd2dc] hover:text-white hover:border-[#49556b] cursor-pointer'
                      : 'bg-[#121418] border-[#1c2028] text-[#4b5260] cursor-not-allowed'
                  }`}
                >
                  {item.token}
                </button>
              );
            })}
          </div>
        </div>

        {/* Audio Mixer SFX Markers */}
        <div className="bg-[#111419] border border-[#22262e] rounded-sm p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#8d96a5]">
              Timeline SFX Cues (Click to Insert · Icon to Audition)
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {AUDIO_MIXER_SFX.map((sfx) => (
              <div
                key={sfx.id}
                className="inline-flex items-center rounded-xs border border-[#2b303a] bg-[#171a21] overflow-hidden"
              >
                <button
                  onClick={() => insertTokenAtCursor(sfx.token)}
                  title={`${sfx.label}: ${sfx.description}`}
                  className="px-2 py-1 text-[11px] font-mono text-[#d8b35e] hover:bg-[#20252f] cursor-pointer"
                >
                  {sfx.token}
                </button>
                <button
                  onClick={() => audioEngine.previewSfx(sfx.id)}
                  title={`Preview ${sfx.label}`}
                  className="px-1.5 py-1 border-l border-[#2b303a] text-[#7f8897] hover:text-white hover:bg-[#20252f] cursor-pointer"
                >
                  <Volume2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
