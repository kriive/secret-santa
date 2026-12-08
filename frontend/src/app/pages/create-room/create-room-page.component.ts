import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { extractApiError, SecretSantaApiService } from '../../api/secret-santa-api.service';
import { ModalDialogComponent } from '../../shared/components/modal-dialog.component';
import { StickyBottomDockComponent } from '../../shared/components/sticky-bottom-dock.component';
import { StickyTopNavbarComponent } from '../../shared/components/sticky-top-navbar.component';

@Component({
  selector: 'app-create-room-page',
  standalone: true,
  imports: [FormsModule, ModalDialogComponent, StickyBottomDockComponent, StickyTopNavbarComponent],
  template: `
    <div class="min-h-screen flex justify-center bg-dark-surface">
      <div class="relative w-full max-w-[390px] min-h-screen bg-transparent aura-canvas-create flex flex-col justify-between px-page-margin py-0 gap-gutter-lg overflow-x-clip">
        <div class="aura-stage" aria-hidden="true"></div>

        <!-- Top Navigation Bar -->
        <app-sticky-top-navbar>
          <button
            type="button"
            (click)="infoModalOpen.set(true)"
            aria-label="Informazioni app"
            class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
          >
            <span class="material-symbols-outlined text-title-lg" aria-hidden="true">redeem</span>
          </button>

          <div class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-sm">
            <span class="material-symbols-outlined text-label-lg text-dark-secondary" aria-hidden="true">auto_awesome</span>
            <span class="font-label text-label-sm text-dark-on-surface">Edizione 2026</span>
          </div>

          <button
            type="button"
            (click)="rulesModalOpen.set(true)"
            aria-label="Regole del gioco"
            class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
          >
            <span class="material-symbols-outlined text-title-lg" aria-hidden="true">help</span>
          </button>
        </app-sticky-top-navbar>

        <!-- Main Content -->
        <main class="relative z-10 flex flex-col gap-gutter-lg">
          <section class="flex flex-col items-center text-center gap-gutter-md">
            <div class="w-40 h-40 rounded-xl overflow-hidden bg-dark-surface-container-low">
              <img
                src="/assets/images/hero-gift-objects.jpg"
                alt="Oggetti 3D iridescenti per Babbo Segreto"
                class="w-full h-full object-cover"
              >
            </div>

            <div class="flex flex-col gap-gutter-sm">
              <h1 class="font-display text-display-lg-mobile text-dark-primary text-balance">
                Crea la tua stanza segreta
              </h1>
              <p class="font-body text-body-md text-dark-on-surface-variant text-pretty">
                Imposta i dettagli, genera un link unico per ogni amico e lancia il sorteggio quando siete tutti dentro.
              </p>
            </div>
          </section>

          <section class="flex flex-col gap-gutter-md">
            <label class="w-full flex flex-col gap-gutter-xs">
              <span class="font-label text-label-lg text-dark-on-surface">Nome della stanza</span>
              <input
                type="text"
                [ngModel]="roomName()"
                (ngModelChange)="roomName.set($event)"
                maxlength="120"
                placeholder="Es. Cena di Natale 2026"
                class="w-full rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant px-gutter-md py-gutter-md font-body text-body-lg focus:outline-none focus:ring-1 focus:ring-dark-primary"
              >
            </label>

            <div class="grid grid-cols-2 gap-gutter-md">
              <label class="w-full flex flex-col gap-gutter-xs">
                <span class="font-label text-label-lg text-dark-on-surface">Massimo</span>
                <div class="relative flex items-center">
                  <span aria-hidden="true" class="material-symbols-outlined absolute left-gutter-md text-dark-amber text-title-lg">euro</span>
                  <input
                    type="number"
                    [ngModel]="budgetInput()"
                    (ngModelChange)="budgetInput.set($event)"
                    min="1"
                    max="100000"
                    inputmode="numeric"
                    placeholder="25"
                    class="w-full rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant pl-10 pr-gutter-md py-gutter-md font-mono text-mono-md tabular-nums focus:outline-none focus:ring-1 focus:ring-dark-primary"
                  >
                </div>
                <span class="font-label text-label-sm text-dark-on-surface-variant">
                  {{ budgetHintLabel() }}
                </span>
              </label>

              <label class="w-full flex flex-col gap-gutter-xs">
                <span class="font-label text-label-lg text-dark-on-surface">Consegna (opz.)</span>
                <div class="relative flex items-center">
                  <span aria-hidden="true" class="material-symbols-outlined absolute left-gutter-md text-dark-secondary text-title-lg">event</span>
                  <input
                    type="text"
                    [ngModel]="eventInfo()"
                    (ngModelChange)="eventInfo.set($event)"
                    maxlength="200"
                    placeholder="24 dic · Cena"
                    class="w-full rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant pl-10 pr-gutter-md py-gutter-md font-body text-body-md focus:outline-none focus:ring-1 focus:ring-dark-primary"
                  >
                </div>
              </label>
            </div>

            <!-- Admin Participation Toggle Card -->
            <div class="rounded-xl bg-dark-surface-container/90 p-gutter-md flex flex-col gap-gutter-md">
              <div class="flex items-center justify-between gap-gutter-md">
                <div class="flex flex-col gap-gutter-xs">
                  <div class="flex items-center gap-gutter-sm">
                    <span class="font-title text-title-md text-dark-on-surface">Partecipo anch'io</span>
                    <span class="inline-flex items-center rounded-full bg-dark-amber-container text-dark-on-amber-container px-gutter-sm py-gutter-xs font-label text-label-sm">
                      Cieco
                    </span>
                  </div>
                  <p class="font-body text-body-md text-dark-on-surface-variant">
                    Giochi senza poter sbirciare gli abbinamenti altrui.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  [attr.aria-checked]="adminParticipates()"
                  aria-label="Partecipo anch'io al sorteggio"
                  (click)="toggleAdminParticipates()"
                  [class]="adminParticipates()
                    ? 'w-14 h-8 rounded-full bg-dark-secondary p-gutter-xs flex items-center justify-end transition-colors duration-state-change shrink-0'
                    : 'w-14 h-8 rounded-full bg-dark-surface-container-highest p-gutter-xs flex items-center justify-start transition-colors duration-state-change shrink-0'"
                >
                  <span
                    [class]="adminParticipates()
                      ? 'w-6 h-6 rounded-full bg-dark-on-secondary block'
                      : 'w-6 h-6 rounded-full bg-dark-on-surface-variant block'"
                  ></span>
                </button>
              </div>

              @if (adminParticipates()) {
                <label class="w-full flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-dark-primary">Il tuo nome nel sorteggio</span>
                  <input
                    type="text"
                    [ngModel]="adminName()"
                    (ngModelChange)="adminName.set($event)"
                    maxlength="80"
                    placeholder="Es. Marco"
                    class="w-full rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant px-gutter-md py-gutter-sm font-body text-body-lg focus:outline-none focus:ring-1 focus:ring-dark-primary"
                  >
                </label>
              }
            </div>

            <!-- Dynamic Participants Card -->
            <div class="rounded-xl bg-dark-surface-container/90 p-gutter-md flex flex-col gap-gutter-sm">
              <div class="flex items-center justify-between gap-gutter-sm">
                <span class="font-label text-label-lg text-dark-on-surface">
                  Partecipanti ({{ totalCount() }})
                </span>
                <span class="font-label text-label-sm text-dark-on-surface-variant">
                  Min. 3 per il sorteggio
                </span>
              </div>

              <div class="flex gap-gutter-sm">
                <input
                  type="text"
                  [ngModel]="newParticipantName()"
                  (ngModelChange)="newParticipantName.set($event)"
                  (keydown.enter)="addParticipant($event)"
                  maxlength="80"
                  placeholder="Nome partecipante (es. Giulia F.)"
                  class="flex-1 min-w-0 rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant px-gutter-md py-gutter-sm font-body text-body-md focus:outline-none focus:ring-1 focus:ring-dark-primary"
                >
                <button
                  type="button"
                  (click)="addParticipant()"
                  class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-bright text-dark-primary px-gutter-md py-gutter-sm font-label text-label-sm hover:bg-dark-surface-container-highest transition-colors duration-state-change shrink-0"
                >
                  <span class="material-symbols-outlined text-body-md" aria-hidden="true">add</span>
                  <span>Aggiungi</span>
                </button>
              </div>

              @if (totalCount() > 0) {
                <div class="flex flex-wrap gap-gutter-sm pt-gutter-xs">
                  @if (adminParticipates() && adminName().trim()) {
                    <span class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-xs font-label text-label-sm text-dark-primary">
                      <span>{{ adminName().trim() }} (Tu)</span>
                    </span>
                  }
                  @for (person of participants(); track $index) {
                    <span class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high pl-gutter-md pr-gutter-sm py-gutter-xs font-label text-label-sm text-dark-on-surface">
                      <span>{{ person }}</span>
                      <button
                        type="button"
                        (click)="removeParticipant($index)"
                        [attr.aria-label]="'Rimuovi ' + person"
                        class="inline-flex items-center justify-center w-5 h-5 rounded-full text-dark-on-surface-variant hover:text-dark-error transition-colors"
                      >
                        <span class="material-symbols-outlined text-label-sm" aria-hidden="true">close</span>
                      </button>
                    </span>
                  }
                </div>
              } @else {
                <p class="font-body text-body-md text-dark-on-surface-variant">
                  Puoi aggiungerli ora oppure direttamente dal pannello admin dopo aver creato la stanza.
                </p>
              }
            </div>
          </section>
        </main>

        <!-- Bottom Action Dock -->
        <app-sticky-bottom-dock>
          @if (errorMessage()) {
            <div role="alert" class="rounded-lg bg-dark-error-container text-dark-on-error-container px-gutter-md py-gutter-sm font-label text-label-sm flex items-center gap-gutter-sm">
              <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">error</span>
              <span>{{ errorMessage() }}</span>
            </div>
          }

          <button
            type="button"
            [disabled]="submitting()"
            (click)="submit()"
            class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg transition-transform duration-state-change ease-state-change hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span>{{ submitting() ? 'Creazione in corso...' : 'Crea stanza e genera link' }}</span>
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_forward</span>
          </button>

          <p class="font-label text-label-sm text-dark-on-surface-variant text-center">
            Chiunque abbia il link admin potrà gestire questa stanza.
          </p>
        </app-sticky-bottom-dock>

      </div>
    </div>

    <app-modal-dialog [open]="infoModalOpen()" title="Babbo Segreto" (closed)="infoModalOpen.set(false)">
      <p>
        Organizza il tuo Secret Santa senza account, email o app da scaricare.
      </p>
      <p>
        Ogni stanza genera un <strong class="text-dark-amber">link admin</strong> condivisibile e un <strong class="text-dark-primary">link segreto</strong> personale per ciascun partecipante.
      </p>
      <p>
        Nessuno — nemmeno chi crea la stanza — può vedere gli abbinamenti degli altri.
      </p>
    </app-modal-dialog>

    <app-modal-dialog [open]="rulesModalOpen()" title="Come funziona" (closed)="rulesModalOpen.set(false)">
      <p><strong class="text-dark-on-surface">1. Crea la stanza:</strong> scegli nome, eventuale budget e decidi se partecipi anche tu.</p>
      <p><strong class="text-dark-on-surface">2. Invia i link segreti:</strong> manda a ogni persona il suo link unico. Prima del sorteggio può lasciare un indizio regalo.</p>
      <p><strong class="text-dark-on-surface">3. Avvia il sorteggio:</strong> con almeno 3 partecipanti puoi lanciare l'estrazione casuale. Ogni link rivelerà il proprio destinatario!</p>
    </app-modal-dialog>
  `,
})
export class CreateRoomPageComponent {
  private readonly api = inject(SecretSantaApiService);
  private readonly router = inject(Router);

  readonly roomName = signal('');
  readonly budgetInput = signal<number | string | null>(25);
  readonly eventInfo = signal('');
  readonly adminParticipates = signal(true);
  readonly adminName = signal('');
  readonly newParticipantName = signal('');
  readonly participants = signal<string[]>([]);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly infoModalOpen = signal(false);
  readonly rulesModalOpen = signal(false);

  readonly totalCount = computed(() => {
    const adminCount = this.adminParticipates() && this.adminName().trim().length > 0 ? 1 : 0;
    return adminCount + this.participants().length;
  });

  readonly budgetHintLabel = computed(() => {
    const raw = this.budgetInput();
    if (raw === null || raw === '' || raw === undefined) {
      return 'Budget libero';
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 1) {
      return 'Budget libero';
    }
    return `Budget da €0 a €${Math.round(n)}`;
  });

  toggleAdminParticipates(): void {
    this.adminParticipates.update((v) => !v);
    this.errorMessage.set(null);
  }

  addParticipant(event?: Event): void {
    if (event) {
      event.preventDefault();
    }
    const candidate = this.newParticipantName().trim();
    if (!candidate) {
      return;
    }

    const lower = candidate.toLowerCase();
    if (this.adminParticipates() && this.adminName().trim().toLowerCase() === lower) {
      this.errorMessage.set(`"${candidate}" è già presente come amministratore partecipante.`);
      return;
    }
    if (this.participants().some((p) => p.toLowerCase() === lower)) {
      this.errorMessage.set(`"${candidate}" è già nella lista.`);
      return;
    }

    this.participants.update((list) => [...list, candidate]);
    this.newParticipantName.set('');
    this.errorMessage.set(null);
  }

  removeParticipant(index: number): void {
    this.participants.update((list) => list.filter((_, i) => i !== index));
  }

  submit(): void {
    const name = this.roomName().trim();
    if (!name) {
      this.errorMessage.set('Inserisci un nome per la stanza.');
      return;
    }

    const adminJoins = this.adminParticipates();
    const adminName = this.adminName().trim();
    if (adminJoins && !adminName) {
      this.errorMessage.set('Inserisci il tuo nome se partecipi al sorteggio.');
      return;
    }

    const pending = this.newParticipantName().trim();
    const finalParticipants = [...this.participants()];
    if (pending) {
      const lower = pending.toLowerCase();
      const dup = (adminJoins && adminName.toLowerCase() === lower) ||
        finalParticipants.some((p) => p.toLowerCase() === lower);
      if (!dup) {
        finalParticipants.push(pending);
      }
    }

    let budgetEur: number | null = null;
    const rawBudget = this.budgetInput();
    if (rawBudget !== null && rawBudget !== '' && rawBudget !== undefined) {
      const parsed = Number(rawBudget);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100000) {
        this.errorMessage.set('Il budget deve essere un numero intero tra €1 e €100.000.');
        return;
      }
      budgetEur = parsed;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    this.api
      .createRoom({
        name,
        budgetEur,
        eventInfo: this.eventInfo().trim() || undefined,
        adminParticipates: adminJoins,
        adminName: adminJoins ? adminName : undefined,
        participants: finalParticipants,
      })
      .subscribe({
        next: (room) => {
          this.submitting.set(false);
          void this.router.navigate(['/admin', room.adminToken], {
            queryParams: { created: '1' },
          });
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(extractApiError(err, 'Impossibile creare la stanza.'));
        },
      });
  }
}
