import React from 'react';
import type { ThemeMode } from '../types/music';

interface BeatsLogoProps {
  theme: ThemeMode;
  size?: number;
  animated?: boolean;
  showWordmark?: boolean;
  className?: string;
}

/**
 * Animated Beats logo built directly from the user-provided SVG/CSS icon design.
 * Automatically adapts between Light Mode and Dark Mode.
 * Supports compact icon-only rendering (sidebar) and full wordmark rendering (welcome screen & About modal).
 */
export const BeatsLogo: React.FC<BeatsLogoProps> = ({
  theme,
  size = 34,
  animated = false,
  showWordmark,
  className = '',
}) => {
  const isCompact = size < 56;
  const displayWordmark = showWordmark ?? !isCompact;
  const wordmarkSize = Math.max(10, Math.round(size * 0.21));

  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 select-none ${animated ? 'beats-logo-arrive' : ''} ${className}`}
      role="img"
      aria-label="Beats"
    >
      <div
        className={`beats-logo ${theme === 'dark' ? 'beats-logo--dark' : 'beats-logo--light'} ${
          animated ? 'beats-logo--animated' : ''
        } ${isCompact ? 'beats-logo--compact' : ''}`}
      >
        <div className="beats-logo__sheen" aria-hidden="true" />
        <svg
          className="beats-logo__headphones"
          viewBox="0 0 160 144"
          aria-hidden="true"
        >
          {/* Main headband arch */}
          <path
            className="headband"
            d="M28 84 V71 C28 38 51 14 80 14 C109 14 132 38 132 71 V84"
          />
          {/* Subtle inner glossy rim on headband */}
          <path
            className="inner"
            d="M35 80 V71 C35 43 55 21 80 21 C105 21 125 43 125 71 V80"
          />
          {/* Left outer hinge cup */}
          <path
            className="earcup-side"
            d="M27 77 C21 77 17 82 17 89 V108 C17 115 22 120 29 120 H33 V77 Z"
          />
          {/* Right outer hinge cup */}
          <path
            className="earcup-side"
            d="M133 77 C139 77 143 82 143 89 V108 C143 115 138 120 131 120 H127 V77 Z"
          />
          {/* Left angled solid glowing earcup cushion */}
          <rect
            className="earcup"
            x="37"
            y="74"
            width="24"
            height="56"
            rx="12"
            transform="rotate(-14 49 102)"
          />
          {/* Right angled solid glowing earcup cushion */}
          <rect
            className="earcup"
            x="99"
            y="74"
            width="24"
            height="56"
            rx="12"
            transform="rotate(14 111 102)"
          />
        </svg>
        {displayWordmark && (
          <span
            className="beats-logo__wordmark"
            style={{ fontSize: wordmarkSize }}
            aria-hidden="true"
          >
            Beats
          </span>
        )}
        <div className="beats-logo__arc" aria-hidden="true" />
      </div>
    </div>
  );
};
