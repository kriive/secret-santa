import { Component, OnInit, ViewChild, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import {
  AdminParticipant,
  AdminRoomResponse,
  extractApiError,
  SecretSantaApiService,
} from '../../api/secret-santa-api.service';
import { ClipboardService } from '../../shared/clipboard.service';
import {
  DeckCardSpec,
  InteractiveCardDeckComponent,
} from '../../shared/components/interactive-card-deck.component';
import { ModalDialogComponent } from '../../shared/components/modal-dialog.component';
import { StickyBottomDockComponent } from '../../shared/components/sticky-bottom-dock.component';
import { StickyTopNavbarComponent } from '../../shared/components/sticky-top-navbar.component';

const MAX_VISIBLE_STACK_CARDS = 3;

const DECK_COLORS = [
  'bg-dark-secondary-container',
  'bg-dark-amber-container',
  'bg-dark-tertiary-container',
] as const;

@Component({
  selector: 'app-admin-room-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    InteractiveCardDeckComponent,
    ModalDialogComponent,
    StickyBottomDockComponent,
    StickyTopNavbarComponent,
  ],
  template: `
    <div class="min-h-screen flex justify-center bg-dark-surface">
      <div class="relative w-full max-w-[390px] min-h-screen bg-transparent aura-canvas-admin flex flex-col justify-between px-page-margin py-0 gap-gutter-lg overflow-x-clip">
        <div class="aura-stage" aria-hidden="true"></div>

        <!-- Top Contextual Header -->
        <app-sticky-top-navbar>
          <a
            routerLink="/"
            aria-label="Crea una nuova stanza"
            class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
          >
            <span class="material-symbols-outlined text-title-lg" aria-hidden="true">arrow_back</span>
          </a>

          <div class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-sm">
            <span class="material-symbols-outlined text-label-lg text-dark-amber" aria-hidden="true">admin_panel_settings</span>
            <span class="font-label text-label-sm text-dark-on-surface">Pannello Admin</span>
          </div>

          <button
            type="button"
            (click)="shareAdminLink()"
            aria-label="Condividi link admin"
            class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
          >
            <span class="material-symbols-outlined text-title-lg" aria-hidden="true">share</span>
          </button>
        </app-sticky-top-navbar>

        @if (loading()) {
          <main class="relative z-10 flex flex-col items-center justify-center gap-gutter-md my-auto py-section pb-gutter-lg">
            <div class="w-12 h-12 rounded-full border-2 border-dark-primary border-t-transparent animate-spin"></div>
            <p class="font-body text-body-md text-dark-on-surface-variant">Caricamento stanza...</p>
          </main>
        } @else if (loadError()) {
          <main class="relative z-10 flex flex-col items-center text-center gap-gutter-md my-auto py-section pb-gutter-lg">
            <span class="material-symbols-outlined text-display-lg text-dark-error" aria-hidden="true">link_off</span>
            <h1 class="font-display text-headline-lg-mobile text-dark-on-surface">Stanza non trovata</h1>
            <p class="font-body text-body-md text-dark-on-surface-variant">{{ loadError() }}</p>
            <a
              routerLink="/"
              class="inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg"
            >
              <span>Crea una nuova stanza</span>
            </a>
          </main>
        } @else {
          @if (room(); as r) {
          <main class="relative z-10 flex flex-col gap-gutter-lg animate-surface-enter">

            @if (justCreated()) {
              <div class="rounded-lg bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
                <div class="flex items-center gap-gutter-sm">
                  <span class="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">check_circle</span>
                  <span class="font-label text-label-sm">Stanza creata! Salva il link admin qui sotto e invia i link segreti.</span>
                </div>
              </div>
            }

            <!-- Room Summary Draggable Card Deck (grows up to 3 fanned cards as links are added) -->
            <app-interactive-card-deck
              #adminDeck
              [active]="true"
              [cards]="stackedDeckCards()"
              [animateNewCards]="true"
            >
              <section class="relative w-full rounded-xl bg-dark-surface-container overflow-hidden grid grid-cols-[1fr_44px]">
                <div class="p-gutter-md flex flex-col gap-gutter-sm min-w-0">
                  <div class="flex items-center justify-between gap-gutter-xs flex-wrap">
                    @if (r.status === 'DRAWN') {
                      <span role="status" class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm">
                        <span>Sorteggio avviato</span>
                      </span>
                    } @else if (r.participants.length >= r.minParticipants) {
                      <span role="status" class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm">
                        <span>Pronta per il sorteggio</span>
                      </span>
                    } @else {
                      <span role="status" class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-amber-container text-dark-on-amber-container px-gutter-md py-gutter-xs font-label text-label-sm">
                        <span>Servono almeno {{ r.minParticipants }} persone</span>
                      </span>
                    }

                    <span role="status" class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high text-dark-primary px-gutter-md py-gutter-xs font-label text-label-sm tabular-nums">
                      <span class="material-symbols-outlined text-body-md" aria-hidden="true">group</span>
                      <span>{{ participantCountLabel() }}</span>
                    </span>
                  </div>

                  <div class="flex flex-col gap-gutter-sm">
                    <h1 class="font-display text-display-md-mobile text-dark-primary text-balance break-words">
                      {{ r.name }}
                    </h1>

                    @if (r.budgetEur || r.eventInfo) {
                      <div class="flex items-center gap-gutter-xs flex-wrap">
                        @if (r.budgetEur) {
                          <span class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-xs font-mono text-mono-md text-dark-amber tabular-nums">
                            Budget €0–{{ r.budgetEur }}
                          </span>
                        }
                        @if (r.eventInfo) {
                          <span class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-xs font-label text-label-sm text-dark-on-surface-variant">
                            <span class="material-symbols-outlined text-body-md text-dark-secondary" aria-hidden="true">event</span>
                            <span>{{ r.eventInfo }}</span>
                          </span>
                        }
                      </div>
                    }
                  </div>

                  <div class="flex items-center gap-gutter-sm rounded-md bg-dark-surface-container-high px-gutter-md py-gutter-sm">
                    <span class="material-symbols-outlined text-title-md text-dark-primary shrink-0" aria-hidden="true">visibility_off</span>
                    <p class="font-label text-label-sm text-dark-on-surface-variant">
                      {{ r.adminParticipates
                        ? 'Modalità cieca: partecipi ma non vedi i nomi pescati dagli altri.'
                        : 'Modalità cieca: gli abbinamenti restano segreti anche per chi gestisce la stanza.' }}
                    </p>
                  </div>
                </div>

                <!-- Vertical Collectible Side Ribbon -->
                <div class="bg-dark-primary text-dark-on-primary flex flex-col items-center justify-between gap-gutter-sm py-gutter-md px-gutter-xs">
                  <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">celebration</span>
                  <span class="vertical-tab-text font-headline text-label-sm tracking-wider whitespace-nowrap">BABBO SEGRETO</span>
                  <span class="vertical-tab-text font-mono text-label-sm font-semibold tabular-nums shrink-0">2026</span>
                </div>
              </section>
            </app-interactive-card-deck>

            <!-- Admin Shareable Link Strip -->
            <section class="rounded-lg bg-dark-surface-container-high/90 p-gutter-md flex items-center justify-between gap-gutter-sm">
              <div class="flex flex-col gap-gutter-xs min-w-0">
                <span class="font-label text-label-sm text-dark-amber">Link Admin (accesso condiviso)</span>
                <span class="font-mono text-mono-md text-dark-on-surface truncate">{{ adminShortUrl() }}</span>
              </div>
              <button
                type="button"
                (click)="copyLink(adminFullUrl(), 'admin')"
                [class]="copiedKey() === 'admin'
                  ? 'inline-flex items-center gap-gutter-xs rounded-full bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-sm font-label text-label-sm shrink-0 transition-transform duration-state-change active:scale-95'
                  : 'inline-flex items-center gap-gutter-xs rounded-full bg-dark-amber-container text-dark-on-amber-container px-gutter-md py-gutter-sm font-label text-label-sm shrink-0 transition-transform duration-state-change active:scale-95'"
              >
                <span class="material-symbols-outlined text-body-md" aria-hidden="true">
                  {{ copiedKey() === 'admin' ? 'check' : 'content_copy' }}
                </span>
                <span>{{ copiedKey() === 'admin' ? 'Copiato ✓' : 'Copia' }}</span>
              </button>
            </section>

            <!-- Inline Add Participant (only while OPEN) -->
            @if (r.status === 'OPEN') {
              <section class="rounded-xl bg-dark-surface-container/90 p-gutter-md flex flex-col gap-gutter-sm">
                <div class="flex items-center justify-between gap-gutter-sm">
                  <span class="font-label text-label-lg text-dark-on-surface">Aggiungi partecipante</span>
                  <span class="font-label text-label-sm text-dark-on-surface-variant">Stanza aperta</span>
                </div>
                <div class="flex gap-gutter-sm">
                  <input
                    type="text"
                    [ngModel]="newParticipant()"
                    (ngModelChange)="newParticipant.set($event)"
                    (keydown.enter)="addParticipant($event)"
                    maxlength="80"
                    placeholder="Nome amico (es. Matteo E.)"
                    class="flex-1 min-w-0 rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant px-gutter-md py-gutter-sm font-body text-body-md focus:outline-none focus:ring-1 focus:ring-dark-primary"
                  >
                  <button
                    type="button"
                    [disabled]="mutating() || !newParticipant().trim()"
                    (click)="addParticipant()"
                    class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-gutter-sm font-label text-label-sm shrink-0 disabled:opacity-50 disabled:cursor-not-allowed transition-transform duration-state-change active:scale-95"
                  >
                    <span class="material-symbols-outlined text-body-md" aria-hidden="true">person_add</span>
                    <span>Aggiungi</span>
                  </button>
                </div>
              </section>
            }

            @if (actionError()) {
              <div role="alert" class="rounded-lg bg-dark-error-container text-dark-on-error-container px-gutter-md py-gutter-sm font-label text-label-sm flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">error</span>
                <span>{{ actionError() }}</span>
              </div>
            }

            <!-- Targeted Participant Links -->
            <section class="flex flex-col gap-gutter-sm">
              <div class="flex items-center justify-between">
                <h2 class="font-headline text-headline-md text-dark-on-surface">Link segreti</h2>
                <span class="font-label text-label-sm text-dark-on-surface-variant">1 link per persona</span>
              </div>

              @if (r.participants.length === 0) {
                <div class="rounded-lg bg-dark-surface-container/90 p-gutter-lg text-center">
                  <p class="font-body text-body-md text-dark-on-surface-variant">
                    Nessun partecipante ancora. Aggiungi almeno 3 persone qui sopra per preparare il sorteggio.
                  </p>
                </div>
              } @else {
                <div class="flex flex-col gap-gutter-sm">
                  @for (p of r.participants; track p.id) {
                    <article class="w-full rounded-lg bg-dark-surface-container-high/90 p-gutter-md flex items-center justify-between gap-gutter-sm">
                      <header class="flex flex-col gap-gutter-xs min-w-0">
                        <div class="flex items-center gap-gutter-xs flex-wrap">
                          <h3 class="font-title text-title-md text-dark-on-surface truncate">{{ p.displayName }}</h3>
                          @if (p.isAdmin) {
                            <span class="inline-flex items-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-sm py-[2px] font-label text-label-sm">
                              Tu
                            </span>
                          }
                          @if (p.hasHint) {
                            <span class="inline-flex items-center rounded-full bg-dark-secondary-container text-dark-on-secondary-container px-gutter-sm py-[2px] font-label text-label-sm">
                              Indizio
                            </span>
                          }
                          @if (p.opened) {
                            <span class="inline-flex items-center rounded-full bg-dark-surface-bright text-dark-on-surface-variant px-gutter-sm py-[2px] font-label text-label-sm">
                              Aperto
                            </span>
                          }
                        </div>
                        <p class="font-mono text-mono-md text-dark-on-surface-variant truncate">
                          {{ participantShortUrl(p) }}
                        </p>
                      </header>

                      <footer class="flex items-center gap-gutter-xs shrink-0">
                        @if (p.isAdmin) {
                          <a
                            [routerLink]="['/s', p.token]"
                            class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-bright text-dark-on-surface px-gutter-md py-gutter-sm font-label text-label-sm hover:bg-dark-surface-container-highest transition-colors"
                          >
                            <span class="material-symbols-outlined text-body-md" aria-hidden="true">open_in_new</span>
                            <span>Apri</span>
                          </a>
                        } @else {
                          <button
                            type="button"
                            (click)="shareOrCopyParticipant(p)"
                            [class]="copiedKey() === p.id
                              ? 'inline-flex items-center gap-gutter-xs rounded-full bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-sm font-label text-label-sm transition-transform duration-state-change active:scale-95'
                              : 'inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-bright text-dark-on-surface px-gutter-md py-gutter-sm font-label text-label-sm hover:bg-dark-surface-container-highest transition-transform duration-state-change active:scale-95'"
                          >
                            <span class="material-symbols-outlined text-body-md" aria-hidden="true">
                              {{ copiedKey() === p.id ? 'check' : 'content_copy' }}
                            </span>
                            <span>{{ copiedKey() === p.id ? 'Copiato ✓' : 'Invia' }}</span>
                          </button>
                        }

                        @if (r.status === 'OPEN') {
                          <button
                            type="button"
                            [disabled]="mutating()"
                            (click)="removeParticipant(p)"
                            [attr.aria-label]="'Rimuovi ' + p.displayName"
                            class="inline-flex items-center justify-center w-9 h-9 rounded-full bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-error hover:bg-dark-surface-bright transition-colors disabled:opacity-40"
                          >
                            <span class="material-symbols-outlined text-body-md" aria-hidden="true">close</span>
                          </button>
                        }
                      </footer>
                    </article>
                  }
                </div>
              }
            </section>
          </main>

          <!-- Bottom Draw Trigger -->
          <app-sticky-bottom-dock>
            @if (r.status === 'DRAWN') {
              <div class="rounded-lg bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-sm flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">task_alt</span>
                <span class="font-label text-label-sm">Sorteggio avviato! Ogni link ora rivela il proprio destinatario.</span>
              </div>

              @if (adminParticipant(); as me) {
                <a
                  [routerLink]="['/s', me.token]"
                  class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg transition-transform duration-state-change ease-state-change hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span class="material-symbols-outlined text-title-md" aria-hidden="true">redeem</span>
                  <span>Vedi il tuo abbinamento</span>
                </a>
              }
            } @else if (r.participants.length < r.minParticipants) {
              <button
                type="button"
                disabled
                class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-surface-container-highest text-dark-on-surface-variant px-gutter-lg py-gutter-md font-label text-label-lg opacity-50 cursor-not-allowed"
              >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">hourglass_empty</span>
                <span>In attesa ({{ r.participants.length }}/{{ r.minParticipants }})</span>
              </button>
            } @else {
              <button
                type="button"
                [disabled]="mutating()"
                (click)="confirmDrawOpen.set(true)"
                class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg transition-transform duration-state-change ease-state-change hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
              >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">casino</span>
                <span>Avvia il sorteggio</span>
              </button>
            }
          </app-sticky-bottom-dock>
          }
        }

      </div>
    </div>

    <app-modal-dialog [open]="confirmDrawOpen()" title="Avviare il sorteggio?" (closed)="confirmDrawOpen.set(false)">
      <p>
        Stai per abbinare <strong class="text-dark-on-surface">{{ room()?.participants?.length }} partecipanti</strong> in modo casuale e segreto.
      </p>
      <p>
        Dopo il sorteggio la stanza verrà bloccata e non potrai più aggiungere o rimuovere persone.
      </p>
      <div class="flex gap-gutter-sm pt-gutter-sm">
        <button
          type="button"
          (click)="confirmDrawOpen.set(false)"
          class="flex-1 rounded-full bg-dark-surface-container-high text-dark-on-surface py-gutter-sm font-label text-label-lg hover:bg-dark-surface-bright transition-colors"
        >
          Annulla
        </button>
        <button
          type="button"
          [disabled]="mutating()"
          (click)="executeDraw()"
          class="flex-1 rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface py-gutter-sm font-label text-label-lg disabled:opacity-60"
        >
          {{ mutating() ? 'Estrazione...' : 'Conferma' }}
        </button>
      </div>
    </app-modal-dialog>
  `,
})
export class AdminRoomPageComponent implements OnInit {
  private readonly api = inject(SecretSantaApiService);
  private readonly clipboard = inject(ClipboardService);
  private readonly route = inject(ActivatedRoute);

  readonly adminToken = input.required<string>();

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly room = signal<AdminRoomResponse | null>(null);
  readonly newParticipant = signal('');
  readonly mutating = signal(false);
  readonly copiedKey = signal<string | null>(null);
  readonly confirmDrawOpen = signal(false);
  readonly justCreated = signal(false);

  @ViewChild('adminDeck') private adminDeck?: InteractiveCardDeckComponent;

  readonly adminParticipant = computed(() =>
    this.room()?.participants.find((p) => p.isAdmin) ?? null,
  );

  readonly participantCountLabel = computed(() => {
    const n = this.room()?.participants.length ?? 0;
    return n === 1 ? '1 partecipante' : `${n} partecipanti`;
  });

  readonly extraParticipants = computed(() => {
    const participants = this.room()?.participants ?? [];
    if (participants.length <= 1) return [];
    return participants.slice(1).slice(-MAX_VISIBLE_STACK_CARDS).reverse();
  });

  readonly stackedDeckCards = computed<DeckCardSpec[]>(() =>
    this.extraParticipants().map((p, index) => {
      const depth = index + 1;
      return {
        id: p.id,
        bgClass: DECK_COLORS[index % DECK_COLORS.length],
        baseX: depth * 4.5,
        baseY: depth * 6.5,
        baseRot: Number(((depth % 2 === 1 ? 0.65 : -0.55) * (0.7 + depth * 0.14)).toFixed(2)),
        baseScale: Number((1 - depth * 0.011).toFixed(3)),
        opacity: Number(Math.max(0.72, 0.96 - (depth - 1) * 0.045).toFixed(2)),
      };
    }),
  );

  ngOnInit(): void {
    this.justCreated.set(this.route.snapshot.queryParamMap.get('created') === '1');
    this.loadRoom();
  }

  private originHost(): string {
    return typeof window !== 'undefined' ? window.location.host : 'natale.tortel.li';
  }

  private originBase(): string {
    return typeof window !== 'undefined' ? window.location.origin : 'https://natale.tortel.li';
  }

  adminShortUrl(): string {
    return `${this.originHost()}/admin/${this.adminToken()}`;
  }

  adminFullUrl(): string {
    return `${this.originBase()}/admin/${this.adminToken()}`;
  }

  participantShortUrl(p: AdminParticipant): string {
    return `${this.originHost()}/s/${p.token}`;
  }

  participantFullUrl(p: AdminParticipant): string {
    return `${this.originBase()}/s/${p.token}`;
  }

  loadRoom(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getAdminRoom(this.adminToken()).subscribe({
      next: (room) => {
        this.room.set(room);
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(extractApiError(err, 'Impossibile caricare la stanza.'));
        this.loading.set(false);
      },
    });
  }

  addParticipant(event?: Event): void {
    if (event) {
      event.preventDefault();
    }
    const name = this.newParticipant().trim();
    if (!name || this.mutating()) return;

    this.mutating.set(true);
    this.actionError.set(null);

    this.api.addParticipant(this.adminToken(), { displayName: name }).subscribe({
      next: (added) => {
        this.room.update((r) =>
          r ? { ...r, participants: [...r.participants, added] } : r,
        );
        this.adminDeck?.bump();
        this.newParticipant.set('');
        this.mutating.set(false);
      },
      error: (err) => {
        this.actionError.set(extractApiError(err, 'Impossibile aggiungere il partecipante.'));
        this.mutating.set(false);
      },
    });
  }

  removeParticipant(p: AdminParticipant): void {
    if (this.mutating()) return;
    this.mutating.set(true);
    this.actionError.set(null);

    this.api.removeParticipant(this.adminToken(), p.id).subscribe({
      next: () => {
        this.room.update((r) =>
          r ? { ...r, participants: r.participants.filter((item) => item.id !== p.id) } : r,
        );
        this.mutating.set(false);
      },
      error: (err) => {
        this.actionError.set(extractApiError(err, 'Impossibile rimuovere il partecipante.'));
        this.mutating.set(false);
      },
    });
  }

  executeDraw(): void {
    if (this.mutating()) return;
    this.mutating.set(true);
    this.actionError.set(null);

    this.api.startDraw(this.adminToken()).subscribe({
      next: (updated) => {
        this.room.set(updated);
        this.confirmDrawOpen.set(false);
        this.mutating.set(false);
      },
      error: (err) => {
        this.confirmDrawOpen.set(false);
        this.actionError.set(extractApiError(err, 'Impossibile avviare il sorteggio.'));
        this.mutating.set(false);
      },
    });
  }

  async copyLink(url: string, key: string): Promise<void> {
    const ok = await this.clipboard.copy(url);
    if (ok) {
      this.flashCopied(key);
    }
  }

  async shareAdminLink(): Promise<void> {
    const r = this.room();
    const res = await this.clipboard.shareOrCopy(
      r ? `Gestione ${r.name} — Babbo Segreto` : 'Gestione Babbo Segreto',
      'Link admin condiviso per gestire la stanza di Babbo Segreto:',
      this.adminFullUrl(),
    );
    if (res === 'copied') {
      this.flashCopied('admin');
    }
  }

  async shareOrCopyParticipant(p: AdminParticipant): Promise<void> {
    const r = this.room();
    const res = await this.clipboard.shareOrCopy(
      `Babbo Segreto — ${r?.name ?? 'Invito'}`,
      `Ciao ${p.displayName}! Ecco il tuo link segreto personale per "${r?.name ?? 'Babbo Segreto'}":`,
      this.participantFullUrl(p),
    );
    if (res === 'copied' || res === 'shared') {
      this.flashCopied(p.id);
    }
  }

  private flashCopied(key: string): void {
    this.copiedKey.set(key);
    setTimeout(() => {
      if (this.copiedKey() === key) {
        this.copiedKey.set(null);
      }
    }, 1700);
  }
}
