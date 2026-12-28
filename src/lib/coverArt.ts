export interface CoverPalette {
  name: string;
  bg1: string;
  bg2: string;
  bg3: string;
  orb1: string;
  orb2: string;
  accent: string;
  text: string;
}

export const COVER_PALETTES: CoverPalette[] = [
  {
    name: 'golden-meadow',
    bg1: '#183b44',
    bg2: '#5f4620',
    bg3: '#212f29',
    orb1: '#d9a426',
    orb2: '#3f838e',
    accent: '#e8a838',
    text: '#fefce8',
  },
  {
    name: 'ember-dusk',
    bg1: '#231317',
    bg2: '#5b221a',
    bg3: '#140f17',
    orb1: '#ef5a44',
    orb2: '#c97b3e',
    accent: '#ef5a44',
    text: '#fff5f2',
  },
  {
    name: 'midnight-indigo',
    bg1: '#0e152b',
    bg2: '#2c255e',
    bg3: '#11263c',
    orb1: '#5d6bff',
    orb2: '#39a7d6',
    accent: '#7184ff',
    text: '#eef2ff',
  },
  {
    name: 'sage-coast',
    bg1: '#0d2622',
    bg2: '#1d4f49',
    bg3: '#12222c',
    orb1: '#34d399',
    orb2: '#60a5fa',
    accent: '#2dd4bf',
    text: '#ecfdf5',
  },
  {
    name: 'velvet-plum',
    bg1: '#221024',
    bg2: '#551e49',
    bg3: '#151226',
    orb1: '#ec4899',
    orb2: '#a855f7',
    accent: '#f472b6',
    text: '#fdf2f8',
  },
  {
    name: 'nordic-slate',
    bg1: '#111827',
    bg2: '#334155',
    bg3: '#0f2936',
    orb1: '#38bdf8',
    orb2: '#94a3b8',
    accent: '#38bdf8',
    text: '#f0f9ff',
  },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function pickPaletteForSeed(seed: string): CoverPalette {
  const idx = hashSeed(seed) % COVER_PALETTES.length;
  return COVER_PALETTES[idx];
}

const coverCache = new Map<string, string>();

/**
 * Generates a rich, painterly, 100% offline SVG album cover cached by key
 * so RAM usage stays minimal and blurred backgrounds look cinematic.
 */
export function createGeneratedCoverArt(params: {
  seed: string;
  title: string;
  subtitle: string;
  palette?: CoverPalette;
  variant?: 'horizon' | 'vinyl' | 'prism' | 'dunes' | 'aurora' | 'portrait';
  hideText?: boolean;
}): string {
  const palette = params.palette ?? pickPaletteForSeed(params.seed);
  const variant =
    params.variant ??
    (['horizon', 'aurora', 'prism', 'dunes', 'vinyl'] as const)[hashSeed(params.seed) % 5];

  const cacheKey = `${params.seed}|${variant}|${palette.name}|${params.title}|${params.hideText ? 'notext' : 'text'}`;
  const cached = coverCache.get(cacheKey);
  if (cached) return cached;

  const h = hashSeed(params.seed);
  const cx1 = 160 + (h % 200);
  const cy1 = 120 + ((h >> 4) % 160);
  const cx2 = 340 + ((h >> 8) % 160);
  const cy2 = 300 + ((h >> 12) % 140);

  const safeTitle = escapeXml(params.title.slice(0, 22));
  const safeSub = escapeXml(params.subtitle.slice(0, 26));

  let artLayer = '';
  if (variant === 'horizon') {
    artLayer = `
      <circle cx="${cx1}" cy="${cy1 + 30}" r="145" fill="${palette.orb1}" opacity="0.65" filter="url(#blur40)" />
      <circle cx="${cx2}" cy="${cy2 - 40}" r="165" fill="${palette.orb2}" opacity="0.52" filter="url(#blur40)" />
      <path d="M0 365 Q150 265 300 330 T600 290 L600 600 L0 600 Z" fill="${palette.bg1}" opacity="0.88" />
      <path d="M0 430 Q180 350 340 410 T600 375 L600 600 L0 600 Z" fill="${palette.orb1}" opacity="0.28" />
      <path d="M0 475 Q220 420 420 465 T600 440 L600 600 L0 600 Z" fill="#090a0d" opacity="0.48" />
    `;
  } else if (variant === 'aurora') {
    artLayer = `
      <ellipse cx="180" cy="210" rx="230" ry="120" transform="rotate(-24 180 210)" fill="${palette.orb2}" opacity="0.58" filter="url(#blur40)" />
      <ellipse cx="420" cy="280" rx="240" ry="130" transform="rotate(18 420 280)" fill="${palette.orb1}" opacity="0.62" filter="url(#blur40)" />
      <ellipse cx="290" cy="430" rx="260" ry="95" transform="rotate(-8 290 430)" fill="${palette.bg2}" opacity="0.55" filter="url(#blur30)" />
      <circle cx="300" cy="270" r="118" fill="none" stroke="${palette.text}" stroke-opacity="0.18" stroke-width="1.5" />
      <circle cx="300" cy="270" r="162" fill="none" stroke="${palette.text}" stroke-opacity="0.09" stroke-width="1" />
    `;
  } else if (variant === 'prism') {
    artLayer = `
      <circle cx="200" cy="180" r="185" fill="${palette.orb1}" opacity="0.55" filter="url(#blur40)" />
      <circle cx="430" cy="400" r="190" fill="${palette.orb2}" opacity="0.58" filter="url(#blur40)" />
      <polygon points="300,108 468,408 132,408" fill="url(#prismGrad)" stroke="${palette.text}" stroke-opacity="0.26" stroke-width="2" />
      <polygon points="300,168 416,374 184,374" fill="none" stroke="${palette.text}" stroke-opacity="0.18" stroke-width="1.5" />
      <line x1="0" y1="300" x2="215" y2="265" stroke="${palette.text}" stroke-opacity="0.32" stroke-width="2" />
      <line x1="385" y1="265" x2="600" y2="200" stroke="${palette.orb1}" stroke-opacity="0.65" stroke-width="3" />
      <line x1="395" y1="285" x2="600" y2="275" stroke="${palette.orb2}" stroke-opacity="0.65" stroke-width="3" />
      <line x1="405" y1="305" x2="600" y2="350" stroke="${palette.text}" stroke-opacity="0.35" stroke-width="2" />
    `;
  } else if (variant === 'dunes') {
    artLayer = `
      <circle cx="420" cy="155" r="88" fill="${palette.orb1}" opacity="0.88" />
      <circle cx="420" cy="155" r="140" fill="${palette.orb1}" opacity="0.26" filter="url(#blur30)" />
      <circle cx="150" cy="180" r="160" fill="${palette.orb2}" opacity="0.4" filter="url(#blur40)" />
      <path d="M0 320 C160 250 310 385 600 305 L600 600 L0 600 Z" fill="${palette.bg2}" opacity="0.85" />
      <path d="M0 395 C190 340 360 465 600 380 L600 600 L0 600 Z" fill="${palette.bg1}" opacity="0.92" />
      <path d="M0 470 C220 420 410 510 600 455 L600 600 L0 600 Z" fill="#0b0c10" opacity="0.56" />
    `;
  } else if (variant === 'portrait') {
    artLayer = `
      <circle cx="180" cy="160" r="190" fill="${palette.orb2}" opacity="0.58" filter="url(#blur40)" />
      <circle cx="420" cy="420" r="200" fill="${palette.orb1}" opacity="0.65" filter="url(#blur40)" />
      <circle cx="300" cy="245" r="96" fill="${palette.text}" fill-opacity="0.16" stroke="${palette.text}" stroke-opacity="0.26" stroke-width="2" />
      <path d="M138 548 C154 388 214 348 300 348 C386 348 446 388 462 548 Z" fill="${palette.text}" fill-opacity="0.14" stroke="${palette.text}" stroke-opacity="0.20" stroke-width="2" />
    `;
  } else {
    artLayer = `
      <circle cx="150" cy="160" r="180" fill="${palette.orb1}" opacity="0.52" filter="url(#blur40)" />
      <circle cx="450" cy="440" r="195" fill="${palette.orb2}" opacity="0.48" filter="url(#blur40)" />
      <circle cx="300" cy="285" r="175" fill="#101217" fill-opacity="0.78" stroke="${palette.text}" stroke-opacity="0.12" stroke-width="2" />
      <circle cx="300" cy="285" r="142" fill="none" stroke="${palette.text}" stroke-opacity="0.08" stroke-width="1" />
      <circle cx="300" cy="285" r="112" fill="none" stroke="${palette.text}" stroke-opacity="0.08" stroke-width="1" />
      <circle cx="300" cy="285" r="68" fill="${palette.orb1}" opacity="0.88" />
      <circle cx="300" cy="285" r="18" fill="${palette.bg1}" />
    `;
  }

  const textLayer = params.hideText
    ? ''
    : `
    <rect width="600" height="600" fill="url(#scrim)" />
    <text x="40" y="518" font-family="Segoe UI, system-ui, sans-serif" font-size="34" font-weight="700" fill="${palette.text}" letter-spacing="-0.8">${safeTitle}</text>
    <text x="40" y="552" font-family="Segoe UI, system-ui, sans-serif" font-size="20" font-weight="500" fill="${palette.text}" fill-opacity="0.72">${safeSub}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
    <defs>
      <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${palette.bg1}" />
        <stop offset="55%" stop-color="${palette.bg2}" />
        <stop offset="100%" stop-color="${palette.bg3}" />
      </linearGradient>
      <linearGradient id="prismGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${palette.text}" stop-opacity="0.24" />
        <stop offset="100%" stop-color="${palette.bg1}" stop-opacity="0.10" />
      </linearGradient>
      <linearGradient id="scrim" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="55%" stop-color="#000000" stop-opacity="0" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.48" />
      </linearGradient>
      <filter id="blur40" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="42" /></filter>
      <filter id="blur30" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="28" /></filter>
    </defs>
    <rect width="600" height="600" fill="url(#bgGrad)" />
    ${artLayer}
    ${textLayer}
  </svg>`;

  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  // Keep cache bounded
  if (coverCache.size > 120) {
    const firstKey = coverCache.keys().next().value;
    if (firstKey) coverCache.delete(firstKey);
  }
  coverCache.set(cacheKey, uri);
  return uri;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
