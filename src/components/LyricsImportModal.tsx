import React, { useEffect, useState } from 'react';
import { AlertCircle, Upload, X } from 'lucide-react';
import type { Track } from '../types/music';

interface LyricsImportModalProps {
  isOpen: boolean;
  sourceFileName: string;
  validationError: string | null;
  tracks: Track[];
  lyricsFolderName: string | null;
  onCancel: () => void;
  onConfirm: (targetTrack: Track) => void;
}

/**
 * Approved UI Addition (a): Song picker modal shown ONLY when the user imports an .lrc file.
 * Never guesses the target song from the .lrc filename; user must explicitly select a song.
 */
export const LyricsImportModal: React.FC<LyricsImportModalProps> = ({
  isOpen,
  sourceFileName,
  validationError,
  tracks,
  lyricsFolderName,
  onCancel,
  onConfirm,
}) => {
  const [selectedId, setSelectedId] = useState('');

  useEffect(() => {
    if (isOpen) setSelectedId('');
  }, [isOpen, sourceFileName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const selectedTrack = tracks.find((t) => t.id === selectedId) ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lyrics-import-title"
      onClick={onCancel}
    >
      <div
        className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="lyrics-import-title" className="text-base font-bold tracking-[-0.02em]">
              Import Lyrics File
            </h2>
            <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
              Source: <span className="font-mono text-[var(--text-secondary)]">{sourceFileName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close import dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {validationError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-600 dark:text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <span>{validationError}</span>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor="lyrics-import-target" className="text-xs font-semibold text-[var(--text-secondary)]">
              Choose the song to link these lyrics to:
            </label>
            <select
              id="lyrics-import-target"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="">-- Select a song --</option>
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} — {t.artist} ({t.fileName})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[var(--text-muted)]">
              {selectedTrack
                ? `Will copy as "${selectedTrack.stem}.lrc"${lyricsFolderName ? ` in ${lyricsFolderName}` : ''}. Original file stays untouched. Any existing file is backed up to .bak first.`
                : 'Select a target song from your library. The original file will not be moved or deleted.'}
            </p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            {validationError ? 'Close' : 'Cancel'}
          </button>
          {!validationError && (
            <button
              type="button"
              disabled={!selectedTrack}
              onClick={() => {
                if (selectedTrack) onConfirm(selectedTrack);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Upload className="h-3.5 w-3.5" />
              Import &amp; Sync
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
