import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found-page',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="min-h-screen flex justify-center bg-dark-surface">
      <div class="w-full max-w-[390px] min-h-screen bg-dark-surface aura-canvas-create flex flex-col items-center justify-center text-center px-page-margin py-gutter-lg gap-gutter-lg">
        <span class="material-symbols-outlined text-display-lg text-dark-primary" aria-hidden="true">explore_off</span>
        <div class="flex flex-col gap-gutter-sm">
          <h1 class="font-display text-display-md-mobile text-dark-on-surface">Pagina non trovata</h1>
          <p class="font-body text-body-md text-dark-on-surface-variant">
            Controlla di aver aperto il link completo ricevuto dall'organizzatore.
          </p>
        </div>
        <a
          routerLink="/"
          class="inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg"
        >
          <span>Torna alla home</span>
        </a>
      </div>
    </div>
  `,
})
export class NotFoundPageComponent {}
