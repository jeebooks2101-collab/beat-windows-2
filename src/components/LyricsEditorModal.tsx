import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Clock, Download, History, Save, Upload, X } from 'lucide-react';
import type { Track } from '../types/music';
import { formatLrcTimestamp, validateLrcText } from '../lib/lrc';

interface LyricsEditorModalProps {
  isOpen: boolean;
  track: Track | null;
  currentTime: number;
  lyricsFolderName: string | null;
  duplicateTracks: Track[];
  backups: Array<{ timestamp: number; content: string }>;
  onClose: () => void;
  onImportLyrics?: () => void;
  onSave: (params: {
    track: Track;
    content: string;
    targetKey: string;
    fileStem: string;
    triggerDownload: boolean;
  }) => void;
}

export const LyricsEditorModal: React.FC<LyricsEditorModalProps> = ({
  isOpen,
  track,
  currentTime,
  lyricsFolderName,
  duplicateTracks,
  backups,
  onClose,
  onImportLyrics,
  onSave,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const [downloadCopy, setDownloadCopy] = useState(false);
  const [overwriteShared, setOverwriteShared] = useState(false);
  const [showBackups, setShowBackups] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !track) return;
    if (track.rawLrc && track.rawLrc.trim().length > 0) {
      setDraft(track.rawLrc);
    } else {
      setDraft(
        `[ti:${track.title}]\n[ar:${track.artist}]\n[al:${track.album}]\n\n[00:00.00] `,
      );
    }
    setOverwriteShared(false);
    setShowBackups(false);
    setSavedNotice(null);
  }, [isOpen, track]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const warnings = useMemo(() => validateLrcText(draft), [draft]);
  const hasDuplicateCollision = duplicateTracks.length > 1;

  if (!isOpen || !track) return null;

  const insertTimestamp = () => {
    const stamp = `[${formatLrcTimestamp(currentTime)}] `;
    const el = textareaRef.current;
    if (!el) {
      setDraft((prev) => `${prev}\n${stamp}`);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + stamp + draft.slice(end);
    setDraft(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + stamp.length, start + stamp.length);
    });
  };

  const handleSave = () => {
    // If duplicate filenames exist and user hasn't opted to overwrite shared stem, save under a unique key
    const safeStem =
      hasDuplicateCollision && !overwriteShared
        ? `${track.stem} (${track.artist})`
        : track.stem;
    const targetKey =
      hasDuplicateCollision && !overwriteShared ? track.id : track.stem;

    onSave({
      track,
      content: draft,
      targetKey,
      fileStem: safeStem,
      triggerDownload: downloadCopy,
    });
    setSavedNotice(`Saved ${safeStem}.lrc and re-synced immediately.`);
    window.setTimeout(() => {
      onClose();
    }, 450);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lyrics-editor-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="min-w-0">
            <h2 id="lyrics-editor-title" className="truncate text-lg font-bold tracking-[-0.02em]">
              Edit Synced Lyrics
            </h2>
            <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
              {track.title} · {track.artist} · Target:{' '}
              <span className="font-mono">{track.stem}.lrc</span>
              {lyricsFolderName ? ` in ${lyricsFolderName}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close lyrics editor"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Duplicate filename safety warning */}
        {hasDuplicateCollision && (
          <div className="mx-6 mt-4 flex flex-col gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <p className="font-semibold">
                  Duplicate file name detected ({duplicateTracks.length} songs named &ldquo;{track.stem}&rdquo;)
                </p>
                <p className="mt-0.5 opacity-90">
                  To avoid silently overwriting another song&rsquo;s lyrics, Beats will save this song&rsquo;s file separately unless you explicitly choose to share the file.
                </p>
              </div>
            </div>
            <label className="ml-6 flex cursor-pointer items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={overwriteShared}
                onChange={(e) => setOverwriteShared(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Overwrite shared {track.stem}.lrc (creates a .bak backup first)
            </label>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-4 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={insertTimestamp}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
            >
              <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
              Insert [{formatLrcTimestamp(currentTime)}]
            </button>

            {onImportLyrics && (
              <button
                type="button"
                onClick={onImportLyrics}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />
                Import .lrc
              </button>
            )}

            {backups.length > 0 && (
              <button
                type="button"
                onClick={() => setShowBackups((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <History className="h-3.5 w-3.5" />
                Backups (.bak: {backups.length})
              </button>
            )}
          </div>

          <span className="text-[11px] font-medium text-[var(--text-muted)]">
            Format: [mm:ss.xx] lyric text · UTF-8
          </span>
        </div>

        {/* Backup drawer if toggled */}
        {showBackups && backups.length > 0 && (
          <div className="mx-6 mb-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3">
            <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
              Previous .bak revisions
            </p>
            <div className="flex flex-wrap gap-2">
              {backups.map((b, idx) => (
                <button
                  key={`${b.timestamp}-${idx}`}
                  type="button"
                  onClick={() => setDraft(b.content)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  Restore {new Date(b.timestamp).toLocaleTimeString()}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Textarea */}
        <div className="min-h-0 flex-1 px-6 py-2">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            aria-label="LRC lyrics editor text"
            placeholder="[00:12.34] Paste or type synced lyrics here..."
            className="beats-scroll h-[300px] w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 font-mono text-[13px] leading-6 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {/* Validation warnings (never discards pasted text) */}
        {warnings.length > 0 && (
          <div
            className="mx-6 mb-2 max-h-28 overflow-y-auto rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 beats-scroll"
            role="status"
          >
            <p className="mb-1 flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              {warnings.length} timestamp {warnings.length === 1 ? 'warning' : 'warnings'} — your text is preserved:
            </p>
            <ul className="list-disc space-y-0.5 pl-5">
              {warnings.slice(0, 6).map((w, i) => (
                <li key={`${w.lineNumber}-${i}`}>
                  Line {w.lineNumber}: {w.message}
                </li>
              ))}
              {warnings.length > 6 && (
                <li>And {warnings.length - 6} more warnings.</li>
              )}
            </ul>
          </div>
        )}

        {/* Saved notice */}
        {savedNotice && (
          <div className="mx-6 mb-2 flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <Check className="h-4 w-4" />
            {savedNotice}
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-6 py-4">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={downloadCopy}
              onChange={(e) => setDownloadCopy(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <Download className="h-3.5 w-3.5" />
            Also download .lrc file
          </label>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              <Save className="h-4 w-4" />
              Save &amp; Re-sync
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
