import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Folder,
  Play,
  Search,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { RecordedTake } from '../types/voice';

interface ClipLibraryProps {
  takes: RecordedTake[];
  folders: string[];
  activeTakeId: string | null;
  onSelectTake: (take: RecordedTake) => Promise<void>;
  onRenameTake: (takeId: string, newTitle: string, folder?: string) => Promise<void>;
  onDeleteTake: (take: RecordedTake) => Promise<void>;
  onExportTakeWav: (take: RecordedTake) => Promise<void>;
}

export const ClipLibrary: React.FC<ClipLibraryProps> = ({
  takes,
  folders,
  activeTakeId,
  onSelectTake,
  onRenameTake,
  onDeleteTake,
  onExportTakeWav,
}) => {
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('all');
  const [compareTakeA, setCompareTakeA] = useState<string>('');
  const [compareTakeB, setCompareTakeB] = useState<string>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return takes.filter((t) => {
      if (folderFilter !== 'all' && t.folder !== folderFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.characterName} ${t.voiceId} ${t.text} ${t.folder}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [takes, search, folderFilter]);

  const aTake = takes.find((t) => t.id === compareTakeA);
  const bTake = takes.find((t) => t.id === compareTakeB);

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22262e] pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Recording Archives &amp; Take Comparison ({takes.length} IndexedDB Takes)
          </h2>
          <p className="text-xs text-[#8891a0] mt-0.5">
            Clean binary PCM takes stored locally in IndexedDB so acoustic remastering never degrades original voice quality.
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center gap-2 bg-[#111419] border border-[#22262e] rounded-sm p-2.5">
        <div className="relative flex-1 min-w-52">
          <Search className="w-3.5 h-3.5 text-[#6d7583] absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search archives by title, speaker, or dialogue..."
            className="w-full h-8 pl-8 pr-3 bg-[#0b0c0e] border border-[#262b35] rounded-sm text-xs text-white focus:outline-none focus:border-[#5d87b8]"
          />
        </div>

        <select
          value={folderFilter}
          onChange={(e) => setFolderFilter(e.target.value)}
          className="h-8 px-2.5 bg-[#0b0c0e] border border-[#262b35] rounded-sm text-xs text-[#d0d5df]"
        >
          <option value="all">All Folders ({takes.length})</option>
          {folders.map((f) => (
            <option key={f} value={f}>
              Folder: {f}
            </option>
          ))}
        </select>
      </div>

      {/* Side-by-Side Take A/B Comparison */}
      {takes.length >= 2 && (
        <div className="bg-[#12161d] border border-[#293242] rounded-sm p-3 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase text-[#c89b3c]">Compare Slot A</span>
              {aTake && (
                <button
                  onClick={() => onSelectTake(aTake)}
                  className="text-[11px] text-[#5d87b8] hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" /> Audition A
                </button>
              )}
            </div>
            <select
              value={compareTakeA}
              onChange={(e) => setCompareTakeA(e.target.value)}
              className="w-full h-8 px-2 bg-[#0b0c0e] border border-[#262b35] rounded-xs text-xs text-white"
            >
              <option value="">Select Take A...</option>
              {takes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.voiceId} · {t.duration.toFixed(1)}s)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase text-[#5d87b8]">Compare Slot B</span>
              {bTake && (
                <button
                  onClick={() => onSelectTake(bTake)}
                  className="text-[11px] text-[#5d87b8] hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" /> Audition B
                </button>
              )}
            </div>
            <select
              value={compareTakeB}
              onChange={(e) => setCompareTakeB(e.target.value)}
              className="w-full h-8 px-2 bg-[#0b0c0e] border border-[#262b35] rounded-xs text-xs text-white"
            >
              <option value="">Select Take B...</option>
              {takes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.voiceId} · {t.duration.toFixed(1)}s)
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Take List */}
      {filtered.length === 0 ? (
        <div className="p-8 bg-[#101216] border border-[#21252e] rounded-sm text-center text-xs text-[#737c8c]">
          No recordings stored in this folder yet. Synthesize any line in Voice Studio to archive it cleanly in IndexedDB.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((take) => {
            const isActive = take.id === activeTakeId;
            const qaPass = take.qaReport?.checks.every((c) => c.severity !== 'fail') ?? true;
            return (
              <div
                key={take.id}
                className={`p-3 rounded-sm border transition-colors space-y-2 ${
                  isActive
                    ? 'bg-[#171d27] border-[#c89b3c]'
                    : 'bg-[#111419] border-[#22262e] hover:border-[#323947]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {editingId === take.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onRenameTake(take.id, editTitle.trim() || take.title);
                          setEditingId(null);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          autoFocus
                          className="h-7 px-2 bg-[#0b0c0e] border border-[#c89b3c] rounded-xs text-xs text-white w-64"
                        />
                        <button type="submit" className="h-7 px-2 text-xs bg-[#c89b3c] text-[#0b0c0e] rounded-xs">
                          Save
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingId(take.id);
                            setEditTitle(take.title);
                          }}
                          title="Click to rename take"
                          className="text-sm font-medium text-white hover:underline text-left truncate cursor-pointer"
                        >
                          {take.title}
                        </button>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 bg-[#0d0f13] border border-[#242a34] text-[#9aa3b2] rounded-xs flex items-center gap-1">
                          <Folder className="w-2.5 h-2.5" /> {take.folder}
                        </span>
                      </div>
                    )}

                    <div className="text-[11px] font-mono text-[#7b8494] mt-0.5 tabular-nums">
                      {take.characterName} · {take.voiceId} · {take.modelUsed} ·{' '}
                      {take.acousticSettings.preset} · {take.duration.toFixed(2)}s ·{' '}
                      {new Date(take.createdAt).toLocaleString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {take.qaReport && (
                      <span
                        title={take.qaReport.checks.map((c) => `${c.label}: ${c.detail}`).join('\n')}
                        className={`font-mono text-[10px] px-1.5 py-0.5 rounded-xs border flex items-center gap-1 tabular-nums ${
                          qaPass
                            ? 'border-[#2b4c3b] text-[#7bc49d] bg-[#101c16]'
                            : 'border-[#5a2b2b] text-[#df7b7b] bg-[#1e1111]'
                        }`}
                      >
                        {qaPass ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                        {take.qaReport.peakDb} dBFS
                      </span>
                    )}

                    <button
                      onClick={() => onSelectTake(take)}
                      className="h-7 px-2.5 text-[11px] rounded-xs bg-[#212733] hover:bg-[#2c3444] text-white border border-[#364054] flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Load &amp; Play</span>
                    </button>

                    <button
                      onClick={() => onExportTakeWav(take)}
                      title="Export Processed WAV"
                      className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#161a22] text-[#c2c8d4] hover:text-white cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => onDeleteTake(take)}
                      title="Delete Take"
                      className="h-7 px-2 rounded-xs border border-[#2a313e] bg-[#161a22] text-[#7c8594] hover:text-[#e07a7a] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-[#9aa3b2] line-clamp-2">{take.text}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
