import {
  AfterViewInit,
  Component,
  NgZone,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';

/**
 * Pins top navigation controls to the top of the viewport and reveals a
 * darkened top gradient scrim once page content scrolls underneath.
 */
@Component({
  selector: 'app-sticky-top-navbar',
  standalone: true,
  host: {
    class: 'block sticky top-0 z-30 -mx-page-margin',
  },
  template: `
    <header class="relative px-page-margin pt-[calc(24px+env(safe-area-inset-top,0px))] pb-gutter-sm">
      <!-- Subtle darkened fade scrim while scrolling past the top -->
      <div
        class="pointer-events-none absolute top-0 inset-x-0 -bottom-8 transition-opacity duration-300 ease-out"
        [class.opacity-100]="hasScrolled()"
        [class.opacity-0]="!hasScrolled()"
        style="background: linear-gradient(to top, rgba(14, 14, 19, 0) 0%, rgba(14, 14, 19, 0.56) 32%, rgba(14, 14, 19, 0.90) 64%, #0E0E13 100%);"
        aria-hidden="true"
      ></div>

      <div class="relative z-10 flex items-center justify-between gap-gutter-sm">
        <ng-content />
      </div>
    </header>
  `,
})
export class StickyTopNavbarComponent implements AfterViewInit, OnDestroy {
  private readonly ngZone = inject(NgZone);

  readonly hasScrolled = signal(false);

  private rafId: number | null = null;

  private readonly onViewportChange = () => {
    this.updateScrollState();
  };

  ngAfterViewInit(): void {
    if (typeof window === 'undefined') {
      return;
    }

    this.ngZone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.onViewportChange, { passive: true });
      window.addEventListener('resize', this.onViewportChange, { passive: true });
      this.rafId = requestAnimationFrame(() => this.updateScrollState());
    });
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.onViewportChange);
      window.removeEventListener('resize', this.onViewportChange);
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updateScrollState(): void {
    const scrolled = window.scrollY > 12;
    if (scrolled !== this.hasScrolled()) {
      this.ngZone.run(() => this.hasScrolled.set(scrolled));
    }
  }
}
