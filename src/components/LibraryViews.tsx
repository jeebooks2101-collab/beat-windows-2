import React, { useState } from 'react';
import {
  ChevronLeft,
  FolderOpen,
  Heart,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { AlbumSummary, ArtistSummary, Playlist, ThemeMode, Track } from '../types/music';
import { formatDuration } from '../lib/libraryUtils';
import { BeatsLogo } from './BeatsLogo';
import { VirtualizedSongList } from './VirtualizedSongList';

/* -------------------------------------------------------------------------- */
/*                                HOME VIEW                                   */
/* -------------------------------------------------------------------------- */

interface HomeViewProps {
  theme: ThemeMode;
  recentTracks: Track[];
  favouriteTracks: Track[];
  playlists: Playlist[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  allTracks: Track[];
  showSetupBanner: boolean;
  onDismissSetupBanner: () => void;
  onPickMusicFolder: () => void;
  onPickLyricsFolder: () => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onOpenAlbum: (albumId: string) => void;
  onOpenArtist: (artistId: string) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onNavigateView: (view: 'songs' | 'albums' | 'artists' | 'recent' | 'favourites' | 'playlists') => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  theme,
  recentTracks,
  favouriteTracks,
  playlists,
  albums,
  artists,
  allTracks,
  showSetupBanner,
  onDismissSetupBanner,
  onPickMusicFolder,
  onPickLyricsFolder,
  onPlayTrack,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
  onNavigateView,
}) => {
  const getPlaylistCover = (pl: Playlist): string => {
    const first = allTracks.find((t) => pl.trackIds.includes(t.id));
    return first?.coverArt ?? albums[0]?.coverArt ?? '';
  };

  if (allTracks.length === 0) {
    return (
      <div className="animate-view-enter flex h-full min-h-[460px] flex-col items-center justify-center px-6 py-12 text-center">
        <BeatsLogo theme={theme} size={112} animated showWordmark className="mb-6 drop-shadow-xl" />
        <h1 className="text-[clamp(1.8rem,3vw,2.4rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          Welcome to Beats
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
          Your offline music player starts empty. Choose your music folder (mp3, flac, m4a, wav, ogg, opus) and your dedicated .lrc lyrics folder to build your library.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onPickMusicFolder}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 active:scale-[0.98]"
          >
            <FolderOpen className="h-4 w-4" />
            Choose Music Folder
          </button>

          <button
            type="button"
            onClick={onPickLyricsFolder}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] active:scale-[0.98]"
          >
            <FolderOpen className="h-4 w-4" />
            Choose Lyrics Folder
          </button>
        </div>

        <p className="mt-5 text-xs text-[var(--text-muted)]">
          No songs or lyrics are preinstalled. Everything stays offline on your device.
        </p>
      </div>
    );
  }

  return (
    <div className="animate-view-enter flex flex-col gap-9 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
            Home
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Your offline music library · {allTracks.length} songs · {albums.length} albums
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (allTracks[0]) onPlayTrack(allTracks[0], allTracks);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 active:scale-[0.98]"
        >
          <Play className="h-4 w-4 fill-current" />
          Play Library
        </button>
      </div>

      {/* First-launch folder setup banner (clean, dismissible) */}
      {showSetupBanner && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 shadow-[var(--shadow-card)]">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Connect your offline folders
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Select a local music folder (mp3, flac, m4a, wav, ogg, opus) and a dedicated .lrc lyrics folder.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onPickMusicFolder}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition-opacity hover:opacity-90"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Choose Music Folder
            </button>
            <button
              type="button"
              onClick={onPickLyricsFolder}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap transition-colors hover:bg-[var(--bg-surface-hover)]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Choose Lyrics Folder
            </button>
            <button
              type="button"
              onClick={onDismissSetupBanner}
              aria-label="Dismiss folder setup banner"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Recently Played Row */}
      <section aria-labelledby="home-recent-heading">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 id="home-recent-heading" className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Recently Played
          </h2>
          <button
            type="button"
            onClick={() => onNavigateView('recent')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            See all
          </button>
        </div>
        <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
          {recentTracks.slice(0, 8).map((track) => (
            <button
              key={track.id}
              type="button"
              onClick={() => onPlayTrack(track, recentTracks)}
              className="group w-[158px] shrink-0 text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-2xl"
            >
              <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[var(--bg-surface-active)] shadow-[var(--shadow-card)]">
                <img
                  src={track.coverArt}
                  alt={track.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
                <span className="absolute right-2.5 bottom-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </span>
              </div>
              <p className="mt-2.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                {track.title}
              </p>
              <p className="truncate text-xs text-[var(--text-muted)]">{track.artist}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Favourites Row */}
      <section aria-labelledby="home-fav-heading">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 id="home-fav-heading" className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Favourites
          </h2>
          <button
            type="button"
            onClick={() => onNavigateView('favourites')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            See all
          </button>
        </div>
        {favouriteTracks.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">Heart any song to keep it handy here.</p>
        ) : (
          <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
            {favouriteTracks.slice(0, 8).map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => onPlayTrack(track, favouriteTracks)}
                className="group w-[158px] shrink-0 text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-2xl"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[var(--bg-surface-active)] shadow-[var(--shadow-card)]">
                  <img
                    src={track.coverArt}
                    alt={track.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                  <span className="absolute right-2.5 bottom-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-md">
                    <Heart className="h-3.5 w-3.5 fill-current" />
                  </span>
                </div>
                <p className="mt-2.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                  {track.title}
                </p>
                <p className="truncate text-xs text-[var(--text-muted)]">{track.artist}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Playlists Row */}
      <section aria-labelledby="home-playlists-heading">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 id="home-playlists-heading" className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Playlists
          </h2>
          <button
            type="button"
            onClick={() => onNavigateView('playlists')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            Manage
          </button>
        </div>
        <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
          {playlists.map((pl) => {
            const cover = getPlaylistCover(pl);
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => onOpenPlaylist(pl.id)}
                className="group w-[196px] shrink-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <div className="aspect-[16/10] w-full overflow-hidden rounded-xl bg-[var(--bg-surface-active)]">
                  {cover ? (
                    <img
                      src={cover}
                      alt={pl.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                      <ListMusic className="h-6 w-6" />
                    </div>
                  )}
                </div>
                <p className="mt-2.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                  {pl.name}
                </p>
                <p className="truncate text-xs text-[var(--text-muted)] tabular-nums">
                  {pl.trackIds.length} {pl.trackIds.length === 1 ? 'song' : 'songs'}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Albums Grid */}
      <section aria-labelledby="home-albums-heading">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 id="home-albums-heading" className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Albums
          </h2>
          <button
            type="button"
            onClick={() => onNavigateView('albums')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            See all
          </button>
        </div>
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {albums.map((album) => (
            <button
              key={album.id}
              type="button"
              onClick={() => onOpenAlbum(album.id)}
              className="group text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-2xl"
            >
              <div className="aspect-square w-full overflow-hidden rounded-2xl bg-[var(--bg-surface-active)] shadow-[var(--shadow-card)]">
                <img
                  src={album.coverArt}
                  alt={album.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
              </div>
              <p className="mt-2.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                {album.title}
              </p>
              <p className="truncate text-xs text-[var(--text-muted)]">
                {album.artist}
                {album.year ? ` · ${album.year}` : ''}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Artists as Round Cards */}
      <section aria-labelledby="home-artists-heading">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 id="home-artists-heading" className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Artists
          </h2>
          <button
            type="button"
            onClick={() => onNavigateView('artists')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
          >
            See all
          </button>
        </div>
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-4 lg:grid-cols-5">
          {artists.map((artist) => (
            <button
              key={artist.id}
              type="button"
              onClick={() => onOpenArtist(artist.id)}
              className="group flex flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-2xl p-2 transition-colors hover:bg-[var(--bg-surface-hover)]"
            >
              <div className="aspect-square w-full max-w-[140px] overflow-hidden rounded-full bg-[var(--bg-surface-active)] shadow-[var(--shadow-card)]">
                <img
                  src={artist.coverArt}
                  alt={artist.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                />
              </div>
              <p className="mt-3 max-w-full truncate text-sm font-semibold text-[var(--text-primary)]">
                {artist.name}
              </p>
              <p className="text-xs text-[var(--text-muted)] tabular-nums">
                {artist.tracks.length} {artist.tracks.length === 1 ? 'song' : 'songs'}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               ALBUMS VIEW                                  */
/* -------------------------------------------------------------------------- */

interface AlbumsViewProps {
  albums: AlbumSummary[];
  selectedAlbumId: string | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  favouriteIds: Set<string>;
  playlists: Playlist[];
  onSelectAlbum: (id: string | null) => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onToggleFavourite: (trackId: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
}

export const AlbumsView: React.FC<AlbumsViewProps> = ({
  albums,
  selectedAlbumId,
  currentTrackId,
  isPlaying,
  favouriteIds,
  playlists,
  onSelectAlbum,
  onPlayTrack,
  onToggleFavourite,
  onAddToPlaylist,
}) => {
  const selected = albums.find((a) => a.id === selectedAlbumId) ?? null;

  if (selected) {
    return (
      <div className="animate-view-enter flex h-full min-h-0 flex-col gap-6">
        <div>
          <button
            type="button"
            onClick={() => onSelectAlbum(null)}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-4 w-4" />
            All Albums
          </button>

          <div className="flex flex-wrap items-end gap-6">
            <img
              src={selected.coverArt}
              alt={selected.title}
              className="h-36 w-36 rounded-2xl object-cover shadow-[var(--shadow-cover)] sm:h-44 sm:w-44"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--accent)]">Album</p>
              <h1 className="mt-1 truncate text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)]">
                {selected.title}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
                {selected.artist}
                {selected.year ? ` · ${selected.year}` : ''}
                {` · ${selected.tracks.length} ${selected.tracks.length === 1 ? 'song' : 'songs'}`}
                {` · ${formatDuration(selected.totalDuration)}`}
              </p>

              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => selected.tracks[0] && onPlayTrack(selected.tracks[0], selected.tracks)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Play Album
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const shuffled = [...selected.tracks].sort(() => Math.random() - 0.5);
                    if (shuffled[0]) onPlayTrack(shuffled[0], shuffled);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <Shuffle className="h-4 w-4" />
                  Shuffle
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1">
          <VirtualizedSongList
            tracks={selected.tracks}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            favouriteIds={favouriteIds}
            playlists={playlists}
            onPlayTrack={onPlayTrack}
            onToggleFavourite={onToggleFavourite}
            onAddToPlaylist={onAddToPlaylist}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-view-enter flex flex-col gap-6 pb-8">
      <div>
        <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          Albums
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
          {albums.length} albums in library
        </p>
      </div>

      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {albums.map((album) => (
          <button
            key={album.id}
            type="button"
            onClick={() => onSelectAlbum(album.id)}
            className="group text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-2xl"
          >
            <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[var(--bg-surface-active)] shadow-[var(--shadow-card)]">
              <img
                src={album.coverArt}
                alt={album.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
              />
            </div>
            <p className="mt-3 truncate text-sm font-semibold text-[var(--text-primary)]">
              {album.title}
            </p>
            <p className="truncate text-xs text-[var(--text-muted)] tabular-nums">
              {album.artist} · {album.tracks.length} {album.tracks.length === 1 ? 'song' : 'songs'}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               ARTISTS VIEW                                 */
/* -------------------------------------------------------------------------- */

interface ArtistsViewProps {
  artists: ArtistSummary[];
  selectedArtistId: string | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  favouriteIds: Set<string>;
  playlists: Playlist[];
  onSelectArtist: (id: string | null) => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onToggleFavourite: (trackId: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
}

export const ArtistsView: React.FC<ArtistsViewProps> = ({
  artists,
  selectedArtistId,
  currentTrackId,
  isPlaying,
  favouriteIds,
  playlists,
  onSelectArtist,
  onPlayTrack,
  onToggleFavourite,
  onAddToPlaylist,
}) => {
  const selected = artists.find((a) => a.id === selectedArtistId) ?? null;

  if (selected) {
    return (
      <div className="animate-view-enter flex h-full min-h-0 flex-col gap-6">
        <div>
          <button
            type="button"
            onClick={() => onSelectArtist(null)}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-4 w-4" />
            All Artists
          </button>

          <div className="flex flex-wrap items-center gap-6">
            <img
              src={selected.coverArt}
              alt={selected.name}
              className="h-32 w-32 rounded-full object-cover shadow-[var(--shadow-cover)] sm:h-40 sm:w-40"
            />
            <div>
              <p className="text-xs font-semibold text-[var(--accent)]">Artist</p>
              <h1 className="mt-1 text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)]">
                {selected.name}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
                {selected.albums.length} {selected.albums.length === 1 ? 'album' : 'albums'} · {selected.tracks.length} {selected.tracks.length === 1 ? 'song' : 'songs'}
              </p>
              <button
                type="button"
                onClick={() => selected.tracks[0] && onPlayTrack(selected.tracks[0], selected.tracks)}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                <Play className="h-4 w-4 fill-current" />
                Play All
              </button>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1">
          <VirtualizedSongList
            tracks={selected.tracks}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            favouriteIds={favouriteIds}
            playlists={playlists}
            onPlayTrack={onPlayTrack}
            onToggleFavourite={onToggleFavourite}
            onAddToPlaylist={onAddToPlaylist}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-view-enter flex flex-col gap-6 pb-8">
      <div>
        <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          Artists
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
          {artists.length} artists in library
        </p>
      </div>

      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {artists.map((artist) => (
          <button
            key={artist.id}
            type="button"
            onClick={() => onSelectArtist(artist.id)}
            className="group flex flex-col items-center rounded-2xl p-4 text-center transition-colors hover:bg-[var(--bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <div className="aspect-square w-full max-w-[160px] overflow-hidden rounded-full bg-[var(--bg-surface-active)] shadow-[var(--shadow-card)]">
              <img
                src={artist.coverArt}
                alt={artist.name}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
              />
            </div>
            <p className="mt-3 max-w-full truncate text-sm font-semibold text-[var(--text-primary)]">
              {artist.name}
            </p>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {artist.albums.length} {artist.albums.length === 1 ? 'album' : 'albums'} · {artist.tracks.length} {artist.tracks.length === 1 ? 'song' : 'songs'}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                              PLAYLISTS VIEW                                */
/* -------------------------------------------------------------------------- */

interface PlaylistsViewProps {
  playlists: Playlist[];
  allTracks: Track[];
  selectedPlaylistId: string | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  favouriteIds: Set<string>;
  onSelectPlaylist: (id: string | null) => void;
  onCreatePlaylist: (name: string, description?: string) => void;
  onRenamePlaylist: (id: string, name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onAddTrackToPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onToggleFavourite: (trackId: string) => void;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({
  playlists,
  allTracks,
  selectedPlaylistId,
  currentTrackId,
  isPlaying,
  favouriteIds,
  onSelectPlaylist,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onPlayTrack,
  onToggleFavourite,
}) => {
  const [newName, setNewName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showAddSongs, setShowAddSongs] = useState(false);

  const selected = playlists.find((p) => p.id === selectedPlaylistId) ?? null;

  const submitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setNewName('');
    setIsCreating(false);
  };

  if (selected) {
    const playlistTracks = selected.trackIds
      .map((id) => allTracks.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
    const availableTracks = allTracks.filter((t) => !selected.trackIds.includes(t.id));

    return (
      <div className="animate-view-enter flex h-full min-h-0 flex-col gap-6">
        <div>
          <button
            type="button"
            onClick={() => {
              onSelectPlaylist(null);
              setShowAddSongs(false);
            }}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-4 w-4" />
            All Playlists
          </button>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--accent)]">Playlist</p>
              {renamingId === selected.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameDraft.trim()) {
                      onRenamePlaylist(selected.id, renameDraft.trim());
                    }
                    setRenamingId(null);
                  }}
                  className="mt-1 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    autoFocus
                    aria-label="Rename playlist"
                    className="rounded-xl border border-[var(--accent)] bg-[var(--bg-app)] px-3 py-1.5 text-xl font-bold text-[var(--text-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingId(null)}
                    className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <h1 className="mt-1 truncate text-3xl font-bold tracking-[-0.03em] text-[var(--text-primary)]">
                  {selected.name}
                </h1>
              )}
              <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
                {playlistTracks.length} {playlistTracks.length === 1 ? 'song' : 'songs'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {playlistTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPlayTrack(playlistTracks[0], playlistTracks)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Play
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAddSongs((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                <Plus className="h-4 w-4" />
                Add Songs
              </button>

              <button
                type="button"
                onClick={() => {
                  setRenamingId(selected.id);
                  setRenameDraft(selected.name);
                }}
                aria-label="Rename playlist"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-4 w-4" />
              </button>

              {confirmDeleteId === selected.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePlaylist(selected.id);
                      setConfirmDeleteId(null);
                      onSelectPlaylist(null);
                    }}
                    className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selected.id)}
                  aria-label="Delete playlist"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-rose-500/40 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Inline Add Songs panel */}
        {showAddSongs && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Add songs to {selected.name}</p>
              <button
                type="button"
                onClick={() => setShowAddSongs(false)}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Done
              </button>
            </div>
            {availableTracks.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">All songs in your library are already in this playlist.</p>
            ) : (
              <div className="beats-scroll grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {availableTracks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onAddTrackToPlaylist(selected.id, t.id)}
                    className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <img src={t.coverArt} alt="" className="h-8 w-8 rounded-lg object-cover" />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
                          {t.title}
                        </span>
                        <span className="block truncate text-[11px] text-[var(--text-muted)]">
                          {t.artist}
                        </span>
                      </span>
                    </span>
                    <Plus className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1">
          <VirtualizedSongList
            tracks={playlistTracks}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            favouriteIds={favouriteIds}
            playlists={playlists}
            onPlayTrack={onPlayTrack}
            onToggleFavourite={onToggleFavourite}
            onAddToPlaylist={onAddTrackToPlaylist}
            onRemoveFromView={(trackId) => onRemoveTrackFromPlaylist(selected.id, trackId)}
            removeLabel="Remove from playlist"
            emptyTitle="This playlist is empty"
            emptySubtitle="Click Add Songs above to start adding tracks."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-view-enter flex flex-col gap-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
            Playlists
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
            {playlists.length} saved playlists
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          New Playlist
        </button>
      </div>

      {isCreating && (
        <form
          onSubmit={submitCreate}
          className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Playlist name..."
            autoFocus
            aria-label="New playlist name"
            className="min-w-[220px] flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => {
              setIsCreating(false);
              setNewName('');
            }}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            Cancel
          </button>
        </form>
      )}

      {playlists.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-12 text-center">
          <p className="text-base font-semibold text-[var(--text-primary)]">No playlists yet</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Create your first playlist to organize songs offline.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {playlists.map((pl) => {
            const firstTrack = allTracks.find((t) => pl.trackIds.includes(t.id));
            return (
              <div
                key={pl.id}
                className="group relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] transition-colors hover:bg-[var(--bg-surface-hover)]"
              >
                <button
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-xl"
                >
                  <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-[var(--bg-surface-active)]">
                    {firstTrack ? (
                      <img
                        src={firstTrack.coverArt}
                        alt={pl.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                        <ListMusic className="h-8 w-8" />
                      </div>
                    )}
                  </div>
                  <p className="mt-3 truncate text-base font-bold text-[var(--text-primary)]">
                    {pl.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                    {pl.trackIds.length} {pl.trackIds.length === 1 ? 'song' : 'songs'}
                    {pl.description ? ` · ${pl.description}` : ''}
                  </p>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               SEARCH VIEW                                  */
/* -------------------------------------------------------------------------- */

interface SearchViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  results: {
    tracks: Track[];
    albums: AlbumSummary[];
    artists: ArtistSummary[];
    playlists: Playlist[];
  };
  currentTrackId: string | null;
  isPlaying: boolean;
  favouriteIds: Set<string>;
  playlists: Playlist[];
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onToggleFavourite: (trackId: string) => void;
  onAddToPlaylist: (playlistId: string, trackId: string) => void;
  onOpenAlbum: (id: string) => void;
  onOpenArtist: (id: string) => void;
  onOpenPlaylist: (id: string) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  onQueryChange,
  results,
  currentTrackId,
  isPlaying,
  favouriteIds,
  playlists,
  onPlayTrack,
  onToggleFavourite,
  onAddToPlaylist,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
}) => {
  const hasAny =
    results.tracks.length > 0 ||
    results.albums.length > 0 ||
    results.artists.length > 0 ||
    results.playlists.length > 0;

  return (
    <div className="animate-view-enter flex h-full min-h-0 flex-col gap-6">
      <div>
        <h1 className="text-[clamp(1.65rem,2.6vw,2.15rem)] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          Search
        </h1>
        <div className="mt-3 max-w-lg">
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search songs, albums, artists, playlists, or file names..."
            aria-label="Search library input"
            autoFocus
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
      </div>

      {!query.trim() ? (
        <p className="text-sm text-[var(--text-muted)]">
          Start typing to search instantly across your offline library.
        </p>
      ) : !hasAny ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-12 text-center">
          <p className="text-base font-semibold text-[var(--text-primary)]">No matches for &ldquo;{query}&rdquo;</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Try searching by song title, artist, album, or file name.</p>
        </div>
      ) : (
        <div className="beats-scroll flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto pb-8">
          {results.artists.length > 0 && (
            <section>
              <h2 className="mb-3 text-base font-bold text-[var(--text-primary)]">Artists</h2>
              <div className="flex flex-wrap gap-4">
                {results.artists.map((artist) => (
                  <button
                    key={artist.id}
                    type="button"
                    onClick={() => onOpenArtist(artist.id)}
                    className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 hover:bg-[var(--bg-surface-hover)]"
                  >
                    <img src={artist.coverArt} alt="" className="h-10 w-10 rounded-full object-cover" />
                    <span className="text-sm font-semibold text-[var(--text-primary)]">{artist.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.albums.length > 0 && (
            <section>
              <h2 className="mb-3 text-base font-bold text-[var(--text-primary)]">Albums</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {results.albums.map((album) => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => onOpenAlbum(album.id)}
                    className="group text-left"
                  >
                    <img src={album.coverArt} alt={album.title} className="aspect-square w-full rounded-xl object-cover" />
                    <p className="mt-2 truncate text-sm font-semibold text-[var(--text-primary)]">{album.title}</p>
                    <p className="truncate text-xs text-[var(--text-muted)]">{album.artist}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.playlists.length > 0 && (
            <section>
              <h2 className="mb-3 text-base font-bold text-[var(--text-primary)]">Playlists</h2>
              <div className="flex flex-wrap gap-3">
                {results.playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onOpenPlaylist(pl.id)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    {pl.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.tracks.length > 0 && (
            <section className="min-h-[260px]">
              <h2 className="mb-3 text-base font-bold text-[var(--text-primary)]">Songs</h2>
              <div className="h-[340px]">
                <VirtualizedSongList
                  tracks={results.tracks}
                  currentTrackId={currentTrackId}
                  isPlaying={isPlaying}
                  favouriteIds={favouriteIds}
                  playlists={playlists}
                  onPlayTrack={onPlayTrack}
                  onToggleFavourite={onToggleFavourite}
                  onAddToPlaylist={onAddToPlaylist}
                />
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
