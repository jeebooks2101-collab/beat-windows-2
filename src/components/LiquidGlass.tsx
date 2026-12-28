import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

interface LiquidGlassSurfaceProps {
  active: boolean;
  className?: string;
  radiusClassName?: string;
  intensity?: 'subtle' | 'panel' | 'button';
  children: React.ReactNode;
}

/**
 * Renders an optical Liquid Glass layer powered by the single shared WebGL renderer
 * (refracting the current album art) when `active` is true.
 * Lazy-loads the WebGL renderer only when Liquid Glass is enabled.
 * Falls back smoothly to CSS `backdrop-filter: blur(...)` if WebGL is unavailable.
 * When `active` is false (Current theme), renders children directly with zero overhead.
 */
export const LiquidGlassLayer: React.FC<{
  active: boolean;
  radiusClassName?: string;
  intensity?: 'subtle' | 'panel' | 'button';
}> = ({ active, radiusClassName = 'rounded-[inherit]', intensity = 'panel' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglOk, setWebglOk] = useState(true);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    void import('../lib/liquidGlassRenderer').then(({ liquidGlassRenderer }) => {
      if (cancelled) return;
      const supported = liquidGlassRenderer.isWebGLSupported();
      setWebglOk(supported);
      if (!supported) return;
      unsubscribe = liquidGlassRenderer.subscribe(() => canvasRef.current);
    });

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [active]);

  if (!active) return null;

  const opacityClass =
    intensity === 'button' ? 'opacity-85' : intensity === 'subtle' ? 'opacity-65' : 'opacity-80';

  return (
    <>
      {webglOk && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full ${opacityClass} ${radiusClassName}`}
        />
      )}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${radiusClassName}`}
        style={{
          backdropFilter: webglOk ? 'blur(8px) saturate(135%)' : 'blur(20px) saturate(145%)',
          WebkitBackdropFilter: webglOk ? 'blur(8px) saturate(135%)' : 'blur(20px) saturate(145%)',
          background:
            intensity === 'button'
              ? 'linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.06))'
              : 'linear-gradient(155deg, rgba(255,255,255,0.14), rgba(255,255,255,0.02))',
          boxShadow:
            intensity === 'button'
              ? 'inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -1px 0 rgba(255,255,255,0.14)'
              : 'inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -1px 0 rgba(255,255,255,0.08)',
        }}
      />
    </>
  );
};

/**
 * Interactive Liquid Glass wrapper with subtle `motion` spring press feedback.
 * Safe for play/previous/next transport controls in both light and dark modes.
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = ({
  active,
  className = '',
  radiusClassName = 'rounded-2xl',
  intensity = 'panel',
  children,
}) => {
  if (!active) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      layout={false}
      className={`relative overflow-hidden ${radiusClassName} liquid-glass-edge ${className}`}
    >
      <LiquidGlassLayer active={active} radiusClassName={radiusClassName} intensity={intensity} />
      <div className="relative z-10 h-full w-full">{children}</div>
    </motion.div>
  );
};
