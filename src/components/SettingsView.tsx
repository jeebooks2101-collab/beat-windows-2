import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CopyCheck,
  FolderOpen,
  Info,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Type,
} from 'lucide-react';
import type { AppSettings, FolderStatus, Track } from '../types/music';
import {
  ACCENT_SWATCHES,
  findDuplicateGroups,
  formatFileSize,
  LYRICS_FONTS,
  LYRICS_SIZE_PRESETS,
} from '../lib/libraryUtils';
import { BeatsLogo } from './BeatsLogo';
import { AboutBeatsModal } from './AboutBeatsModal';

interface SettingsViewProps {
  settings: AppSettings;
  tracks: Track[];
  musicFolder: FolderStatus;
  lyricsFolder: FolderStatus;
  hasRealMusicFolder: boolean;
  onPickMusicFolder: () => void;
  onRescanMusicFolder: () => void;
  onPickLyricsFolder: () => void;
  onRescanLyricsFolder: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRemoveDuplicateTracks: (removeIds: string[], fallbackKeepId?: string) => void;
  onRestoreSampleData: () => void;
  lyricsConflicts?: Array<{ stemKey: string; lrcFileName: string; tracks: Track[]; selectedTrackId: string | null }>;
  onSelectLyricsConflict?: (stemKey: string, trackId: string) => void;
  onOpenDefaultApps?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  tracks,
  musicFolder,
  lyricsFolder,
  hasRealMusicFolder,
  onPickMusicFolder,
  onRescanMusicFolder,
  onPickLyricsFolder,
  onRescanLyricsFolder,
  onUpdateSettings,
  onRemoveDuplicateTracks,
  onRestoreSampleData,
  lyricsConflicts = [],
  onSelectLyricsConflict,
  onOpenDefaultApps,
}) => {
  const [hasScannedDuplicates, setHasScannedDuplicates] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const duplicateGroups = useMemo(() => findDuplicateGroups(tracks), [tracks]);
  const totalDuplicatesCount = useMemo(
    () => duplicateGroups.reduce((sum, g) => sum + g.duplicates.length, 0),
    [duplicateGroups],
  );
  const songsWithLyrics = useMemo(
    () => tracks.filter((t) => Boolean(t.rawLrc && t.rawLrc.trim().length > 0)),
    [tracks],
  );

  const activeFont = useMemo(
    () => LYRICS_FONTS.find((f) => f.id === settings.lyricsFont) ?? LYRICS_FONTS[0],
    [settings.lyricsFont],
  );

  const currentScale = Math.min(1.6, Math.max(0.75, settings.lyricsScale || 1));

  const handleFindDuplicates = () => {
    setHasScannedDuplicates(true);
  };

  const handleRemoveAllDuplicates = () => {
    const idsToRemove = duplicateGroups.flatMap((g) => g.duplicates.map((t) => t.id));
    onRemoveDuplicateTracks(idsToRemove, duplicateGroups[0]?.best.id);
  };

  return (
    <div className="animate-view-enter mx-auto flex max-w-3xl flex-col gap-8 pb-12">
      <div>
        <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Manage your offline folders, lyrics font and size, duplicate songs, theme, and shortcuts.
        </p>
      </div>

      {/* Offline Folders */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-folders-heading">
        <h2 id="settings-folders-heading" className="text-base font-bold text-[var(--text-primary)]">
          Offline Library Folders
        </h2>

        {/* Music Folder Card */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Music Folder</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Scans mp3, flac, m4a, wav, ogg, and opus files recursively across all subfolders.
              </p>

              <p className="mt-2.5 text-xs font-medium text-[var(--text-secondary)]">
                Selected:{' '}
                <span className="font-mono text-[var(--text-primary)]">
                  {musicFolder.path ?? musicFolder.name ?? 'No folder selected'}
                </span>
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                {musicFolder.isScanning
                  ? musicFolder.scanProgress ?? 'Scanning...'
                  : `${musicFolder.count} ${musicFolder.count === 1 ? 'song' : 'songs'} found`}
              </p>

              {musicFolder.error && (
                <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-rose-500">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{musicFolder.error}</span>
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onPickMusicFolder}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {musicFolder.name ? 'Change Music Folder' : 'Choose Music Folder'}
              </button>

              {hasRealMusicFolder && (
                <button
                  type="button"
                  onClick={onRescanMusicFolder}
                  disabled={musicFolder.isScanning}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${musicFolder.isScanning ? 'animate-spin' : ''}`} />
                  Rescan
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Lyrics Folder Card */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Lyrics Folder (.lrc)</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Matches by file name first, then by artist and title tags. Edited lyrics save back to this folder.
              </p>

              <p className="mt-2.5 text-xs font-medium text-[var(--text-secondary)]">
                Selected:{' '}
                <span className="font-mono text-[var(--text-primary)]">
                  {lyricsFolder.path ?? lyricsFolder.name ?? 'No folder selected'}
                </span>
              </p>

              <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                {lyricsFolder.count} lyrics files found, {lyricsFolder.matchedCount ?? 0} songs matched
              </p>

              {lyricsFolder.error && (
                <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-rose-500">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{lyricsFolder.error}</span>
                </p>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onPickLyricsFolder}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {lyricsFolder.name ? 'Change Lyrics Folder' : 'Choose Lyrics Folder'}
              </button>

              {lyricsFolder.name && (
                <button
                  type="button"
                  onClick={onRescanLyricsFolder}
                  disabled={lyricsFolder.isScanning}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${lyricsFolder.isScanning ? 'animate-spin' : ''}`} />
                  Rescan
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Lyrics Font & Size */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-lyrics-font-heading">
        <div className="flex items-center gap-2">
          <Type className="h-4 w-4 text-[var(--accent)]" />
          <h2 id="settings-lyrics-font-heading" className="text-base font-bold text-[var(--text-primary)]">
            Lyrics Font &amp; Size
          </h2>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-sm font-semibold text-[var(--text-primary)]">Font Style</p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Offline system fonts styled for crisp, readable synced lyrics. Saved automatically.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {LYRICS_FONTS.map((font) => {
              const selected = settings.lyricsFont === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => onUpdateSettings({ lyricsFont: font.id })}
                  aria-pressed={selected}
                  className={`flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-colors ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {font.name}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />}
                  </div>
                  <span
                    className="w-full truncate text-base leading-snug text-[var(--text-primary)]"
                    style={{
                      fontFamily: font.family,
                      letterSpacing: font.tracking,
                      fontWeight: font.weight,
                    }}
                  >
                    The quick brown
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">{font.description}</span>
                </button>
              );
            })}
          </div>

          {/* Font Size Presets + Slider Bar */}
          <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">Font Size</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Pick a preset or slide smoothly to adjust synced lyrics size across all views.
                </p>
              </div>
              <span className="rounded-lg bg-[var(--bg-input)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                {Math.round(currentScale * 100)}%
              </span>
            </div>

            {/* Preset Buttons: Small, Medium, Large, Extra Large */}
            <div className="mt-3.5 flex flex-wrap gap-2">
              {LYRICS_SIZE_PRESETS.map((preset) => {
                const isSelected = Math.abs(currentScale - preset.scale) < 0.02;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateSettings({ lyricsScale: preset.scale })}
                    aria-pressed={isSelected}
                    className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Simple Range Slider Bar */}
            <div className="mt-4 flex items-center gap-3">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">A</span>
              <div className="relative flex h-5 flex-1 items-center">
                <div
                  className="pointer-events-none absolute inset-x-0 h-1 rounded-full bg-[var(--border-strong)]"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent)]"
                    style={{
                      width: `${((currentScale - 0.75) / (1.6 - 0.75)) * 100}%`,
                    }}
                  />
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.6}
                  step={0.05}
                  value={currentScale}
                  onChange={(e) => onUpdateSettings({ lyricsScale: Number(e.target.value) })}
                  aria-label="Lyrics font size slider"
                  className="beats-range relative z-10 h-5 w-full"
                />
              </div>
              <span className="text-base font-bold text-[var(--text-primary)]">A</span>
            </div>
          </div>

          {/* Live Lyrics Preview */}
          <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-5 py-4">
            <p className="text-[11px] font-semibold text-[var(--text-muted)]">Live Preview</p>
            <div className="mt-2 flex flex-col gap-1 overflow-hidden">
              <p
                className="leading-snug text-[var(--text-primary)] transition-[font-size] duration-150"
                style={{
                  fontFamily: activeFont.family,
                  letterSpacing: activeFont.tracking,
                  fontWeight: activeFont.weight,
                  fontSize: `calc(1.35rem * ${currentScale})`,
                }}
              >
                She&apos;s from Texas, I
              </p>
              <p
                className="leading-snug text-[var(--text-muted)] opacity-60 transition-[font-size] duration-150"
                style={{
                  fontFamily: activeFont.family,
                  letterSpacing: activeFont.tracking,
                  fontWeight: activeFont.weight,
                  fontSize: `calc(1.35rem * ${currentScale})`,
                }}
              >
                can tell by the way
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Approved UI (d): Duplicate-.lrc conflict selector — shown ONLY when a conflict exists */}
      {lyricsConflicts.length > 0 && (
        <section className="flex flex-col gap-4" aria-labelledby="settings-lyrics-conflicts-heading">
          <h2 id="settings-lyrics-conflicts-heading" className="text-base font-bold text-amber-500">
            Lyrics Name Conflicts
          </h2>
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 shadow-[var(--shadow-card)]">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
              Multiple songs in different subfolders share the same base name. Pick which song should receive each .lrc file:
            </p>
            <div className="mt-3 flex flex-col gap-3">
              {lyricsConflicts.map((conflict) => (
                <div
                  key={conflict.stemKey}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs"
                >
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {conflict.lrcFileName}
                  </span>
                  <select
                    aria-label={`Select song for ${conflict.lrcFileName}`}
                    value={conflict.selectedTrackId ?? ''}
                    onChange={(e) => {
                      if (onSelectLyricsConflict && e.target.value) {
                        onSelectLyricsConflict(conflict.stemKey, e.target.value);
                      }
                    }}
                    className="max-w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-app)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    <option value="">-- Choose song --</option>
                    {conflict.tracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.relativePath || t.fileName})
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Approved UI (b): Songs with Lyrics list */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-songs-with-lyrics-heading">
        <h2 id="settings-songs-with-lyrics-heading" className="text-base font-bold text-[var(--text-primary)]">
          Songs with Lyrics
        </h2>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs text-[var(--text-muted)] tabular-nums">
            {songsWithLyrics.length} {songsWithLyrics.length === 1 ? 'song' : 'songs'} linked to an .lrc file
          </p>
          {songsWithLyrics.length > 0 && (
            <div className="beats-scroll mt-3 max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]">
              {songsWithLyrics.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[var(--text-primary)]">{t.title}</p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">{t.artist}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-[var(--text-secondary)]">
                    {t.lrcFileName || `${t.stem}.lrc`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Duplicate Songs Finder */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-duplicates-heading">
        <div className="flex items-center gap-2">
          <CopyCheck className="h-4 w-4 text-[var(--accent)]" />
          <h2 id="settings-duplicates-heading" className="text-base font-bold text-[var(--text-primary)]">
            Duplicate Songs
          </h2>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Find Duplicate Copies &amp; Keep Best
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Matches songs with the same name ending in copy tags like{' '}
                <code className="rounded bg-[var(--bg-input)] px-1 py-0.5 font-mono text-[11px]">(1)</code>,{' '}
                <code className="rounded bg-[var(--bg-input)] px-1 py-0.5 font-mono text-[11px]">(2)</code>, or{' '}
                <code className="rounded bg-[var(--bg-input)] px-1 py-0.5 font-mono text-[11px]">copy</code>. Keeps the song with the larger file size.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleFindDuplicates}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                <Search className="h-3.5 w-3.5" />
                Find Duplicates
              </button>

              {hasScannedDuplicates && totalDuplicatesCount > 0 && (
                <button
                  type="button"
                  onClick={handleRemoveAllDuplicates}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Keep Best &amp; Remove {totalDuplicatesCount}
                </button>
              )}
            </div>
          </div>

          {hasScannedDuplicates && (
            <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
              {tracks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No songs loaded yet. Choose your music folder first to scan for duplicates.
                </p>
              ) : duplicateGroups.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-500">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>No duplicate songs found in your {tracks.length} loaded tracks.</span>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Found {duplicateGroups.length} duplicate{' '}
                    {duplicateGroups.length === 1 ? 'group' : 'groups'} ({totalDuplicatesCount}{' '}
                    extra {totalDuplicatesCount === 1 ? 'copy' : 'copies'} can be removed). Original
                    files on disk are untouched in browser preview.
                  </p>

                  {duplicateGroups.map((group) => (
                    <div
                      key={group.key}
                      className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2">
                        <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                          {group.label}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            onRemoveDuplicateTracks(
                              group.duplicates.map((d) => d.id),
                              group.best.id,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:opacity-85"
                        >
                          <Check className="h-3 w-3" />
                          Keep Best Only
                        </button>
                      </div>

                      <div className="divide-y divide-[var(--border-subtle)]">
                        {group.allTracks.map((t, idx) => {
                          const isBest = idx === 0;
                          return (
                            <div
                              key={t.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium text-[var(--text-primary)]">
                                  {t.fileName}
                                </p>
                                {t.relativePath && t.relativePath !== t.fileName && (
                                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                                    {t.relativePath}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                                  {t.format}
                                </span>
                                <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                                  {formatFileSize(t.fileSize)}
                                </span>
                                {isBest ? (
                                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-bold text-emerald-500">
                                    Keep (Best)
                                  </span>
                                ) : (
                                  <span className="rounded-md bg-rose-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-rose-500">
                                    Duplicate
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Appearance */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-appearance-heading">
        <h2 id="settings-appearance-heading" className="text-base font-bold text-[var(--text-primary)]">
          Appearance
        </h2>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">Theme</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Switch between dark and light themes. Saved automatically.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-[var(--bg-input)] p-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                aria-pressed={settings.theme === 'dark'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Dark
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                aria-pressed={settings.theme === 'light'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  settings.theme === 'light'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Light
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] py-4">
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">Theme Style</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Keep the Current theme or try Liquid Glass refracting the current album art.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-[var(--bg-input)] p-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ themeStyle: 'current' })}
                aria-pressed={settings.themeStyle === 'current'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  settings.themeStyle === 'current'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Current
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ themeStyle: 'liquid-glass' })}
                aria-pressed={settings.themeStyle === 'liquid-glass'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  settings.themeStyle === 'liquid-glass'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Liquid Glass
              </button>
            </div>
          </div>

          <div className="pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">Accent Colour</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Pick a fixed color or match the currently playing album art.
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    accentMode: settings.accentMode === 'album' ? 'custom' : 'album',
                  })
                }
                aria-pressed={settings.accentMode === 'album'}
                className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  settings.accentMode === 'album'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Match Album Art
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              {ACCENT_SWATCHES.map((swatch) => {
                const isSelected =
                  settings.accentMode === 'custom' && settings.customAccent.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        accentMode: 'custom',
                        customAccent: swatch.hex,
                      })
                    }
                    aria-label={`Set accent color to ${swatch.name}`}
                    title={swatch.name}
                    style={{ backgroundColor: swatch.hex }}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] ${
                      isSelected ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]' : ''
                    }`}
                  >
                    {isSelected && <Check className="h-4 w-4 text-white drop-shadow" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Keyboard Shortcuts & Data */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-shortcuts-heading">
        <h2 id="settings-shortcuts-heading" className="text-base font-bold text-[var(--text-primary)]">
          Keyboard Shortcuts
        </h2>
        <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-xs shadow-[var(--shadow-card)] sm:grid-cols-2">
          {[
            ['Space', 'Play / Pause'],
            ['Left / Right Arrow', 'Seek -5s / +5s'],
            ['Up / Down Arrow', 'Volume +5% / -5%'],
            ['M', 'Mute / Unmute'],
            ['N / P', 'Next / Previous Track'],
            ['S', 'Toggle Shuffle'],
            ['R', 'Cycle Repeat Mode'],
            ['L', 'Toggle Now Playing'],
          ].map(([key, action]) => (
            <div key={key} className="flex items-center justify-between rounded-lg bg-[var(--bg-app)] px-3 py-2">
              <span className="font-mono font-semibold text-[var(--text-primary)]">{key}</span>
              <span className="text-[var(--text-muted)]">{action}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">Clear Saved Library</p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Clears saved local folder references, playlists, and cached settings.
            </p>
          </div>
          <button
            type="button"
            onClick={onRestoreSampleData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </section>

      {/* Approved UI (c): Default Apps help text and button */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-default-apps-heading">
        <h2 id="settings-default-apps-heading" className="text-base font-bold text-[var(--text-primary)]">
          Default Music Player
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--text-primary)]">Open audio files with Beats</p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Windows 11 lets you pick your default music player manually. Open Default Apps, choose Beats, and assign .mp3, .flac, .m4a, .wav, .ogg, and .opus files.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenDefaultApps?.()}
            className="shrink-0 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            Open Windows Default Apps
          </button>
        </div>
      </section>

      {/* About Section with Animated Beats Logo Showcase */}
      <section className="flex flex-col gap-4" aria-labelledby="settings-about-heading">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-[var(--accent)]" />
          <h2 id="settings-about-heading" className="text-base font-bold text-[var(--text-primary)]">
            About
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          className="flex w-full items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <div className="flex items-center gap-4">
            <BeatsLogo theme={settings.theme} size={48} animated />
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">Beats</p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Offline music player with synced lyrics. Click to view the animated logo showcase.
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
            View Animation
          </span>
        </button>
      </section>

      <AboutBeatsModal isOpen={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
};
