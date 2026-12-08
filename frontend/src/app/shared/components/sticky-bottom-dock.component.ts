import {
  AfterViewInit,
  Component,
  NgZone,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';

/**
 * Pins bottom primary actions to the bottom of the viewport and reveals a
 * darkened gradient scrim plus subtle down-chevron while scrollable content
 * extends below the fold.
 */
@Component({
  selector: 'app-sticky-bottom-dock',
  standalone: true,
  host: {
    class: 'block sticky bottom-0 z-30 mt-auto -mx-page-margin',
  },
  template: `
    <footer class="relative px-page-margin pt-gutter-sm pb-[calc(24px+env(safe-area-inset-bottom,0px))]">
      <!-- Subtle darkened fade scrim indicating scrollable content beneath -->
      <div
        class="pointer-events-none absolute -top-12 inset-x-0 bottom-0 transition-opacity duration-300 ease-out"
        [class.opacity-100]="hasMoreBelow()"
        [class.opacity-0]="!hasMoreBelow()"
        style="background: linear-gradient(to bottom, rgba(14, 14, 19, 0) 0%, rgba(14, 14, 19, 0.56) 28%, rgba(14, 14, 19, 0.90) 56%, rgba(14, 14, 19, 0.98) 82%, #0E0E13 100%);"
        aria-hidden="true"
      >
        <div class="flex justify-center pt-3">
          <span class="material-symbols-outlined text-title-md text-dark-on-surface-variant/65 animate-scroll-hint">
            keyboard_arrow_down
          </span>
        </div>
      </div>

      <div class="relative z-10 flex flex-col gap-gutter-sm">
        <ng-content />
      </div>
    </footer>
  `,
})
export class StickyBottomDockComponent implements AfterViewInit, OnDestroy {
  private readonly ngZone = inject(NgZone);

  readonly hasMoreBelow = signal(false);

  private resizeObserver: ResizeObserver | null = null;
  private rafId: number | null = null;

  private readonly onViewportChange = () => {
    this.updateScrollHint();
  };

  ngAfterViewInit(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    this.ngZone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.onViewportChange, { passive: true });
      window.addEventListener('resize', this.onViewportChange, { passive: true });

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.updateScrollHint());
        this.resizeObserver.observe(document.body);
      }

      this.rafId = requestAnimationFrame(() => this.updateScrollHint());
    });
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.onViewportChange);
      window.removeEventListener('resize', this.onViewportChange);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updateScrollHint(): void {
    const remaining =
      document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
    const more = remaining > 20;
    if (more !== this.hasMoreBelow()) {
      this.ngZone.run(() => this.hasMoreBelow.set(more));
    }
  }
}
