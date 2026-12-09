import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  hue: number;
}

const PACK_VERTEX_SHADER = `#version 300 es
precision highp float;

in vec2 aUV;
in float aIsStrip;

uniform mat4 uMVP;
uniform float uRipProgress;
uniform float uRipDirection;
uniform vec2 uFingerOffset;
uniform float uStripFly;
uniform float uPouchDrop;
uniform vec2 uTilt;
uniform float uPress;
uniform float uTime;

out vec2 vUV;
out vec3 vNormal;
out vec3 vWorldPos;
out float vTorn;
out float vIsStrip;
out float vSeamEdge;

float safePow(float base, float expVal) {
  return pow(max(base, 1e-4), expVal);
}

float seamOffset(float u) {
  float wave = sin(u * 26.0) * 0.0020 + sin(u * 54.0 + 1.1) * 0.0011;
  return 0.115 + wave;
}

float puffDepth(float u, float v) {
  float uc = clamp(u, 0.001, 0.999);
  float edgeX = safePow(sin(3.1415926 * uc), 0.52);
  float topMask = smoothstep(0.08, 0.24, v);
  float botMask = smoothstep(0.96, 0.80, v);
  float crimpRipple = sin(v * 260.0) * 0.003 * (1.0 - topMask * botMask);
  return 0.105 * edgeX * topMask * botMask + crimpRipple;
}

mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0);
}

vec3 evalPos(vec2 uv, float isStrip, out float tornOut, out float seamEdgeOut) {
  const float W = 2.0;
  const float H = 2.667;
  float x = (uv.x - 0.5) * W;
  float y = (0.5 - uv.y) * H;
  float z = puffDepth(uv.x, uv.y);

  float s = uRipDirection > 0.0 ? uv.x : (1.0 - uv.x);
  float tearFront = uRipProgress * 1.12;
  float detached = max(0.0, tearFront - s);
  float torn = smoothstep(0.0, 0.18, detached);
  tornOut = torn;

  float seamV = seamOffset(uv.x);
  seamEdgeOut = smoothstep(0.009, 0.0, abs(uv.y - seamV)) * torn;

  vec3 pos = vec3(x, y, z);

  if (isStrip > 0.5) {
    float localH = max(0.0, seamV - uv.y) * H;
    float baseY = (0.5 - seamV) * H;
    float pitch = min(detached * 0.92, 0.72) + uStripFly * 0.55;
    float liftY = 0.055 * torn + 0.30 * detached * detached;
    float liftZ = 0.14 * sin(min(detached * 2.2, 1.5708)) + 0.04 * torn;
    float flutter = sin(detached * 8.0 - uTime * 3.5) * 0.010 * detached;

    pos.y = baseY + liftY + localH * cos(pitch);
    pos.z = z + liftZ + localH * sin(pitch) * 0.72 + flutter;
    pos.x += uRipDirection * (-0.07 * detached * detached) + clamp(uFingerOffset.x, -0.35, 0.35) * 0.14 * torn;
    pos.y += clamp(uFingerOffset.y, -0.30, 0.30) * 0.12 * torn;

    if (uStripFly > 0.0) {
      float fly = uStripFly * uStripFly * (3.0 - 2.0 * uStripFly);
      vec3 pivot = vec3(0.0, H * 0.44, 0.0);
      vec3 rel = pos - pivot;
      rel = rotZ(uRipDirection * fly * 0.24) * rel;
      pos = pivot + rel + vec3(uRipDirection * fly * 0.42, fly * 1.95, fly * 0.45);
    }
  } else {
    float nearSeam = 1.0 - smoothstep(seamV, seamV + 0.08, uv.y);
    pos.z += torn * nearSeam * 0.032;
    pos.y -= torn * nearSeam * 0.010;
    if (uPouchDrop > 0.0) {
      float drop = uPouchDrop * uPouchDrop;
      pos *= (1.0 - 0.08 * uPouchDrop);
      pos.y -= drop * 2.6;
      pos.z -= drop * 0.35;
    }
  }

  return pos;
}

vec3 safeNormalize(vec3 v, vec3 fallback) {
  float len = length(v);
  return len > 1e-5 ? v / len : fallback;
}

void main() {
  vUV = aUV;
  vIsStrip = aIsStrip;

  float torn = 0.0;
  float seamEdge = 0.0;
  vec3 pos = evalPos(aUV, aIsStrip, torn, seamEdge);

  // Sub-mesh-clamped finite-difference normals so boundary & seam vertices never sample across discontinuity
  float eps = 0.008;
  float seamHere = seamOffset(aUV.x);
  float minV = aIsStrip > 0.5 ? 0.0 : seamHere;
  float maxV = aIsStrip > 0.5 ? seamHere : 1.0;
  float tx1, sx1, tx2, sx2, ty1, sy1, ty2, sy2;
  vec2 uvX1 = vec2(clamp(aUV.x + eps, 0.0, 1.0), aUV.y);
  vec2 uvX0 = vec2(clamp(aUV.x - eps, 0.0, 1.0), aUV.y);
  uvX1.y = clamp(uvX1.y, aIsStrip > 0.5 ? 0.0 : seamOffset(uvX1.x), aIsStrip > 0.5 ? seamOffset(uvX1.x) : 1.0);
  uvX0.y = clamp(uvX0.y, aIsStrip > 0.5 ? 0.0 : seamOffset(uvX0.x), aIsStrip > 0.5 ? seamOffset(uvX0.x) : 1.0);
  vec2 uvY1 = vec2(aUV.x, clamp(aUV.y + eps, minV, maxV));
  vec2 uvY0 = vec2(aUV.x, clamp(aUV.y - eps, minV, maxV));
  vec3 px1 = evalPos(uvX1, aIsStrip, tx1, sx1);
  vec3 px0 = evalPos(uvX0, aIsStrip, tx2, sx2);
  vec3 py1 = evalPos(uvY1, aIsStrip, ty1, sy1);
  vec3 py0 = evalPos(uvY0, aIsStrip, ty2, sy2);

  vec3 dPdx = px1 - px0;
  vec3 dPdy = py0 - py1;
  vec3 norm = safeNormalize(cross(dPdx, dPdy), vec3(0.0, 0.0, 1.0));
  if (norm.z < 0.0 && torn < 0.05) {
    norm = -norm;
  }

  // Apply interactive touch tilt & press-in
  mat3 tiltMat = rotY(uTilt.x) * rotX(uTilt.y);
  pos = tiltMat * pos;
  pos.z -= uPress * 0.07;
  norm = safeNormalize(tiltMat * norm, vec3(0.0, 0.0, 1.0));

  vNormal = norm;
  vWorldPos = pos;
  vTorn = torn;
  vSeamEdge = seamEdge;

  gl_Position = uMVP * vec4(pos, 1.0);
}
`;

const PACK_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUV;
in vec3 vNormal;
in vec3 vWorldPos;
in float vTorn;
in float vIsStrip;
in float vSeamEdge;

uniform sampler2D uAlbedoTex;
uniform sampler2D uBumpTex;
uniform float uTime;
uniform float uRipProgress;
uniform float uStripFly;
uniform float uPouchDrop;
uniform vec2 uTilt;

out vec4 outColor;

float safePow(float base, float expVal) {
  return pow(max(base, 1e-4), expVal);
}

vec3 safeNormalize(vec3 v, vec3 fallback) {
  float len = length(v);
  return len > 1e-5 ? v / len : fallback;
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec3 holoSpectrum(float phase) {
  vec3 violet = vec3(0.694, 0.631, 1.000); // #B1A1FF
  vec3 lime   = vec3(0.769, 0.953, 0.235); // #C4F33C
  vec3 coral  = vec3(1.000, 0.431, 0.510); // #FF6E82
  float p = fract(phase);
  if (p < 0.333) {
    return mix(violet, lime, smoothstep(0.0, 0.333, p));
  } else if (p < 0.666) {
    return mix(lime, coral, smoothstep(0.333, 0.666, p));
  }
  return mix(coral, violet, smoothstep(0.666, 1.0, p));
}

void main() {
  // Smooth rounded pouch silhouette
  vec2 uvAspect = vec2((vUV.x - 0.5) * 0.75, vUV.y - 0.5);
  float cornerDist = sdRoundedBox(uvAspect, vec2(0.375, 0.5), 0.026);
  float shapeAlpha = 1.0 - smoothstep(-0.003, 0.003, cornerDist);
  if (shapeAlpha <= 0.005) {
    discard;
  }

  vec4 albedoSample = texture(uAlbedoTex, vUV);
  vec3 bumpSample = texture(uBumpTex, vUV).xyz * 2.0 - 1.0;

  vec3 N = safeNormalize(vNormal + vec3(bumpSample.xy * 0.34, 0.0), vec3(0.0, 0.0, 1.0));
  if (!gl_FrontFacing) {
    N = -N;
  }

  vec3 V = safeNormalize(vec3(0.0, 0.0, 4.35) - vWorldPos, vec3(0.0, 0.0, 1.0));
  vec3 L1 = safeNormalize(vec3(-0.65 + uTilt.x * 1.4, 0.85 - uTilt.y * 1.2, 1.25), vec3(0.0, 0.0, 1.0));
  vec3 L2 = safeNormalize(vec3(0.85, -0.55, 0.95), vec3(0.0, 0.0, 1.0));

  vec3 H1 = safeNormalize(L1 + V, V);
  vec3 H2 = safeNormalize(L2 + V, V);

  float NdotL1 = max(dot(N, L1), 0.0);
  float NdotL2 = max(dot(N, L2), 0.0);
  float spec1 = safePow(max(dot(N, H1), 0.0), 48.0);
  float spec2 = safePow(max(dot(N, H2), 0.0), 24.0);
  float fresnel = safePow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.8);

  // Moving diagonal specular sheen + thin-film holographic interference
  float sheenBand = exp(-pow((vUV.x * 0.85 + vUV.y * 0.35 - fract(uTime * 0.22) * 1.8 + 0.35) * 4.5, 2.0));
  float holoPhase = vUV.x * 0.55 + vUV.y * 0.35 + dot(N, V) * 0.85 + uTilt.x * 0.65 + uTime * 0.06;
  vec3 holo = holoSpectrum(holoPhase);

  vec3 baseColor;
  if (!gl_FrontFacing) {
    // Raw reflective metallic foil interior on the curling underside
    baseColor = vec3(0.76, 0.80, 0.88) * (0.56 + 0.40 * NdotL1) + holo * (0.14 + 0.24 * fresnel);
    baseColor += vec3(1.0) * spec1 * 0.65;
  } else {
    vec3 lit = albedoSample.rgb * (0.76 + 0.22 * NdotL1 + 0.08 * NdotL2);
    lit = mix(lit, lit * (0.86 + 0.32 * holo) + holo * 0.16, 0.26 + 0.42 * fresnel);
    lit += vec3(1.0, 0.98, 1.0) * (spec1 * 0.36 + spec2 * 0.12 + sheenBand * 0.22);
    baseColor = lit;
  }

  // Soft shoulder tone-mapping so bright foil blooms never clip to flat white
  float peak = max(max(baseColor.r, baseColor.g), baseColor.b);
  baseColor = baseColor / (1.0 + 0.18 * peak);

  // Crisp metallic glint along the newly torn foil edge
  baseColor += vec3(0.98, 0.99, 1.0) * vSeamEdge * 0.55;

  // Inner luminous violet/lime glow & subtle lip shadow on pouch body only
  if (vIsStrip < 0.5) {
    float lipShadow = smoothstep(0.16, 0.115, vUV.y) * vTorn * (1.0 - uStripFly);
    baseColor *= (1.0 - 0.14 * lipShadow);

    float openGlow = smoothstep(0.11, 0.145, vUV.y) * smoothstep(0.24, 0.12, vUV.y);
    baseColor += mix(vec3(0.694, 0.631, 1.0), vec3(0.769, 0.953, 0.235), 0.35) * (vTorn * openGlow * 0.34);
  }

  float alpha = shapeAlpha;
  if (vIsStrip > 0.5) {
    alpha *= (1.0 - smoothstep(0.35, 0.92, uStripFly));
  } else {
    alpha *= (1.0 - smoothstep(0.45, 1.0, uPouchDrop));
  }

  // Output premultiplied RGBA for clean Wayland/Vulkan compositing
  outColor = vec4(baseColor * alpha, alpha);
}
`;

const PARTICLE_VERTEX_SHADER = `#version 300 es
precision highp float;

in vec2 aQuad;
in vec4 aParticle; // x, y, size, alpha
in float aHue;

uniform mat4 uMVP;
out vec2 vLocal;
out float vAlpha;
out float vHue;

void main() {
  vLocal = aQuad;
  vAlpha = aParticle.w;
  vHue = aHue;
  vec3 worldPos = vec3(aParticle.xy + aQuad * aParticle.z, 0.22);
  gl_Position = uMVP * vec4(worldPos, 1.0);
}
`;

const PARTICLE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vLocal;
in float vAlpha;
in float vHue;

out vec4 outColor;

void main() {
  float d = length(vLocal);
  float star = smoothstep(1.0, 0.0, d);
  float core = smoothstep(0.45, 0.0, d);
  vec3 col = vHue < 0.33
    ? vec3(0.694, 0.631, 1.000)
    : (vHue < 0.66 ? vec3(0.769, 0.953, 0.235) : vec3(1.0, 0.98, 1.0));
  float a = (star * 0.7 + core * 0.6) * vAlpha;
  outColor = vec4(col * a, a);
}
`;

@Component({
  selector: 'app-booster-pack-webgl',
  standalone: true,
  template: `
    <div
      #stageEl
      role="button"
      tabindex="0"
      [attr.aria-label]="'Scorri sulla parte alta o tocca per scartare il pacchetto N.' + slotLabel()"
      (keydown.enter)="triggerRip()"
      (keydown.space)="onSpace($event)"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerCancel($event)"
      class="relative w-full flex items-center justify-center select-none touch-none focus:outline-none"
      [class.cursor-grab]="!opened()"
      [class.pointer-events-none]="fullyUncovered()"
    >
      <!-- Subtle drop shadow behind the floating pack -->
      <div
        class="pointer-events-none absolute w-[300px] h-[400px] rounded-2xl blur-2xl transition-opacity duration-300"
        [style.opacity]="fullyUncovered() ? 0 : 0.55"
        style="background: radial-gradient(ellipse at 50% 54%, rgba(0, 0, 0, 0.85) 0%, rgba(177, 161, 255, 0.16) 55%, transparent 80%);"
        aria-hidden="true"
      ></div>

      <!-- Glowing violet/lime light beam emitted from tear -->
      <div
        class="pointer-events-none absolute top-2 inset-x-6 h-28 rounded-full blur-2xl transition-all duration-300"
        [style.opacity]="glowOpacity()"
        style="background: radial-gradient(ellipse at 50% 35%, rgba(177, 161, 255, 0.85) 0%, rgba(196, 243, 60, 0.32) 48%, transparent 78%);"
        aria-hidden="true"
      ></div>

      @if (!useFallback()) {
        <canvas
          #glCanvas
          class="relative z-10 block w-[364px] h-[468px] max-w-full"
          aria-hidden="true"
        ></canvas>
      } @else {
        <!-- Interactive CSS Fallback when WebGL2 is unavailable or reduced-motion is preferred -->
        <div
          class="relative z-10 w-[312px] flex flex-col items-center transition-all duration-card-flip ease-card-flip"
          [style.transform]="fallbackPackTransform()"
          [class.opacity-0]="fullyUncovered()"
        >
          <div
            class="w-[312px] h-9 foil-surface foil-crimp-top rounded-t-lg transition-all duration-150"
            [style.transform]="fallbackStripTransform()"
            [style.opacity]="ripped() ? 0 : 1 - fallbackRipProgress() * 0.4"
          ></div>
          <div class="w-[312px] h-[380px] foil-surface rounded-b-lg relative overflow-hidden grid grid-cols-[1fr_52px] p-gutter-lg text-dark-inverse-on-surface">
            <div class="relative z-10 flex flex-col justify-between pr-gutter-sm">
              <p class="font-display text-display-lg-mobile text-dark-inverse-on-surface text-balance pt-gutter-sm">
                {{ headline() }}
              </p>
              <span class="font-headline text-label-sm tracking-wide text-dark-inverse-on-surface">
                PACCHETTO SEGRETO
              </span>
            </div>
            <div class="relative z-10 flex flex-col items-center justify-between py-gutter-xs">
              <div class="w-9 h-9 rounded-full bg-dark-inverse-on-surface text-dark-inverse-surface flex items-center justify-center">
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">redeem</span>
              </div>
              <span class="vertical-tab-text font-headline text-headline-md tracking-tight text-dark-inverse-on-surface">
                {{ editionLabel() }}
              </span>
              <span class="vertical-tab-text font-mono text-mono-md text-dark-inverse-on-surface tabular-nums">
                N.{{ slotLabel() }}
              </span>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class BoosterPackWebglComponent implements AfterViewInit, OnChanges, OnDestroy {
  private readonly ngZone = inject(NgZone);

  readonly slotNumber = input<number>(1);
  readonly editionLabel = input<string>('BABBO SEGRETO 2026');
  readonly headline = input<string>('Scopri chi hai pescato');

  readonly ripStart = output<void>();
  readonly uncovered = output<void>();

  @ViewChild('glCanvas') private canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('stageEl') private stageRef?: ElementRef<HTMLDivElement>;

  readonly useFallback = signal(false);
  readonly ripped = signal(false);
  readonly opened = signal(false);
  readonly fullyUncovered = signal(false);
  readonly glowOpacity = signal(0);
  readonly fallbackRipProgress = signal(0);
  readonly fallbackTilt = signal<{ x: number; y: number }>({ x: 0, y: 0 });

  private gl: WebGL2RenderingContext | null = null;
  private packProgram: WebGLProgram | null = null;
  private particleProgram: WebGLProgram | null = null;
  private packVao: WebGLVertexArrayObject | null = null;
  private particleVao: WebGLVertexArrayObject | null = null;
  private particleDynamicBuf: WebGLBuffer | null = null;
  private albedoTex: WebGLTexture | null = null;
  private bumpTex: WebGLTexture | null = null;
  private packIndexCount = 0;

  // Uniform locations
  private uMVP: WebGLUniformLocation | null = null;
  private uRipProgress: WebGLUniformLocation | null = null;
  private uRipDirection: WebGLUniformLocation | null = null;
  private uFingerOffset: WebGLUniformLocation | null = null;
  private uStripFly: WebGLUniformLocation | null = null;
  private uPouchDrop: WebGLUniformLocation | null = null;
  private uTilt: WebGLUniformLocation | null = null;
  private uPress: WebGLUniformLocation | null = null;
  private uTime: WebGLUniformLocation | null = null;
  private uAlbedoTex: WebGLUniformLocation | null = null;
  private uBumpTex: WebGLUniformLocation | null = null;
  private pMVP: WebGLUniformLocation | null = null;

  // Physics & interaction state
  private rafId: number | null = null;
  private destroyed = false;
  private startTime = 0;
  private lastFrameTime = 0;

  private ripProgress = 0;
  private ripDirection = 1;
  private stripFly = 0;
  private pouchDrop = 0;
  private completingRip = false;
  private ripStartEmitted = false;
  private uncoveredEmitted = false;

  private tiltX = 0;
  private tiltY = 0;
  private tiltTargetX = 0;
  private tiltTargetY = 0;
  private press = 0;
  private pressTarget = 0;
  private fingerOffsetX = 0;
  private fingerOffsetY = 0;
  private lastVibrateStep = 0;

  private activePointerId: number | null = null;
  private pointerMode: 'none' | 'tear' | 'tilt' = 'none';
  private pointerDownClientX = 0;
  private pointerDownClientY = 0;
  private tearStartNormX = 0;
  private pointerMovedDist = 0;

  private sparkles: Sparkle[] = [];

  private contextLostHandler = (e: Event) => {
    e.preventDefault();
    this.ngZone.run(() => {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.useFallback.set(true);
    });
  };

  slotLabel(): string {
    return String(this.slotNumber()).padStart(2, '0');
  }

  fallbackPackTransform(): string {
    if (this.fullyUncovered()) {
      return 'translateY(32px) scale(0.94)';
    }
    const t = this.fallbackTilt();
    return `perspective(900px) rotateY(${(t.x * 24).toFixed(1)}deg) rotateX(${(t.y * 20).toFixed(1)}deg)`;
  }

  fallbackStripTransform(): string {
    if (this.ripped()) {
      return 'translateY(-54px) translateX(-10px) rotate(-6deg)';
    }
    const p = this.fallbackRipProgress();
    if (p <= 0) return 'none';
    return `translateY(${(-p * 26).toFixed(1)}px) rotate(${(-p * 5).toFixed(1)}deg)`;
  }

  ngAfterViewInit(): void {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      this.useFallback.set(true);
      return;
    }

    if (!this.initWebGL()) {
      this.useFallback.set(true);
      return;
    }

    this.uploadFoilTextures();
    this.startLoop();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['slotNumber'] || changes['headline'] || changes['editionLabel']) && this.gl && this.albedoTex) {
      this.uploadFoilTextures();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    const canvas = this.canvasRef?.nativeElement;
    if (canvas) {
      canvas.removeEventListener('webglcontextlost', this.contextLostHandler);
    }
    const gl = this.gl;
    if (gl) {
      if (this.albedoTex) gl.deleteTexture(this.albedoTex);
      if (this.bumpTex) gl.deleteTexture(this.bumpTex);
      if (this.packVao) gl.deleteVertexArray(this.packVao);
      if (this.particleVao) gl.deleteVertexArray(this.particleVao);
      if (this.packProgram) gl.deleteProgram(this.packProgram);
      if (this.particleProgram) gl.deleteProgram(this.particleProgram);
    }
  }

  onSpace(event: Event): void {
    event.preventDefault();
    this.triggerRip();
  }

  triggerRip(): void {
    if (this.opened()) return;

    if (this.useFallback()) {
      this.emitRipStart();
      this.ripped.set(true);
      this.opened.set(true);
      this.glowOpacity.set(0.9);
      setTimeout(() => {
        if (!this.destroyed) {
          this.fullyUncovered.set(true);
          this.glowOpacity.set(0);
          this.emitUncovered();
        }
      }, 420);
      return;
    }

    this.ripDirection = 1;
    this.completingRip = true;
    this.emitRipStart();
    this.vibrate(14);
  }

  reset(): void {
    this.ripped.set(false);
    this.opened.set(false);
    this.fullyUncovered.set(false);
    this.glowOpacity.set(0);
    this.fallbackRipProgress.set(0);
    this.fallbackTilt.set({ x: 0, y: 0 });
    this.ripProgress = 0;
    this.ripDirection = 1;
    this.stripFly = 0;
    this.pouchDrop = 0;
    this.completingRip = false;
    this.ripStartEmitted = false;
    this.uncoveredEmitted = false;
    this.tiltX = 0;
    this.tiltY = 0;
    this.tiltTargetX = 0;
    this.tiltTargetY = 0;
    this.press = 0;
    this.pressTarget = 0;
    this.fingerOffsetX = 0;
    this.fingerOffsetY = 0;
    this.lastVibrateStep = 0;
    this.sparkles = [];
  }

  onPointerDown(event: PointerEvent): void {
    if (this.opened() || this.completingRip) return;

    const rect = this.packScreenRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    if (nx < -0.06 || nx > 1.06 || ny < -0.06 || ny > 1.06) return;

    this.activePointerId = event.pointerId;
    this.pointerDownClientX = event.clientX;
    this.pointerDownClientY = event.clientY;
    this.pointerMovedDist = 0;
    this.stageRef?.nativeElement.setPointerCapture?.(event.pointerId);

    if (ny <= 0.27) {
      this.pointerMode = 'tear';
      this.tearStartNormX = Math.max(0, Math.min(1, nx));
      if (this.ripProgress === 0) {
        this.ripDirection = this.tearStartNormX > 0.6 ? -1 : 1;
      }
      this.pressTarget = 0.35;
    } else {
      this.pointerMode = 'tilt';
      this.pressTarget = 1.0;
      this.updateTiltFromNorm(nx, ny);
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (this.opened()) return;

    const rect = this.packScreenRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;

    if (this.activePointerId === null) {
      if (event.pointerType === 'mouse' && nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        this.updateTiltFromNorm(nx, ny, 0.5);
      }
      return;
    }

    if (event.pointerId !== this.activePointerId) return;

    const dxPx = event.clientX - this.pointerDownClientX;
    const dyPx = event.clientY - this.pointerDownClientY;
    this.pointerMovedDist = Math.max(this.pointerMovedDist, Math.hypot(dxPx, dyPx));

    if (this.pointerMode === 'tilt') {
      this.updateTiltFromNorm(nx, ny, 1.0);
      return;
    }

    if (this.pointerMode === 'tear' && !this.completingRip) {
      const clampedNx = Math.max(0, Math.min(1, nx));
      const deltaX = clampedNx - this.tearStartNormX;
      if (Math.abs(deltaX) > 0.035 && this.ripProgress < 0.05) {
        this.ripDirection = deltaX >= 0 ? 1 : -1;
      }

      const progress = Math.min(1, Math.abs(deltaX) / 0.62);
      if (progress > this.ripProgress) {
        this.ripProgress = progress;
        this.fingerOffsetX = Math.max(-0.45, Math.min(0.45, deltaX * 0.6));
        this.fingerOffsetY = Math.max(-0.5, Math.min(0.35, (ny - 0.1) * 0.9));
        if (this.useFallback()) {
          this.fallbackRipProgress.set(progress);
        }
        this.emitRipStart();
        this.spawnTearSparkles(3);

        const vibStep = Math.floor(progress * 6);
        if (vibStep > this.lastVibrateStep) {
          this.lastVibrateStep = vibStep;
          this.vibrate(8);
        }

        if (this.ripProgress >= 0.72) {
          if (this.useFallback()) {
            this.triggerRip();
          } else {
            this.completingRip = true;
            this.vibrate(18);
            this.spawnTearSparkles(18);
          }
        }
      }
      this.updateTiltFromNorm(nx, ny, 0.55);
    }
  }

  onPointerUp(event: PointerEvent): void {
    if (this.activePointerId === event.pointerId) {
      this.stageRef?.nativeElement.releasePointerCapture?.(event.pointerId);
      const wasTap = this.pointerMovedDist < 14;
      const mode = this.pointerMode;
      this.activePointerId = null;
      this.pointerMode = 'none';
      this.pressTarget = 0;
      this.tiltTargetX = 0;
      this.tiltTargetY = 0;
      this.fingerOffsetX = 0;
      this.fingerOffsetY = 0;
      if (this.useFallback()) {
        this.fallbackTilt.set({ x: 0, y: 0 });
      }

      if (mode === 'tear' && wasTap && !this.completingRip && !this.opened()) {
        if (this.useFallback()) {
          this.triggerRip();
        } else {
          this.ripDirection = this.tearStartNormX > 0.65 ? -1 : 1;
          this.completingRip = true;
          this.emitRipStart();
          this.vibrate(16);
        }
      }
    }
  }

  onPointerCancel(event: PointerEvent): void {
    if (this.activePointerId === event.pointerId) {
      this.activePointerId = null;
      this.pointerMode = 'none';
      this.pressTarget = 0;
      this.tiltTargetX = 0;
      this.tiltTargetY = 0;
      this.fingerOffsetX = 0;
      this.fingerOffsetY = 0;
      if (this.useFallback()) {
        this.fallbackTilt.set({ x: 0, y: 0 });
      }
    }
  }

  private packScreenRect(): { left: number; top: number; width: number; height: number } {
    const canvas = this.canvasRef?.nativeElement;
    if (canvas) {
      const r = canvas.getBoundingClientRect();
      const packW = r.width * (312 / 364);
      const packH = r.height * (416 / 468);
      return {
        left: r.left + (r.width - packW) * 0.5,
        top: r.top + (r.height - packH) * 0.5,
        width: packW,
        height: packH,
      };
    }
    const stage = this.stageRef?.nativeElement;
    if (stage) {
      const r = stage.getBoundingClientRect();
      return {
        left: r.left + (r.width - 312) * 0.5,
        top: r.top + (r.height - 416) * 0.5,
        width: 312,
        height: 416,
      };
    }
    return { left: 0, top: 0, width: 312, height: 416 };
  }

  private updateTiltFromNorm(nx: number, ny: number, strength = 1): void {
    const cx = Math.max(-0.5, Math.min(0.5, nx - 0.5));
    const cy = Math.max(-0.5, Math.min(0.5, ny - 0.5));
    this.tiltTargetX = cx * 0.44 * strength;
    this.tiltTargetY = -cy * 0.36 * strength;
    if (this.useFallback()) {
      this.fallbackTilt.set({ x: this.tiltTargetX, y: this.tiltTargetY });
    }
  }

  private emitRipStart(): void {
    if (!this.ripStartEmitted) {
      this.ripStartEmitted = true;
      this.ripped.set(true);
      this.ngZone.run(() => this.ripStart.emit());
    }
  }

  private emitUncovered(): void {
    if (!this.uncoveredEmitted) {
      this.uncoveredEmitted = true;
      this.opened.set(true);
      this.fullyUncovered.set(true);
      this.ngZone.run(() => this.uncovered.emit());
    }
  }

  private vibrate(ms: number): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  }

  private initWebGL(): boolean {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return false;

    canvas.addEventListener('webglcontextlost', this.contextLostHandler);

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return false;
    this.gl = gl;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(364 * dpr);
    canvas.height = Math.round(468 * dpr);

    const packProg = this.createProgram(gl, PACK_VERTEX_SHADER, PACK_FRAGMENT_SHADER);
    const partProg = this.createProgram(gl, PARTICLE_VERTEX_SHADER, PARTICLE_FRAGMENT_SHADER);
    if (!packProg || !partProg) return false;

    this.packProgram = packProg;
    this.particleProgram = partProg;

    this.uMVP = gl.getUniformLocation(packProg, 'uMVP');
    this.uRipProgress = gl.getUniformLocation(packProg, 'uRipProgress');
    this.uRipDirection = gl.getUniformLocation(packProg, 'uRipDirection');
    this.uFingerOffset = gl.getUniformLocation(packProg, 'uFingerOffset');
    this.uStripFly = gl.getUniformLocation(packProg, 'uStripFly');
    this.uPouchDrop = gl.getUniformLocation(packProg, 'uPouchDrop');
    this.uTilt = gl.getUniformLocation(packProg, 'uTilt');
    this.uPress = gl.getUniformLocation(packProg, 'uPress');
    this.uTime = gl.getUniformLocation(packProg, 'uTime');
    this.uAlbedoTex = gl.getUniformLocation(packProg, 'uAlbedoTex');
    this.uBumpTex = gl.getUniformLocation(packProg, 'uBumpTex');

    this.pMVP = gl.getUniformLocation(partProg, 'uMVP');

    this.buildPackGeometry(gl, packProg);
    this.buildParticleGeometry(gl, partProg);

    this.albedoTex = gl.createTexture();
    this.bumpTex = gl.createTexture();
    this.uploadBumpTexture(gl);

    return true;
  }

  private createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('WebGL program link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('WebGL shader compile error:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private seamOffset(u: number): number {
    const wave = Math.sin(u * 26.0) * 0.0020 + Math.sin(u * 54.0 + 1.1) * 0.0011;
    return 0.115 + wave;
  }

  private buildPackGeometry(gl: WebGL2RenderingContext, prog: WebGLProgram): void {
    const cols = 64;
    const stripRows = 14;
    const bodyRows = 42;

    const verts: number[] = [];
    const indices: number[] = [];

    const addGrid = (
      rows: number,
      isStrip: number,
      vFn: (u: number, t: number) => number,
    ) => {
      const baseIndex = verts.length / 3;
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        for (let c = 0; c <= cols; c++) {
          const u = c / cols;
          const v = vFn(u, t);
          verts.push(u, v, isStrip);
        }
      }
      const stride = cols + 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i0 = baseIndex + r * stride + c;
          const i1 = i0 + 1;
          const i2 = i0 + stride;
          const i3 = i2 + 1;
          indices.push(i0, i2, i1, i1, i2, i3);
        }
      }
    };

    addGrid(bodyRows, 0.0, (u, t) => {
      const s = this.seamOffset(u);
      return s + t * (1.0 - s);
    });
    addGrid(stripRows, 1.0, (u, t) => {
      const s = this.seamOffset(u);
      return t * s;
    });

    this.packIndexCount = indices.length;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    const aUV = gl.getAttribLocation(prog, 'aUV');
    const aIsStrip = gl.getAttribLocation(prog, 'aIsStrip');
    gl.enableVertexAttribArray(aUV);
    gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(aIsStrip);
    gl.vertexAttribPointer(aIsStrip, 1, gl.FLOAT, false, 12, 8);

    gl.bindVertexArray(null);
    this.packVao = vao;
  }

  private buildParticleGeometry(gl: WebGL2RenderingContext, prog: WebGLProgram): void {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const quadData = new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
       1,  1,
    ]);
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.STATIC_DRAW);
    const aQuad = gl.getAttribLocation(prog, 'aQuad');
    gl.enableVertexAttribArray(aQuad);
    gl.vertexAttribPointer(aQuad, 2, gl.FLOAT, false, 0, 0);

    const dynBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, 64 * 20, gl.DYNAMIC_DRAW);
    this.particleDynamicBuf = dynBuf;

    const aParticle = gl.getAttribLocation(prog, 'aParticle');
    const aHue = gl.getAttribLocation(prog, 'aHue');
    gl.enableVertexAttribArray(aParticle);
    gl.vertexAttribPointer(aParticle, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribDivisor(aParticle, 1);

    gl.enableVertexAttribArray(aHue);
    gl.vertexAttribPointer(aHue, 1, gl.FLOAT, false, 20, 16);
    gl.vertexAttribDivisor(aHue, 1);

    gl.bindVertexArray(null);
    this.particleVao = vao;
  }

  private uploadFoilTextures(): void {
    const draw = () => {
      if (this.destroyed || !this.gl || !this.albedoTex) return;
      const canvas = this.renderFoilAlbedoCanvas();
      const pixels = canvas
        .getContext('2d', { willReadFrequently: true })!
        .getImageData(0, 0, canvas.width, canvas.height).data;
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.albedoTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        canvas.width,
        canvas.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };

    draw();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(draw);
    }
  }

  private renderFoilAlbedoCanvas(): HTMLCanvasElement {
    const TW = 512;
    const TH = 1024;
    const W = 624;
    const H = 832;

    const c = document.createElement('canvas');
    c.width = TW;
    c.height = TH;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.scale(TW / W, TH / H);

    // Metallic silver-pearl gradient with rich pastel iridescent blooms
    const baseGrad = ctx.createLinearGradient(0, 0, W * 0.9, H);
    baseGrad.addColorStop(0.0, '#D8DCE8');
    baseGrad.addColorStop(0.22, '#F4F4FB');
    baseGrad.addColorStop(0.44, '#BCC6E0');
    baseGrad.addColorStop(0.68, '#EDD9FC');
    baseGrad.addColorStop(0.86, '#C8D0E2');
    baseGrad.addColorStop(1.0, '#F5F6FC');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, W, H);

    const drawBloom = (cx: number, cy: number, r: number, color: string) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    };
    drawBloom(W * 0.16, H * 0.22, W * 0.65, 'rgba(196, 243, 60, 0.50)');
    drawBloom(W * 0.84, H * 0.36, W * 0.68, 'rgba(255, 110, 130, 0.50)');
    drawBloom(W * 0.34, H * 0.78, W * 0.72, 'rgba(177, 161, 255, 0.56)');

    // Top & bottom heat-sealed horizontal foil crimps
    const drawCrimp = (yStart: number, height: number) => {
      for (let y = yStart; y < yStart + height; y += 5) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
        ctx.fillRect(0, y, W, 2.5);
        ctx.fillStyle = 'rgba(110, 118, 148, 0.22)';
        ctx.fillRect(0, y + 2.5, W, 2.5);
      }
      const shimmer = ctx.createLinearGradient(0, yStart, W, yStart);
      shimmer.addColorStop(0.0, 'rgba(255, 255, 255, 0.16)');
      shimmer.addColorStop(0.35, 'rgba(255, 255, 255, 0.0)');
      shimmer.addColorStop(0.65, 'rgba(255, 255, 255, 0.22)');
      shimmer.addColorStop(1.0, 'rgba(255, 255, 255, 0.06)');
      ctx.fillStyle = shimmer;
      ctx.fillRect(0, yStart, W, height);
    };
    drawCrimp(0, 88);
    drawCrimp(H - 52, 52);

    // Tear perforation line + subtle left/right tear V-notches at seam (11.5%)
    const seamY = Math.round(H * 0.115);
    ctx.save();
    ctx.strokeStyle = 'rgba(27, 27, 32, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(16, seamY);
    ctx.lineTo(W - 16, seamY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(27, 27, 32, 0.42)';
    ctx.beginPath();
    ctx.moveTo(0, seamY - 6);
    ctx.lineTo(10, seamY);
    ctx.lineTo(0, seamY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, seamY - 6);
    ctx.lineTo(W - 10, seamY);
    ctx.lineTo(W, seamY + 6);
    ctx.closePath();
    ctx.fill();

    // Left hero headline
    ctx.fillStyle = '#1B1B20';
    ctx.font = '800 58px Unbounded, sans-serif';
    ctx.textBaseline = 'top';
    const words = this.headline().trim().split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const cand = current ? `${current} ${w}` : w;
      if (ctx.measureText(cand).width > 380 && current) {
        lines.push(current);
        current = w;
      } else {
        current = cand;
      }
    }
    if (current) lines.push(current);
    lines.forEach((line, i) => {
      ctx.fillText(line, 44, 146 + i * 68);
    });

    // Bottom left pack tag
    ctx.font = '700 22px Unbounded, sans-serif';
    ctx.fillStyle = '#1B1B20';
    ctx.fillText('PACCHETTO SEGRETO', 44, H - 104);

    // Right vertical printed band
    const bandCenterX = W - 70;
    ctx.fillStyle = '#1B1B20';
    ctx.beginPath();
    ctx.arc(bandCenterX, 160, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FBF8FF';
    ctx.lineWidth = 3;
    ctx.strokeRect(bandCenterX - 13, 155, 26, 19);
    ctx.strokeRect(bandCenterX - 15, 149, 30, 7);
    ctx.beginPath();
    ctx.moveTo(bandCenterX, 149);
    ctx.lineTo(bandCenterX, 174);
    ctx.stroke();

    ctx.save();
    ctx.translate(bandCenterX, 442);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#1B1B20';
    ctx.font = '700 30px Unbounded, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.editionLabel(), 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(bandCenterX, H - 104);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#1B1B20';
    ctx.font = '600 26px "Source Code Pro", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`N.${this.slotLabel()}`, 0, 0);
    ctx.restore();

    return c;
  }

  private uploadBumpTexture(gl: WebGL2RenderingContext): void {
    if (!this.bumpTex) return;
    const W = 256;
    const H = 512;
    const data = new Uint8Array(W * H * 4);

    const hash = (x: number, y: number) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };

    const smoothNoise = (x: number, y: number) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const a = hash(ix, iy);
      const b = hash(ix + 1, iy);
      const c = hash(ix, iy + 1);
      const d = hash(ix + 1, iy + 1);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };

    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const idx = (y * W + x) * 4;
        const n1 = smoothNoise(u * 10, v * 14);
        const n2 = smoothNoise(u * 24, v * 32) * 0.5;
        const n3 = smoothNoise((u + 0.02) * 10, v * 14);
        const n4 = smoothNoise(u * 10, (v + 0.02) * 14);

        const nx = (n1 - n3) * 1.4 + (n2 - 0.25) * 0.15;
        let ny = (n1 - n4) * 1.4;

        if (v < 0.11 || v > 0.93) {
          ny += Math.sin(v * 340.0) * 0.65;
        }

        data[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
        data[idx + 2] = 240;
        data[idx + 3] = 255;
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, this.bumpTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private spawnTearSparkles(count: number): void {
    const u = this.ripDirection > 0 ? this.ripProgress : 1 - this.ripProgress;
    const wx = (u - 0.5) * 2.0;
    const wy = (0.5 - 0.115) * 2.667;
    for (let i = 0; i < count; i++) {
      if (this.sparkles.length >= 64) break;
      this.sparkles.push({
        x: wx + (Math.random() - 0.5) * 0.18,
        y: wy + (Math.random() - 0.5) * 0.12,
        vx: (Math.random() - 0.5) * 1.1 + this.ripDirection * 0.25,
        vy: 0.4 + Math.random() * 1.3,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.45,
        size: 0.03 + Math.random() * 0.045,
        hue: Math.random(),
      });
    }
  }

  private startLoop(): void {
    this.startTime = performance.now();
    this.lastFrameTime = this.startTime;

    this.ngZone.runOutsideAngular(() => {
      const tick = (now: number) => {
        if (this.destroyed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
        this.lastFrameTime = now;
        this.stepPhysics(dt);
        this.renderFrame((now - this.startTime) / 1000);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    });
  }

  private stepPhysics(dt: number): void {
    const spring = 1 - Math.exp(-14 * dt);
    this.tiltX += (this.tiltTargetX - this.tiltX) * spring;
    this.tiltY += (this.tiltTargetY - this.tiltY) * spring;
    this.press += (this.pressTarget - this.press) * spring;

    if (this.completingRip) {
      if (this.ripProgress < 1) {
        this.ripProgress = Math.min(1, this.ripProgress + dt * 2.4);
        if (Math.random() < 0.7) {
          this.spawnTearSparkles(2);
        }
      } else {
        this.stripFly = Math.min(1, this.stripFly + dt * 2.2);
        if (this.stripFly > 0.25) {
          this.pouchDrop = Math.min(1, this.pouchDrop + dt * 1.85);
        }
        if (this.pouchDrop >= 0.96 && !this.uncoveredEmitted) {
          this.emitUncovered();
        }
      }
    }

    const desiredGlow =
      this.pouchDrop > 0.5
        ? Math.max(0, 1 - (this.pouchDrop - 0.5) * 2) * 0.85
        : Math.min(1, this.ripProgress * 1.25) * 0.9;
    if (Math.abs(desiredGlow - this.glowOpacity()) > 0.03) {
      this.ngZone.run(() => this.glowOpacity.set(desiredGlow));
    }

    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const sp = this.sparkles[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparkles.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy -= 1.6 * dt;
    }
  }

  private renderFrame(elapsed: number): void {
    const gl = this.gl;
    const canvas = this.canvasRef?.nativeElement;
    if (!gl || !canvas || !this.packProgram || !this.packVao) return;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (this.pouchDrop >= 1 && this.sparkles.length === 0) {
      return;
    }

    const aspect = canvas.width / canvas.height;
    const mvp = this.perspectiveMatrix((42 * Math.PI) / 180, aspect, 0.1, 20, -4.35);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.packProgram);
    gl.bindVertexArray(this.packVao);

    gl.uniformMatrix4fv(this.uMVP, false, mvp);
    gl.uniform1f(this.uRipProgress, this.ripProgress);
    gl.uniform1f(this.uRipDirection, this.ripDirection);
    gl.uniform2f(this.uFingerOffset, this.fingerOffsetX, this.fingerOffsetY);
    gl.uniform1f(this.uStripFly, this.stripFly);
    gl.uniform1f(this.uPouchDrop, this.pouchDrop);
    gl.uniform2f(this.uTilt, this.tiltX, this.tiltY);
    gl.uniform1f(this.uPress, this.press);
    gl.uniform1f(this.uTime, elapsed);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.albedoTex);
    gl.uniform1i(this.uAlbedoTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bumpTex);
    gl.uniform1i(this.uBumpTex, 1);

    gl.drawElements(gl.TRIANGLES, this.packIndexCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);

    if (this.sparkles.length > 0 && this.particleProgram && this.particleVao && this.particleDynamicBuf) {
      const count = this.sparkles.length;
      const buf = new Float32Array(count * 5);
      for (let i = 0; i < count; i++) {
        const sp = this.sparkles[i];
        const alpha = Math.sin((sp.life / sp.maxLife) * Math.PI);
        buf[i * 5 + 0] = sp.x;
        buf[i * 5 + 1] = sp.y;
        buf[i * 5 + 2] = sp.size;
        buf[i * 5 + 3] = alpha;
        buf[i * 5 + 4] = sp.hue;
      }

      gl.depthMask(false);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.particleProgram);
      gl.bindVertexArray(this.particleVao);
      gl.uniformMatrix4fv(this.pMVP, false, mvp);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleDynamicBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.bindVertexArray(null);
      gl.depthMask(true);
    }
  }

  private perspectiveMatrix(fovY: number, aspect: number, near: number, far: number, tz: number): Float32Array {
    const f = 1.0 / Math.tan(fovY / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf + tz * ((far + near) * nf), -tz,
    ]);
  }
}
