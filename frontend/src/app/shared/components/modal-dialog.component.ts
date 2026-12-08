import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-modal-dialog',
  standalone: true,
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-gutter-md"
        (click)="closed.emit()"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="'modal-title'"
      >
        <div
          class="w-full max-w-[390px] rounded-xl bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md animate-surface-enter"
          (click)="$event.stopPropagation()"
        >
          <header class="flex items-center justify-between gap-gutter-sm">
            <h2 id="modal-title" class="font-headline text-headline-md text-dark-primary">
              {{ title() }}
            </h2>
            <button
              type="button"
              (click)="closed.emit()"
              aria-label="Chiudi finestra"
              class="inline-flex items-center justify-center w-9 h-9 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:bg-dark-surface-bright transition-colors duration-state-change"
            >
              <span class="material-symbols-outlined text-title-md" aria-hidden="true">close</span>
            </button>
          </header>

          <div class="flex flex-col gap-gutter-sm font-body text-body-md text-dark-on-surface-variant">
            <ng-content />
          </div>
        </div>
      </div>
    }
  `,
})
export class ModalDialogComponent {
  readonly open = input.required<boolean>();
  readonly title = input.required<string>();
  readonly closed = output<void>();
}
