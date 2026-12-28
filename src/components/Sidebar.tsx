import React from 'react';
import {
  Clock,
  Disc3,
  Heart,
  Home,
  ListMusic,
  Moon,
  Music2,
  Search,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { AppView, ThemeMode } from '../types/music';
import { BeatsLogo } from './BeatsLogo';
import { LiquidGlassLayer } from './LiquidGlass';

interface SidebarProps {
  activeView: AppView;
  searchQuery: string;
  theme: ThemeMode;
  liquidGlass?: boolean;
  onSelectView: (view: AppView) => void;
  onSearchChange: (q: string) => void;
  onToggleTheme: () => void;
  totalSongs: number;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'songs', label: 'Songs', icon: Music2 },
  { id: 'albums', label: 'Albums', icon: Disc3 },
  { id: 'artists', label: 'Artists', icon: Users },
  { id: 'recent', label: 'Recently Played', icon: Clock },
  { id: 'favourites', label: 'Favourites', icon: Heart },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  searchQuery,
  theme,
  liquidGlass = false,
  onSelectView,
  onSearchChange,
  onToggleTheme,
  totalSongs,
}) => {
  return (
    <aside
      className={`relative flex h-full w-[228px] shrink-0 flex-col overflow-hidden border-r border-[var(--border-subtle)] px-3 py-4 max-md:w-[68px] max-md:items-center max-md:px-2 ${
        liquidGlass ? 'bg-transparent liquid-glass-edge' : 'bg-[var(--bg-sidebar)]'
      }`}
      aria-label="Library navigation"
    >
      <LiquidGlassLayer active={liquidGlass} radiusClassName="rounded-none" intensity="subtle" />
      <div className="relative z-10 flex h-full w-full flex-col max-md:items-center">
      {/* Brand Wordmark */}
      <button
        type="button"
        onClick={() => onSelectView('home')}
        className="mb-4 flex items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-opacity hover:opacity-85 max-md:justify-center max-md:px-0"
      >
        <BeatsLogo theme={theme} size={34} />
        <span className="truncate text-[18px] font-bold tracking-[-0.03em] text-[var(--text-primary)] max-md:hidden">
          Beats
        </span>
      </button>

      {/* Search input */}
      <div className="relative mb-4 w-full max-md:hidden">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => {
            const val = e.target.value;
            onSearchChange(val);
            if (val.trim().length > 0 && activeView !== 'search') {
              onSelectView('search');
            }
          }}
          onFocus={() => {
            if (searchQuery.trim().length > 0) onSelectView('search');
          }}
          placeholder="Search"
          aria-label="Search library"
          className="w-full rounded-xl border border-transparent bg-[var(--bg-input)] py-2 pl-8 pr-7 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--accent)] focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Compact search button for narrow viewports */}
      <button
        type="button"
        onClick={() => onSelectView('search')}
        aria-label="Search"
        className={`mb-2 hidden h-10 w-10 items-center justify-center rounded-xl transition-colors max-md:flex ${
          activeView === 'search'
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
        }`}
      >
        <Search className="h-[18px] w-[18px]" />
      </button>

      {/* Primary navigation links */}
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto no-scrollbar">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeView === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectView(id)}
              aria-current={isActive ? 'page' : undefined}
              title={label}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] max-md:h-10 max-md:w-10 max-md:justify-center max-md:px-0 ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate max-md:hidden">{label}</span>
              {id === 'songs' && (
                <span className="ml-auto text-[11px] tabular-nums text-[var(--text-muted)] max-md:hidden">
                  {totalSongs}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Settings + Theme toggle */}
      <div className="mt-3 flex flex-col gap-1 border-t border-[var(--border-subtle)] pt-3">
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium text-[var(--text-secondary)] whitespace-nowrap transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] max-md:h-10 max-md:w-10 max-md:justify-center max-md:px-0"
        >
          {theme === 'dark' ? (
            <Sun className="h-[18px] w-[18px] shrink-0" />
          ) : (
            <Moon className="h-[18px] w-[18px] shrink-0" />
          )}
          <span className="truncate max-md:hidden">
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView('settings')}
          aria-current={activeView === 'settings' ? 'page' : undefined}
          title="Settings"
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] max-md:h-10 max-md:w-10 max-md:justify-center max-md:px-0 ${
            activeView === 'settings'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate max-md:hidden">Settings</span>
        </button>
      </div>
      </div>
    </aside>
  );
};
