/**
 * Offline Audio Engine
 * --------------------
 * Plays real local audio files (`HTMLAudioElement` via Object URLs in browser preview
 * or scoped Tauri `asset://` URLs in Windows 11 desktop builds) — zero external audio
 * URLs, zero internet requests, and zero unused sample synth overhead.
 */

import type { Track } from '../types/music';

export class OfflineAudioEngine {
  private audioEl: HTMLAudioElement;
  private currentTrack: Track | null = null;
  private isPlayingState = false;
  private volume = 0.72;
  private muted = false;
  private virtualTime = 0;
  private rafClock: number | null = null;
  private onTimeUpdate: (time: number) => void;
  private onEnded: () => void;

  constructor(callbacks: { onTimeUpdate: (time: number) => void; onEnded: () => void }) {
    this.onTimeUpdate = callbacks.onTimeUpdate;
    this.onEnded = callbacks.onEnded;

    this.audioEl = new Audio();
    this.audioEl.preload = 'metadata';
    this.audioEl.volume = this.volume;

    this.audioEl.addEventListener('timeupdate', () => {
      if (this.currentTrack?.audioUrl) {
        this.virtualTime = this.audioEl.currentTime;
        this.onTimeUpdate(this.virtualTime);
      }
    });

    this.audioEl.addEventListener('ended', () => {
      if (this.currentTrack?.audioUrl) {
        this.onEnded();
      }
    });
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = Math.min(1, Math.max(0, volume));
    this.muted = muted;
    this.audioEl.volume = muted ? 0 : this.volume;
  }

  load(track: Track, autoPlay: boolean): void {
    this.stopClock();
    this.currentTrack = track;
    this.virtualTime = 0;

    if (track.audioUrl) {
      if (this.audioEl.src !== track.audioUrl) {
        this.audioEl.src = track.audioUrl;
      }
      this.audioEl.currentTime = 0;
      this.audioEl.volume = this.muted ? 0 : this.volume;
      if (autoPlay) {
        this.play();
      } else {
        this.isPlayingState = false;
      }
    } else {
      this.audioEl.pause();
      this.audioEl.removeAttribute('src');
      this.audioEl.load();
      this.isPlayingState = false;
    }
  }

  play(): void {
    if (!this.currentTrack || !this.currentTrack.audioUrl) {
      this.isPlayingState = false;
      return;
    }
    this.isPlayingState = true;
    this.stopClock();
    void this.audioEl.play().catch(() => {
      // Autoplay restriction or missing file fallback: stay paused gracefully
    });
    this.startSmoothLocalTick();
  }

  pause(): void {
    this.isPlayingState = false;
    this.audioEl.pause();
    this.stopClock();
  }

  seek(seconds: number): void {
    if (!this.currentTrack) return;
    const clamped = Math.max(0, Math.min(seconds, this.currentTrack.duration || 0));
    this.virtualTime = clamped;
    if (this.currentTrack.audioUrl) {
      try {
        this.audioEl.currentTime = clamped;
      } catch {
        // ignore if metadata not yet loaded
      }
    }
    this.onTimeUpdate(clamped);
  }

  getCurrentTime(): number {
    if (this.currentTrack?.audioUrl) {
      return this.audioEl.currentTime || this.virtualTime;
    }
    return this.virtualTime;
  }

  releaseAudioSource(): void {
    this.pause();
    this.audioEl.removeAttribute('src');
    this.audioEl.load();
  }

  destroy(): void {
    this.releaseAudioSource();
    this.currentTrack = null;
  }

  private startSmoothLocalTick(): void {
    this.stopClock();
    let lastEmit = 0;
    const tick = (now: number) => {
      if (!this.isPlayingState || !this.currentTrack?.audioUrl) {
        this.rafClock = null;
        return;
      }
      if (now - lastEmit >= 50) {
        lastEmit = now;
        this.virtualTime = this.audioEl.currentTime;
        this.onTimeUpdate(this.virtualTime);
      }
      this.rafClock = window.requestAnimationFrame(tick);
    };
    this.rafClock = window.requestAnimationFrame(tick);
  }

  private stopClock(): void {
    if (this.rafClock !== null) {
      window.cancelAnimationFrame(this.rafClock);
      this.rafClock = null;
    }
  }
}
