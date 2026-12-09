import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  QueryList,
  ViewChild,
  ViewChildren,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Subscription } from 'rxjs';

export interface DeckCardSpec {
  id: string;
  bgClass: string;
  baseX: number;
  baseY: number;
  baseRot: number;
  baseScale: number;
  opacity: number;
}

interface BackCardState {
  x: number;
  y: number;
  r: number;
}

const DEFAULT_CARDS: readonly DeckCardSpec[] = [
  {
    id: 'default-1',
    bgClass: 'bg-dark-secondary-container',
    baseX: 5,
    baseY: 6,
    baseRot: 0.4,
    baseScale: 0.992,
    opacity: 0.92,
  },
  {
    id: 'default-2',
    bgClass: 'bg-dark-amber-container',
    baseX: 10,
    baseY: 12,
    baseRot: -0.5,
    baseScale: 0.982,
    opacity: 0.84,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rubberBand(d: number, range = 180): number {
  return d / (1 + Math.abs(d) / range);
}

/**
 * Wraps a primary borderless collectible card and a dynamic stack of fanned
 * back cards in a spring-physics draggable deck with 3D tilt, lagged
 * back-card parallax, and a moving specular sheen.
 */
@Component({
  selector: 'app-interactive-card-deck',
  standalone: true,
  template: `
    <div
      class="relative w-full transition-[padding] duration-300 ease-out"
      [class.z-40]="dragging()"
      [style.paddingBottom.px]="padBottomPx()"
      [style.paddingRight.px]="padRightPx()"
    >
      <div
        #deckRoot
        class="relative w-full select-none touch-none"
        [class.cursor-grab]="active() && !dragging()"
        [class.cursor-grabbing]="active() && dragging()"
        style="perspective: 1100px;"
        (pointerdown)="onPointerDown($event)"
        (pointermove)="onPointerMove($event)"
        (pointerup)="onPointerUp($event)"
        (pointercancel)="onPointerUp($event)"
        (pointerleave)="onPointerLeave($event)"
      >
        @for (card of resolvedCards(); track card.id; let i = $index) {
          <div
            #backCardEl
            class="pointer-events-none absolute inset-0 will-change-transform"
            [style.zIndex]="20 - i"
            [style.opacity]="card.opacity"
            aria-hidden="true"
          >
            <div
              [class]="
                'w-full h-full rounded-xl ' +
                card.bgClass +
                (animateNewCards() ? ' animate-deck-card-in' : '')
              "
            ></div>
          </div>
        }

        <!-- Front collectible card wrapper -->
        <div
          #frontCard
          class="relative z-30 w-full rounded-xl overflow-hidden will-change-transform"
          style="transform-style: preserve-3d;"
        >
          <ng-content />

          <!-- Subtle specular holographic sheen -->
          <div
            #sheenLayer
            class="absolute inset-0 rounded-xl pointer-events-none opacity-0"
            style="mix-blend-mode: screen;"
            aria-hidden="true"
          ></div>
        </div>
      </div>
    </div>
  `,
})
export class InteractiveCardDeckComponent implements AfterViewInit, OnDestroy {
  readonly active = input<boolean>(false);
  readonly cards = input<readonly DeckCardSpec[] | null>(null);
  readonly animateNewCards = input<boolean>(false);

  @ViewChild('deckRoot', { static: true }) private deckRootRef!: ElementRef<HTMLDivElement>;
  @ViewChild('frontCard', { static: true }) private frontCardRef!: ElementRef<HTMLDivElement>;
  @ViewChild('sheenLayer', { static: true }) private sheenLayerRef!: ElementRef<HTMLDivElement>;
  @ViewChildren('backCardEl') private backCardRefs?: QueryList<ElementRef<HTMLDivElement>>;

  private readonly ngZone = inject(NgZone);
  readonly dragging = signal(false);

  readonly resolvedCards = computed<readonly DeckCardSpec[]>(() => {
    const custom = this.cards();
    return custom !== null ? custom : DEFAULT_CARDS;
  });

  readonly padRightPx = computed(() => {
    const cards = this.resolvedCards();
    if (cards.length === 0) return 0;
    return Math.ceil(Math.max(0, ...cards.map((c) => c.baseX)));
  });

  readonly padBottomPx = computed(() => {
    const cards = this.resolvedCards();
    if (cards.length === 0) return 0;
    return Math.ceil(Math.max(0, ...cards.map((c) => c.baseY)));
  });

  private rafId: number | null = null;
  private lastTickMs = 0;
  private backChangesSub: Subscription | null = null;

  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private prevPointerX = 0;
  private prevPointerY = 0;
  private prevPointerMs = 0;
  private instVx = 0;
  private instVy = 0;

  // Front card current & target physics state
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private rotX = 0;
  private rotY = 0;
  private rotZ = 0;
  private vRotX = 0;
  private vRotY = 0;
  private vRotZ = 0;
  private scale = 1;
  private vScale = 0;

  private targetX = 0;
  private targetY = 0;
  private targetRotX = 0;
  private targetRotY = 0;
  private targetRotZ = 0;
  private targetScale = 1;

  // Dynamic back cards lagged transforms (for staggered parallax fan-out)
  private backStates: BackCardState[] = [];

  // Specular sheen highlight state
  private sheenX = 50;
  private sheenY = 30;
  private sheenOpacity = 0;
  private targetSheenX = 50;
  private targetSheenY = 30;
  private targetSheenOpacity = 0;

  private isHovering = false;

  private readonly prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  constructor() {
    effect(() => {
      const cards = this.resolvedCards();
      this.syncBackStates(cards.length);
      queueMicrotask(() => this.applyDom());
    });

    effect(() => {
      if (!this.active()) {
        this.reset();
      }
    });
  }

  ngAfterViewInit(): void {
    this.backChangesSub =
      this.backCardRefs?.changes.subscribe(() => {
        this.syncBackStates(this.resolvedCards().length);
        this.applyDom();
      }) ?? null;

    this.syncBackStates(this.resolvedCards().length);
    this.applyDom();
  }

  ngOnDestroy(): void {
    this.stopLoop();
    this.backChangesSub?.unsubscribe();
    this.backChangesSub = null;
  }

  /** Gives the front card a light spring settle impulse when a new card is dealt beneath it. */
  bump(): void {
    if (this.prefersReducedMotion || this.dragging()) {
      return;
    }
    this.vy -= 120;
    this.vScale += 0.36;
    this.startLoop();
  }

  /** Immediately resets card transforms, velocities, and glossy highlight. */
  reset(): void {
    this.activePointerId = null;
    this.dragging.set(false);
    this.isHovering = false;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.rotX = 0;
    this.rotY = 0;
    this.rotZ = 0;
    this.vRotX = 0;
    this.vRotY = 0;
    this.vRotZ = 0;
    this.scale = 1;
    this.vScale = 0;
    this.targetX = 0;
    this.targetY = 0;
    this.targetRotX = 0;
    this.targetRotY = 0;
    this.targetRotZ = 0;
    this.targetScale = 1;
    for (const st of this.backStates) {
      st.x = 0;
      st.y = 0;
      st.r = 0;
    }
    this.sheenX = 50;
    this.sheenY = 30;
    this.sheenOpacity = 0;
    this.targetSheenX = 50;
    this.targetSheenY = 30;
    this.targetSheenOpacity = 0;
    this.instVx = 0;
    this.instVy = 0;
    this.stopLoop();
    this.applyDom();
  }

  onPointerDown(ev: PointerEvent): void {
    if (!this.active() || (ev.pointerType === 'mouse' && ev.button !== 0)) {
      return;
    }

    const root = this.deckRootRef.nativeElement;
    try {
      root.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }

    this.activePointerId = ev.pointerId;
    this.dragging.set(true);
    this.isHovering = false;

    this.startX = ev.clientX;
    this.startY = ev.clientY;
    this.prevPointerX = ev.clientX;
    this.prevPointerY = ev.clientY;
    this.prevPointerMs = performance.now();
    this.instVx = 0;
    this.instVy = 0;

    this.updateSheenFromClient(ev.clientX, ev.clientY, 0.28);
    if (!this.prefersReducedMotion) {
      this.targetScale = 1.03;
    }

    this.startLoop();
  }

  onPointerMove(ev: PointerEvent): void {
    if (!this.active()) {
      return;
    }

    if (this.activePointerId === ev.pointerId && this.dragging()) {
      const now = performance.now();
      const dtMs = Math.max(8, now - this.prevPointerMs);
      const rawVx = ((ev.clientX - this.prevPointerX) / dtMs) * 16.67;
      const rawVy = ((ev.clientY - this.prevPointerY) / dtMs) * 16.67;
      this.instVx = this.instVx * 0.45 + rawVx * 0.55;
      this.instVy = this.instVy * 0.45 + rawVy * 0.55;
      this.prevPointerX = ev.clientX;
      this.prevPointerY = ev.clientY;
      this.prevPointerMs = now;

      const rawDx = ev.clientX - this.startX;
      const rawDy = ev.clientY - this.startY;
      const dx = rubberBand(rawDx);
      const dy = rubberBand(rawDy);

      this.targetX = dx;
      this.targetY = dy;

      if (!this.prefersReducedMotion) {
        this.targetRotY = clamp(dx * 0.14 + this.instVx * 0.45, -22, 22);
        this.targetRotX = clamp(-dy * 0.12 - this.instVy * 0.35, -18, 18);
        this.targetRotZ = clamp(dx * 0.04, -8, 8);
        this.targetScale = 1.03;
      }

      this.updateSheenFromClient(ev.clientX, ev.clientY, 0.34);
      this.startLoop();
      return;
    }

    // Gentle hover tilt on desktop mice when unlocked and not dragging
    if (!this.dragging() && ev.pointerType === 'mouse' && !this.prefersReducedMotion) {
      this.isHovering = true;
      const rect = this.deckRootRef.nativeElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = clamp((ev.clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
        const ny = clamp((ev.clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);
        this.targetX = nx * 8;
        this.targetY = ny * 8;
        this.targetRotY = nx * 12;
        this.targetRotX = -ny * 10;
        this.targetRotZ = nx * 1.5;
        this.targetScale = 1.015;
        this.updateSheenFromClient(ev.clientX, ev.clientY, 0.22);
        this.startLoop();
      }
    }
  }

  onPointerUp(ev: PointerEvent): void {
    if (this.activePointerId !== ev.pointerId) {
      return;
    }

    const root = this.deckRootRef.nativeElement;
    if (root.hasPointerCapture?.(ev.pointerId)) {
      try {
        root.releasePointerCapture(ev.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    this.activePointerId = null;
    this.dragging.set(false);

    // Carry a touch of throw impulse into the spring snap-back
    if (!this.prefersReducedMotion) {
      this.vx += clamp(this.instVx * 14, -420, 420);
      this.vy += clamp(this.instVy * 14, -420, 420);
    }

    this.releaseToRest();
  }

  onPointerLeave(ev: PointerEvent): void {
    if (this.dragging() || ev.pointerType !== 'mouse' || !this.isHovering) {
      return;
    }
    this.isHovering = false;
    this.releaseToRest();
  }

  private syncBackStates(count: number): void {
    while (this.backStates.length < count) {
      this.backStates.push({ x: 0, y: 0, r: 0 });
    }
    if (this.backStates.length > count) {
      this.backStates.length = count;
    }
  }

  private releaseToRest(): void {
    this.targetX = 0;
    this.targetY = 0;
    this.targetRotX = 0;
    this.targetRotY = 0;
    this.targetRotZ = 0;
    this.targetScale = 1;
    this.targetSheenOpacity = 0;
    this.startLoop();
  }

  private updateSheenFromClient(clientX: number, clientY: number, opacity: number): void {
    const rect = this.deckRootRef.nativeElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const px = clamp(((clientX - rect.left) / rect.width) * 100, -10, 110);
    const py = clamp(((clientY - rect.top) / rect.height) * 100, -10, 110);
    this.targetSheenX = px;
    this.targetSheenY = py;
    this.targetSheenOpacity = opacity;
  }

  private startLoop(): void {
    if (this.rafId !== null) {
      return;
    }
    this.lastTickMs = performance.now();
    this.ngZone.runOutsideAngular(() => {
      const tick = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.004, (now - this.lastTickMs) / 1000));
        this.lastTickMs = now;

        const settled = this.stepPhysics(dt);
        this.applyDom();

        if (settled && !this.dragging() && !this.isHovering) {
          this.rafId = null;
          return;
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    });
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private stepPhysics(dt: number): boolean {
    const count = this.resolvedCards().length;
    this.syncBackStates(count);

    if (this.prefersReducedMotion) {
      const alpha = 1 - Math.exp(-22 * dt);
      this.x += (this.targetX - this.x) * alpha;
      this.y += (this.targetY - this.y) * alpha;
      for (let i = 0; i < count; i++) {
        const follow = Math.max(0.18, Math.pow(0.64, i + 1));
        this.backStates[i].x = this.x * follow;
        this.backStates[i].y = this.y * follow;
        this.backStates[i].r = 0;
      }
      this.sheenOpacity += (this.targetSheenOpacity - this.sheenOpacity) * alpha;
      return (
        Math.abs(this.targetX - this.x) < 0.08 &&
        Math.abs(this.targetY - this.y) < 0.08 &&
        Math.abs(this.targetSheenOpacity - this.sheenOpacity) < 0.01
      );
    }

    if (this.dragging()) {
      const posAlpha = 1 - Math.exp(-30 * dt);
      const rotAlpha = 1 - Math.exp(-18 * dt);
      const nextX = this.x + (this.targetX - this.x) * posAlpha;
      const nextY = this.y + (this.targetY - this.y) * posAlpha;
      this.vx = (nextX - this.x) / dt;
      this.vy = (nextY - this.y) / dt;
      this.x = nextX;
      this.y = nextY;

      this.rotX += (this.targetRotX - this.rotX) * rotAlpha;
      this.rotY += (this.targetRotY - this.rotY) * rotAlpha;
      this.rotZ += (this.targetRotZ - this.rotZ) * rotAlpha;
      this.scale += (this.targetScale - this.scale) * rotAlpha;
      this.vRotX = 0;
      this.vRotY = 0;
      this.vRotZ = 0;
      this.vScale = 0;
    } else {
      const stiffness = 220;
      const damping = 17;

      const stepSpring = (val: number, vel: number, target: number): [number, number] => {
        const force = -stiffness * (val - target) - damping * vel;
        const nextVel = vel + force * dt;
        const nextVal = val + nextVel * dt;
        return [nextVal, nextVel];
      };

      [this.x, this.vx] = stepSpring(this.x, this.vx, this.targetX);
      [this.y, this.vy] = stepSpring(this.y, this.vy, this.targetY);
      [this.rotX, this.vRotX] = stepSpring(this.rotX, this.vRotX, this.targetRotX);
      [this.rotY, this.vRotY] = stepSpring(this.rotY, this.vRotY, this.targetRotY);
      [this.rotZ, this.vRotZ] = stepSpring(this.rotZ, this.vRotZ, this.targetRotZ);
      [this.scale, this.vScale] = stepSpring(this.scale, this.vScale, this.targetScale);
    }

    let backLagError = 0;
    for (let i = 0; i < count; i++) {
      const depth = i + 1;
      const follow = Math.max(0.18, Math.pow(0.64, depth));
      const rotFollow = Math.max(0.2, Math.pow(0.68, depth));
      const lag = 1 - Math.exp(-Math.max(5.5, 15.5 - depth * 1.6) * dt);

      const st = this.backStates[i];
      st.x += (this.x * follow - st.x) * lag;
      st.y += (this.y * follow - st.y) * lag;
      st.r += (this.rotZ * rotFollow - st.r) * lag;

      backLagError += Math.abs(st.x - this.x * follow) + Math.abs(st.y - this.y * follow);
    }

    const sheenAlpha = 1 - Math.exp(-16 * dt);
    this.sheenX += (this.targetSheenX - this.sheenX) * sheenAlpha;
    this.sheenY += (this.targetSheenY - this.sheenY) * sheenAlpha;
    this.sheenOpacity += (this.targetSheenOpacity - this.sheenOpacity) * sheenAlpha;

    const restError =
      Math.abs(this.targetX - this.x) +
      Math.abs(this.targetY - this.y) +
      Math.abs(this.vx) * 0.05 +
      Math.abs(this.vy) * 0.05 +
      Math.abs(this.targetRotX - this.rotX) +
      Math.abs(this.targetRotY - this.rotY) +
      Math.abs(this.targetRotZ - this.rotZ) +
      Math.abs(this.targetScale - this.scale) * 20 +
      Math.abs(this.vScale) * 2 +
      backLagError +
      Math.abs(this.targetSheenOpacity - this.sheenOpacity) * 10;

    if (restError < 0.06 && !this.dragging() && !this.isHovering) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.vx = 0;
      this.vy = 0;
      this.rotX = this.targetRotX;
      this.rotY = this.targetRotY;
      this.rotZ = this.targetRotZ;
      this.scale = this.targetScale;
      for (const st of this.backStates) {
        st.x = 0;
        st.y = 0;
        st.r = 0;
      }
      this.sheenOpacity = 0;
      return true;
    }

    return false;
  }

  private applyDom(): void {
    const front = this.frontCardRef.nativeElement;
    const sheen = this.sheenLayerRef.nativeElement;

    front.style.transform =
      `translate3d(${this.x.toFixed(2)}px, ${this.y.toFixed(2)}px, 0) ` +
      `rotateX(${this.rotX.toFixed(2)}deg) rotateY(${this.rotY.toFixed(2)}deg) ` +
      `rotateZ(${this.rotZ.toFixed(2)}deg) scale(${this.scale.toFixed(4)})`;

    // Drive real-time light reflection variables for the collectible silver side-strip
    const normTiltX = clamp(this.rotY / 16, -1.25, 1.25);
    const normTiltY = clamp(-this.rotX / 14, -1.25, 1.25);
    const glint = clamp(
      Math.hypot(this.rotX, this.rotY) / 12 +
        (this.dragging() ? 0.5 : 0) +
        (this.isHovering ? 0.28 : 0),
      0,
      1,
    );
    front.style.setProperty('--card-tilt-x', normTiltX.toFixed(3));
    front.style.setProperty('--card-tilt-y', normTiltY.toFixed(3));
    front.style.setProperty('--card-glint', glint.toFixed(3));

    const lift = clamp(Math.hypot(this.x, this.y) / 90 + (this.scale - 1) * 18, 0, 1);
    if (lift > 0.01) {
      const shadowBlur = 16 + lift * 22;
      const shadowY = 8 + lift * 14;
      front.style.boxShadow = `0 ${shadowY.toFixed(1)}px ${shadowBlur.toFixed(1)}px rgba(0, 0, 0, ${(0.28 + lift * 0.22).toFixed(2)})`;
    } else {
      front.style.boxShadow = '';
    }

    const cards = this.resolvedCards();
    const els = this.backCardRefs?.toArray() ?? [];
    for (let i = 0; i < els.length; i++) {
      const card = cards[i];
      if (!card) continue;
      const st = this.backStates[i] ?? { x: 0, y: 0, r: 0 };
      els[i].nativeElement.style.transform =
        `translate3d(${(card.baseX + st.x).toFixed(2)}px, ${(card.baseY + st.y).toFixed(2)}px, 0) ` +
        `rotate(${(card.baseRot + st.r).toFixed(2)}deg) scale(${card.baseScale.toFixed(3)})`;
    }

    if (this.sheenOpacity > 0.005) {
      sheen.style.opacity = this.sheenOpacity.toFixed(3);
      sheen.style.background =
        `radial-gradient(circle at ${this.sheenX.toFixed(1)}% ${this.sheenY.toFixed(1)}%, ` +
        `rgba(255, 214, 170, 0.55) 0%, rgba(168, 224, 150, 0.28) 28%, rgba(255, 255, 255, 0) 68%)`;
    } else {
      sheen.style.opacity = '0';
    }
  }
}
