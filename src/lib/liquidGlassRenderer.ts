/**
 * Shared Offline Liquid Glass WebGL Renderer
 * ------------------------------------------
 * Maintains exactly ONE shared WebGL context for the entire application.
 * Samples the current album art texture (zero internet URLs, 100% offline),
 * renders smooth optical refraction + subtle chromatic edge dispersion + Fresnel sheen,
 * and paints cropped viewport regions into registered lightweight 2D glass canvases.
 *
 * Performance & safety guarantees:
 * - Stops the requestAnimationFrame loop immediately when paused, hidden,
 *   reduced-motion is preferred, or themeStyle !== 'liquid-glass'.
 * - Falls back gracefully to CSS `backdrop-filter: blur(...)` if WebGL fails.
 */

type Subscriber = () => HTMLCanvasElement | null;

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_time;
uniform float u_isDark;
uniform float u_hasTex;

vec3 fallbackGradient(vec2 uv, float t) {
  vec2 c1 = vec2(0.28 + 0.08 * sin(t * 0.35), 0.35 + 0.08 * cos(t * 0.28));
  vec2 c2 = vec2(0.74 + 0.09 * cos(t * 0.31), 0.65 + 0.07 * sin(t * 0.41));
  float d1 = smoothstep(0.95, 0.0, length(uv - c1));
  float d2 = smoothstep(0.95, 0.0, length(uv - c2));
  if (u_isDark > 0.5) {
    vec3 base = vec3(0.06, 0.08, 0.12);
    vec3 a = vec3(0.14, 0.36, 0.52);
    vec3 b = vec3(0.46, 0.18, 0.34);
    return base + a * d1 * 0.85 + b * d2 * 0.72;
  } else {
    vec3 base = vec3(0.92, 0.94, 0.98);
    vec3 a = vec3(0.68, 0.85, 0.96);
    vec3 b = vec3(0.95, 0.78, 0.86);
    return mix(base, a, d1 * 0.58) * 0.55 + mix(base, b, d2 * 0.52) * 0.45;
  }
}

vec3 sampleBlurred(vec2 uv, float radius) {
  vec3 col = vec3(0.0);
  float total = 0.0;
  for (int x = -2; x <= 2; x++) {
    for (int y = -2; y <= 2; y++) {
      vec2 offs = vec2(float(x), float(y)) * radius;
      float w = 1.0 / (1.0 + float(x * x + y * y) * 0.45);
      col += texture2D(u_tex, clamp(uv + offs, 0.002, 0.998)).rgb * w;
      total += w;
    }
  }
  return col / total;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 centered = uv - 0.5;

  // Liquid refraction wave + subtle lens barrel distortion
  float r = length(centered);
  float ripple = sin(uv.x * 5.2 + u_time * 0.55) * cos(uv.y * 4.4 - u_time * 0.42);
  vec2 refractOffs = centered * (0.045 * r * r) + vec2(ripple, -ripple * 0.65) * 0.012;

  vec3 col;
  if (u_hasTex > 0.5) {
    float disp = 0.007;
    float blurR = 0.022;
    float red = sampleBlurred(uv + refractOffs + centered * disp, blurR).r;
    float green = sampleBlurred(uv + refractOffs, blurR).g;
    float blue = sampleBlurred(uv + refractOffs - centered * disp, blurR).b;
    col = vec3(red, green, blue);
    // Boost vibrancy slightly for lush album refraction behind glass
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, 1.38);
  } else {
    col = fallbackGradient(uv + refractOffs, u_time);
  }

  // Soft specular Fresnel rim sheen
  float sheen = smoothstep(0.6, 0.0, abs(uv.x * 0.7 + uv.y * 0.45 - 0.52 - 0.09 * sin(u_time * 0.4)));
  if (u_isDark > 0.5) {
    col = col * 0.52 + vec3(0.05, 0.07, 0.10) + vec3(0.10, 0.13, 0.18) * sheen * 0.35;
  } else {
    col = mix(vec3(0.95, 0.96, 0.99), col, 0.42) + vec3(1.0) * sheen * 0.16;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

class SharedLiquidGlassRenderer {
  private glCanvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private uniforms: {
    res: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    isDark: WebGLUniformLocation | null;
    hasTex: WebGLUniformLocation | null;
  } | null = null;

  private supported = true;
  private enabled = false;
  private isPlaying = false;
  private isDark = true;
  private hasTexture = false;
  private currentImageSrc: string | null = null;
  private rafId: number | null = null;
  private startTime = 0;
  private lastDrawMs = 0;
  private subscribers = new Set<Subscriber>();
  private reducedMotion = false;
  private docHidden = false;
  private initialized = false;
  private onVisibilityChange: (() => void) | null = null;
  private onMotionChange: ((e: MediaQueryListEvent) => void) | null = null;
  private mql: MediaQueryList | null = null;

  private ensureInit(): boolean {
    if (this.initialized) return this.supported;
    this.initialized = true;
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      this.supported = false;
      return false;
    }

    this.docHidden = document.hidden;
    this.onVisibilityChange = () => {
      this.docHidden = document.hidden;
      this.syncLoop();
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    if (window.matchMedia) {
      this.mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.mql.matches;
      this.onMotionChange = (e: MediaQueryListEvent) => {
        this.reducedMotion = e.matches;
        this.syncLoop();
      };
      this.mql.addEventListener('change', this.onMotionChange);
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 270;
      const gl = canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      });
      if (!gl) {
        this.supported = false;
        return false;
      }

      const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) {
        this.supported = false;
        return false;
      }

      const prog = gl.createProgram();
      if (!prog) {
        this.supported = false;
        return false;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        this.supported = false;
        return false;
      }

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const posLoc = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([16, 20, 28, 255]),
      );

      this.glCanvas = canvas;
      this.gl = gl;
      this.program = prog;
      this.texture = tex;
      this.uniforms = {
        res: gl.getUniformLocation(prog, 'u_res'),
        time: gl.getUniformLocation(prog, 'u_time'),
        isDark: gl.getUniformLocation(prog, 'u_isDark'),
        hasTex: gl.getUniformLocation(prog, 'u_hasTex'),
      };
      this.startTime = performance.now();
      this.supported = true;
      return true;
    } catch {
      this.supported = false;
      return false;
    }
  }

  private compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  public isWebGLSupported(): boolean {
    return this.ensureInit();
  }

  public subscribe(getter: Subscriber): () => void {
    this.subscribers.add(getter);
    if (this.enabled && this.ensureInit()) {
      this.renderFrame(performance.now());
      this.syncLoop();
    }
    return () => {
      this.subscribers.delete(getter);
      if (this.subscribers.size === 0) {
        this.stopLoop();
      }
    };
  }

  public configure(params: {
    enabled: boolean;
    isPlaying: boolean;
    isDark: boolean;
    imageSrc: string | null;
  }): void {
    const prevEnabled = this.enabled;
    const prevDark = this.isDark;
    this.enabled = params.enabled;
    this.isPlaying = params.isPlaying;
    this.isDark = params.isDark;

    if (!this.enabled) {
      this.stopLoop();
      return;
    }

    if (!this.ensureInit()) return;

    if (params.imageSrc !== this.currentImageSrc) {
      this.loadAlbumTexture(params.imageSrc);
    }

    // Paint one crisp frame immediately on theme/enabled change even when paused
    if (!prevEnabled || prevDark !== this.isDark) {
      this.renderFrame(performance.now());
    }
    this.syncLoop();
  }

  private loadAlbumTexture(src: string | null): void {
    this.currentImageSrc = src;
    if (!src) {
      this.hasTexture = false;
      if (this.enabled) this.renderFrame(performance.now());
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      // Ignore stale loads if user skipped tracks quickly
      if (src !== this.currentImageSrc || !this.gl || !this.texture) return;
      try {
        this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
        this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, img);
        this.hasTexture = true;
        if (this.enabled) this.renderFrame(performance.now());
      } catch {
        this.hasTexture = false;
      }
    };
    img.onerror = () => {
      if (src === this.currentImageSrc) {
        this.hasTexture = false;
        if (this.enabled) this.renderFrame(performance.now());
      }
    };
    img.src = src;
  }

  private shouldAnimate(): boolean {
    return (
      this.supported &&
      this.enabled &&
      this.isPlaying &&
      !this.docHidden &&
      !this.reducedMotion &&
      this.subscribers.size > 0
    );
  }

  private syncLoop(): void {
    if (this.shouldAnimate()) {
      if (this.rafId === null) {
        const tick = (now: number) => {
          if (!this.shouldAnimate()) {
            this.rafId = null;
            return;
          }
          // Cap at ~24fps so GPU/CPU stay ultra lean and battery-friendly
          if (now - this.lastDrawMs >= 42) {
            this.lastDrawMs = now;
            this.renderFrame(now);
          }
          this.rafId = window.requestAnimationFrame(tick);
        };
        this.rafId = window.requestAnimationFrame(tick);
      }
    } else {
      this.stopLoop();
    }
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private renderFrame(now: number): void {
    const gl = this.gl;
    const glCanvas = this.glCanvas;
    const prog = this.program;
    const u = this.uniforms;
    if (!gl || !glCanvas || !prog || !u) return;

    const t = this.reducedMotion ? 0 : (now - this.startTime) * 0.001;
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.useProgram(prog);
    gl.uniform2f(u.res, glCanvas.width, glCanvas.height);
    gl.uniform1f(u.time, t);
    gl.uniform1f(u.isDark, this.isDark ? 1.0 : 0.0);
    gl.uniform1f(u.hasTex, this.hasTexture ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Paint cropped viewport slices into every mounted glass canvas
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);

    for (const getCanvas of this.subscribers) {
      const target = getCanvas();
      if (!target) continue;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const dw = Math.max(1, Math.min(480, Math.round(rect.width * 0.5)));
      const dh = Math.max(1, Math.min(270, Math.round(rect.height * 0.5)));
      if (target.width !== dw || target.height !== dh) {
        target.width = dw;
        target.height = dh;
      }

      const ctx = target.getContext('2d');
      if (!ctx) continue;

      const sx = Math.max(0, Math.min(glCanvas.width - 1, (rect.left / vw) * glCanvas.width));
      const sy = Math.max(0, Math.min(glCanvas.height - 1, (rect.top / vh) * glCanvas.height));
      const sw = Math.max(1, Math.min(glCanvas.width - sx, (rect.width / vw) * glCanvas.width));
      const sh = Math.max(1, Math.min(glCanvas.height - sy, (rect.height / vh) * glCanvas.height));

      ctx.clearRect(0, 0, dw, dh);
      ctx.drawImage(glCanvas, sx, sy, sw, sh, 0, 0, dw, dh);
    }
  }
}

export const liquidGlassRenderer = new SharedLiquidGlassRenderer();
