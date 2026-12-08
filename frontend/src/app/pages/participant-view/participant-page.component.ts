import { Component, OnInit, ViewChild, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  extractApiError,
  ParticipantViewResponse,
  SecretSantaApiService,
} from '../../api/secret-santa-api.service';
import { ClipboardService } from '../../shared/clipboard.service';
import { BoosterPackWebglComponent } from '../../shared/components/booster-pack-webgl.component';
import { InteractiveCardDeckComponent } from '../../shared/components/interactive-card-deck.component';
import { ModalDialogComponent } from '../../shared/components/modal-dialog.component';
import { MonogramAvatarComponent } from '../../shared/components/monogram-avatar.component';
import { StickyBottomDockComponent } from '../../shared/components/sticky-bottom-dock.component';
import { StickyTopNavbarComponent } from '../../shared/components/sticky-top-navbar.component';

@Component({
  selector: 'app-participant-page',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    MonogramAvatarComponent,
    ModalDialogComponent,
    BoosterPackWebglComponent,
    InteractiveCardDeckComponent,
    StickyBottomDockComponent,
    StickyTopNavbarComponent,
  ],
  template: `
    <div class="min-h-screen flex justify-center bg-dark-surface">
      <div
        [class]="'relative w-full max-w-[390px] min-h-screen bg-transparent flex flex-col justify-between px-page-margin py-0 gap-gutter-lg overflow-x-clip ' + canvasClass()"
      >
        <div class="aura-stage" aria-hidden="true"></div>

        @if (loading()) {
          <app-sticky-top-navbar>
            <a
              routerLink="/"
              aria-label="Torna alla home"
              class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
            >
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">arrow_back</span>
            </a>
            <div class="inline-flex items-center gap-gutter-sm rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-sm">
              <span class="material-symbols-outlined text-label-lg text-dark-tertiary" aria-hidden="true">lock</span>
              <span class="font-label text-label-sm text-dark-on-surface">Link segreto</span>
            </div>
            <div class="w-11 h-11 shrink-0"></div>
          </app-sticky-top-navbar>

          <main class="relative z-10 flex flex-col items-center justify-center gap-gutter-md my-auto py-section pb-gutter-lg">
            <div class="w-12 h-12 rounded-full border-2 border-dark-primary border-t-transparent animate-spin"></div>
            <p class="font-body text-body-md text-dark-on-surface-variant">Apertura busta segreta...</p>
          </main>
        } @else if (loadError()) {
          <app-sticky-top-navbar>
            <a
              routerLink="/"
              aria-label="Torna alla home"
              class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
            >
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">arrow_back</span>
            </a>
            <div class="inline-flex items-center gap-gutter-sm rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-sm">
              <span class="material-symbols-outlined text-label-lg text-dark-error" aria-hidden="true">link_off</span>
              <span class="font-label text-label-sm text-dark-on-surface">Link non valido</span>
            </div>
            <div class="w-11 h-11 shrink-0"></div>
          </app-sticky-top-navbar>

          <main class="relative z-10 flex flex-col items-center text-center gap-gutter-md my-auto py-section pb-gutter-lg">
            <span class="material-symbols-outlined text-display-lg text-dark-error" aria-hidden="true">link_off</span>
            <h1 class="font-display text-headline-lg-mobile text-dark-on-surface">Link non valido</h1>
            <p class="font-body text-body-md text-dark-on-surface-variant">{{ loadError() }}</p>
            <a
              routerLink="/"
              class="inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg"
            >
              <span>Crea la tua stanza</span>
            </a>
          </main>
        } @else {
          @if (view(); as v) {
            @if (v.room.status === 'OPEN') {
              <!-- ============================================================ -->
              <!-- SCREEN 4: SALA D'ATTESA (BEFORE DRAW)                        -->
              <!-- ============================================================ -->
              <app-sticky-top-navbar>
                <button
                  type="button"
                  (click)="infoModalOpen.set(true)"
                  aria-label="Informazioni stanza"
                  class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
                >
                  <span class="material-symbols-outlined text-title-lg" aria-hidden="true">redeem</span>
                </button>

                <div class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-sm min-w-0">
                  <span class="material-symbols-outlined text-label-lg text-dark-amber shrink-0" aria-hidden="true">euro</span>
                  <span class="font-label text-label-sm text-dark-on-surface truncate">
                    {{ v.room.budgetEur ? v.room.name + ' · 0–' + v.room.budgetEur : v.room.name }}
                  </span>
                </div>

                <button
                  type="button"
                  (click)="rulesModalOpen.set(true)"
                  aria-label="Regole del sorteggio"
                  class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
                >
                  <span class="material-symbols-outlined text-title-lg" aria-hidden="true">help</span>
                </button>
              </app-sticky-top-navbar>

              <main class="relative z-10 flex flex-col gap-gutter-lg animate-surface-enter">
                <!-- Hero Invitation -->
                <section class="flex flex-col items-center text-center gap-gutter-md">
                  <div class="w-36 h-36 rounded-xl overflow-hidden bg-dark-surface-container-low">
                    <img
                      src="/assets/images/mystery-envelope.jpg"
                      alt="Busta 3D iridescente per il tuo invito"
                      class="w-full h-full object-cover"
                    >
                  </div>

                  <div class="flex flex-col gap-gutter-sm">
                    <span
                      role="status"
                      class="self-center inline-flex items-center gap-gutter-xs rounded-full bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm"
                    >
                      <span>Link personale verificato</span>
                    </span>

                    <h1 class="font-display text-display-lg-mobile text-dark-primary text-balance">
                      Ciao {{ v.me.displayName }}, sei dentro!
                    </h1>

                    <p class="font-body text-body-md text-dark-on-surface-variant text-pretty">
                      Hai confermato la tua partecipazione! Appena {{ v.room.organizerName || "l'organizzatore" }} avvierà il sorteggio, troverai qui il tuo abbinamento segreto.
                    </p>
                  </div>
                </section>

                <!-- Room Summary Card -->
                <section class="rounded-xl bg-dark-surface-container/90 p-gutter-lg flex flex-col gap-gutter-md">
                  <div class="flex items-center justify-between gap-gutter-sm">
                    <span class="font-label text-label-lg text-dark-on-surface">Dettagli stanza</span>
                    @if (v.room.budgetEur) {
                      <span class="font-mono text-mono-md text-dark-amber tabular-nums">
                        Budget €0–{{ v.room.budgetEur }}
                      </span>
                    }
                  </div>

                  <div class="grid grid-cols-2 gap-gutter-md">
                    <div class="rounded-lg bg-dark-surface-container-high p-gutter-md flex flex-col gap-gutter-xs">
                      <span class="font-label text-label-sm text-dark-on-surface-variant">Organizzatore</span>
                      <span class="font-title text-title-md text-dark-on-surface truncate">
                        {{ v.room.organizerName || 'Admin stanza' }}
                      </span>
                    </div>
                    <div class="rounded-lg bg-dark-surface-container-high p-gutter-md flex flex-col gap-gutter-xs">
                      <span class="font-label text-label-sm text-dark-on-surface-variant">Scambio regali</span>
                      <span class="font-title text-title-md text-dark-on-surface truncate">
                        {{ v.room.eventInfo || 'Da definire' }}
                      </span>
                    </div>
                  </div>

                  <div class="flex flex-col gap-gutter-sm pt-gutter-xs">
                    <div class="flex items-center justify-between gap-gutter-sm">
                      <span class="font-label text-label-sm text-dark-on-surface-variant">Partecipanti nella stanza</span>
                      <span
                        role="status"
                        class="inline-flex items-center justify-center rounded-full bg-dark-primary text-dark-on-primary px-gutter-sm py-gutter-xs font-mono text-mono-md tabular-nums"
                      >
                        {{ v.room.participantCount }}
                      </span>
                    </div>

                    <div class="flex flex-wrap gap-gutter-sm">
                      @for (name of v.room.participantNames; track $index) {
                        @if (name === v.me.displayName) {
                          <span class="inline-flex items-center rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-xs font-label text-label-sm text-dark-primary">
                            {{ name }} (Tu)
                          </span>
                        } @else {
                          <span class="inline-flex items-center rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-xs font-label text-label-sm text-dark-on-surface">
                            {{ name }}
                          </span>
                        }
                      }
                    </div>
                  </div>
                </section>

                <!-- Room Waiting Status -->
                <div class="rounded-lg bg-dark-surface-container-high/90 px-gutter-md py-gutter-sm flex items-center gap-gutter-sm">
                  <span class="material-symbols-outlined text-title-md text-dark-secondary shrink-0" aria-hidden="true">hourglass_top</span>
                  <span class="font-body text-body-md text-dark-on-surface-variant">
                    {{ waitingMessage() }}
                  </span>
                </div>

                <!-- Optional Gift Hint Editor -->
                <section class="w-full rounded-xl bg-dark-surface-container/90 p-gutter-md flex flex-col gap-gutter-sm">
                  <div class="flex items-center justify-between gap-gutter-sm">
                    <span class="font-label text-label-lg text-dark-secondary">Il tuo indizio regalo</span>
                    @if (hintSaved()) {
                      <span class="font-label text-label-sm text-dark-secondary">Salvato ✓</span>
                    }
                  </div>
                  <p class="font-body text-body-md text-dark-on-surface-variant">
                    Lascia un'idea per chi ti pescherà: lo vedrà solo il tuo Babbo Segreto.
                  </p>
                  <textarea
                    rows="2"
                    maxlength="500"
                    [ngModel]="hintDraft()"
                    (ngModelChange)="hintDraft.set($event)"
                    placeholder="Es. Vinili jazz, matcha cerimoniale, libri di architettura..."
                    class="w-full rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant px-gutter-md py-gutter-sm font-body text-body-md focus:outline-none focus:ring-1 focus:ring-dark-primary"
                  ></textarea>
                  @if (hintError()) {
                    <p class="font-label text-label-sm text-dark-error">{{ hintError() }}</p>
                  }
                  <button
                    type="button"
                    [disabled]="savingHint()"
                    (click)="saveHint()"
                    class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-surface-bright text-dark-on-surface px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-dark-surface-container-highest transition-colors disabled:opacity-60"
                  >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit_note</span>
                    <span>{{ savingHint() ? 'Salvataggio...' : 'Salva indizio' }}</span>
                  </button>
                </section>
              </main>

              <!-- Bottom Action Dock -->
              <app-sticky-bottom-dock>
                @if (stillWaitingNotice()) {
                  <div class="rounded-lg bg-dark-surface-container-high text-dark-on-surface px-gutter-md py-gutter-sm flex items-center gap-gutter-sm">
                    <span class="material-symbols-outlined text-title-lg text-dark-primary shrink-0" aria-hidden="true">schedule</span>
                    <span class="font-label text-label-sm">
                      Sorteggio non ancora avviato: salva questo link e riprova più tardi!
                    </span>
                  </div>
                }

                <button
                  type="button"
                  [disabled]="refreshing()"
                  (click)="checkDrawStatus()"
                  class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg transition-transform duration-state-change ease-state-change hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
                >
                  <span class="material-symbols-outlined text-title-md" aria-hidden="true">refresh</span>
                  <span>{{ refreshing() ? 'Controllo in corso...' : 'Controlla il sorteggio' }}</span>
                </button>
              </app-sticky-bottom-dock>
            } @else {
              <!-- ============================================================ -->
              <!-- SCREEN 5: IL TUO ABBINAMENTO (WEBGL BOOSTER PACK)            -->
              <!-- ============================================================ -->
              <app-sticky-top-navbar>
                <a
                  routerLink="/"
                  aria-label="Torna alla home"
                  class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
                >
                  <span class="material-symbols-outlined text-title-lg" aria-hidden="true">arrow_back</span>
                </a>

                <div class="inline-flex items-center gap-gutter-sm rounded-full bg-dark-surface-container-high px-gutter-md py-gutter-sm min-w-0">
                  <span class="material-symbols-outlined text-label-lg text-dark-tertiary shrink-0" aria-hidden="true">lock</span>
                  <span class="font-label text-label-sm text-dark-on-surface truncate">
                    {{ v.room.name }} · {{ v.me.displayName }}
                  </span>
                </div>

                <button
                  type="button"
                  (click)="replayPack()"
                  aria-label="Richiudi pacchetto"
                  class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
                >
                  <span class="material-symbols-outlined text-title-lg" aria-hidden="true">replay</span>
                </button>
              </app-sticky-top-navbar>

              <!-- Main Interactive Booster Stage -->
              <main class="flex flex-col items-center justify-center gap-gutter-lg my-auto relative z-10">
                <div class="relative w-full min-h-[450px] flex items-center justify-center">

                  <!-- 1. UNDERNEATH: Collectible Recipient Card (Uncovered after rip) -->
                  @if (v.assignment; as recipient) {
                    <div
                      [class]="packUncovered()
                        ? 'relative z-20 w-full opacity-100 scale-100 translate-y-0 transition-all duration-card-flip ease-card-flip'
                        : 'w-full opacity-0 scale-95 translate-y-4 pointer-events-none transition-all duration-card-flip ease-card-flip'"
                    >
                      <div class="text-center flex flex-col gap-gutter-xs mb-gutter-md">
                        <span class="font-label text-label-sm text-dark-secondary">Il tuo abbinamento segreto</span>
                        <h1 class="font-display text-display-md-mobile text-dark-primary text-balance">
                          Devi fare un regalo a
                        </h1>
                      </div>

                      <app-interactive-card-deck #cardDeck [active]="packUncovered()">
                        <article class="relative w-full rounded-xl bg-dark-surface-container overflow-hidden grid grid-cols-[1fr_48px]">
                          <div class="p-gutter-lg flex flex-col gap-gutter-md min-w-0">
                            <div class="flex items-center justify-between gap-gutter-sm flex-wrap">
                              <span role="status" class="inline-flex items-center rounded-full bg-dark-tertiary-container text-dark-on-tertiary-container px-gutter-md py-gutter-xs font-label text-label-sm">
                                Solo per te
                              </span>
                              @if (v.room.budgetEur) {
                                <span class="font-mono text-mono-md text-dark-amber tabular-nums">
                                  Budget €0–{{ v.room.budgetEur }}
                                </span>
                              }
                            </div>

                            <div class="flex flex-col items-center text-center gap-gutter-md py-gutter-sm">
                              <app-monogram-avatar [name]="recipient.displayName" />

                              <div class="flex flex-col gap-gutter-xs">
                                <h2 class="font-display text-display-lg-mobile text-dark-primary text-balance break-words">
                                  {{ recipient.displayName }}
                                </h2>
                                @if (v.room.eventInfo) {
                                  <p class="font-body text-body-md text-dark-on-surface-variant">
                                    Consegna: {{ v.room.eventInfo }}
                                  </p>
                                }
                              </div>
                            </div>

                            @if (recipient.giftHint) {
                              <div class="rounded-lg bg-dark-surface-container-high p-gutter-md flex flex-col gap-gutter-xs">
                                <span class="font-label text-label-sm text-dark-secondary">Indizio regalo</span>
                                <p class="font-body text-body-md text-dark-on-surface text-pretty">
                                  {{ recipient.giftHint }}
                                </p>
                              </div>
                            }
                          </div>

                          <!-- Vertical Side-Ribbon -->
                          <div class="bg-dark-primary text-dark-on-primary flex flex-col items-center justify-between py-gutter-lg px-gutter-xs">
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">redeem</span>
                            <span class="vertical-tab-text font-headline text-label-sm tracking-wider">BABBO SEGRETO 2026</span>
                            <span class="font-mono text-mono-md tabular-nums">{{ slotLabel() }}</span>
                          </div>
                        </article>
                      </app-interactive-card-deck>
                    </div>
                  }

                  <!-- 2. ON TOP: WebGL2 Silver Holographic Foil Booster Pack -->
                  <div class="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
                    <div [class]="packUncovered() ? 'pointer-events-none' : 'pointer-events-auto'">
                      <app-booster-pack-webgl
                        #boosterPack
                        [slotNumber]="v.me.slotNumber"
                        (ripStart)="onPackRipStart()"
                        (uncovered)="onPackUncovered()"
                      />
                    </div>
                  </div>

                </div>

                <!-- Prompt Caption Below Pack -->
                <p class="font-body text-body-md text-dark-on-surface-variant text-center transition-opacity duration-state-change">
                  {{ packCaption() }}
                </p>

                @if (packUncovered() && hintEditorOpen()) {
                  <section class="w-full rounded-xl bg-dark-surface-container p-gutter-md flex flex-col gap-gutter-sm">
                    <div class="flex items-center justify-between gap-gutter-sm">
                      <span class="font-label text-label-lg text-dark-secondary">Il tuo indizio regalo</span>
                      @if (hintSaved()) {
                        <span class="font-label text-label-sm text-dark-secondary">Salvato ✓</span>
                      }
                    </div>
                    <textarea
                      rows="2"
                      maxlength="500"
                      [ngModel]="hintDraft()"
                      (ngModelChange)="hintDraft.set($event)"
                      placeholder="Scrivi cosa ti piacerebbe ricevere..."
                      class="w-full rounded-md border-0 bg-dark-surface-container-high text-dark-on-surface placeholder:text-dark-on-surface-variant px-gutter-md py-gutter-sm font-body text-body-md focus:outline-none focus:ring-1 focus:ring-dark-primary"
                    ></textarea>
                    <button
                      type="button"
                      [disabled]="savingHint()"
                      (click)="saveHint()"
                      class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-surface-bright text-dark-on-surface px-gutter-lg py-gutter-sm font-label text-label-lg"
                    >
                      <span>{{ savingHint() ? 'Salvataggio...' : 'Salva indizio' }}</span>
                    </button>
                  </section>
                } @else if (packUncovered()) {
                  <button
                    type="button"
                    (click)="hintEditorOpen.set(true)"
                    class="font-label text-label-sm text-dark-on-surface-variant underline underline-offset-4 hover:text-dark-primary transition-colors"
                  >
                    Modifica il tuo indizio regalo
                  </button>
                }
              </main>

              <!-- Bottom Action Row -->
              <app-sticky-bottom-dock>
                @if (!packUncovered()) {
                  <button
                    type="button"
                    (click)="triggerRip()"
                    class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg transition-transform duration-state-change ease-state-change hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <span>Scarta il pacchetto</span>
                  </button>
                } @else {
                  <button
                    type="button"
                    (click)="saveMemo()"
                    class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg transition-transform duration-state-change ease-state-change hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <span>{{ memoCopied() ? 'Promemoria salvato ✓' : 'Salva promemoria' }}</span>
                  </button>
                }
              </app-sticky-bottom-dock>
            }
          }
        }
      </div>
    </div>

    <app-modal-dialog [open]="infoModalOpen()" title="La tua stanza" (closed)="infoModalOpen.set(false)">
      <p>
        Questo link segreto è personale e identifica solo te nella stanza <strong class="text-dark-on-surface">{{ view()?.room?.name }}</strong>.
      </p>
      <p>
        Non condividerlo con altri partecipanti: quando il sorteggio parte, questo stesso link diventerà il tuo pacchetto segreto.
      </p>
    </app-modal-dialog>

    <app-modal-dialog [open]="rulesModalOpen()" title="Regole del sorteggio" (closed)="rulesModalOpen.set(false)">
      <p><strong class="text-dark-on-surface">1. Attesa:</strong> puoi aggiungere il tuo indizio regalo mentre l'organizzatore completa la lista.</p>
      <p><strong class="text-dark-on-surface">2. Estrazione:</strong> con almeno 3 partecipanti il sorteggio abbina tutti in modo casuale e senza auto-abbinamenti.</p>
      <p><strong class="text-dark-on-surface">3. Segretezza:</strong> nessuno conosce chi hai pescato tranne te.</p>
    </app-modal-dialog>
  `,
})
export class ParticipantPageComponent implements OnInit {
  private readonly api = inject(SecretSantaApiService);
  private readonly clipboard = inject(ClipboardService);

  readonly participantToken = input.required<string>();

  @ViewChild('boosterPack') private boosterPack?: BoosterPackWebglComponent;
  @ViewChild('cardDeck') private cardDeck?: InteractiveCardDeckComponent;

  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly view = signal<ParticipantViewResponse | null>(null);
  readonly stillWaitingNotice = signal(false);

  readonly packRipping = signal(false);
  readonly packUncovered = signal(false);
  readonly hintDraft = signal('');
  readonly savingHint = signal(false);
  readonly hintSaved = signal(false);
  readonly hintError = signal<string | null>(null);
  readonly hintEditorOpen = signal(false);
  readonly memoCopied = signal(false);
  readonly infoModalOpen = signal(false);
  readonly rulesModalOpen = signal(false);

  readonly canvasClass = computed(() => {
    const status = this.view()?.room.status;
    if (status === 'OPEN') return 'aura-canvas-waiting';
    return 'aura-canvas-reveal';
  });

  readonly slotLabel = computed(() => {
    const slot = this.view()?.me.slotNumber ?? 1;
    return `N.${String(slot).padStart(2, '0')}`;
  });

  readonly waitingMessage = computed(() => {
    const room = this.view()?.room;
    if (!room) return '';
    const missing = room.minParticipants - room.participantCount;
    if (missing > 1) {
      return `Mancano ancora ${missing} persone per poter avviare il sorteggio.`;
    }
    if (missing === 1) {
      return 'Manca solo 1 persona prima di poter avviare il sorteggio.';
    }
    return `Tutto pronto (${room.participantCount} partecipanti): l'organizzatore può avviare il sorteggio.`;
  });

  readonly packCaption = computed(() => {
    if (this.packUncovered()) {
      return 'Trascina la card · Solo tu puoi vedere questo abbinamento.';
    }
    if (this.packRipping()) {
      return 'Apertura in corso...';
    }
    return 'Scorri in alto o tocca per scartare · *cric cric*';
  });

  ngOnInit(): void {
    this.loadView();
  }

  loadView(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getParticipantView(this.participantToken()).subscribe({
      next: (data) => {
        this.view.set(data);
        this.hintDraft.set(data.me.giftHint ?? '');
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(extractApiError(err, 'Impossibile aprire questo link segreto.'));
        this.loading.set(false);
      },
    });
  }

  checkDrawStatus(): void {
    if (this.refreshing()) return;
    this.refreshing.set(true);
    this.stillWaitingNotice.set(false);
    this.api.getParticipantView(this.participantToken()).subscribe({
      next: (data) => {
        this.view.set(data);
        this.refreshing.set(false);
        if (data.room.status === 'OPEN') {
          this.stillWaitingNotice.set(true);
        }
      },
      error: () => {
        this.refreshing.set(false);
      },
    });
  }

  triggerRip(): void {
    this.boosterPack?.triggerRip();
  }

  replayPack(): void {
    this.packRipping.set(false);
    this.packUncovered.set(false);
    this.hintEditorOpen.set(false);
    this.boosterPack?.reset();
    this.cardDeck?.reset();
  }

  onPackRipStart(): void {
    this.packRipping.set(true);
  }

  onPackUncovered(): void {
    this.packUncovered.set(true);
  }

  saveHint(): void {
    if (this.savingHint()) return;
    this.savingHint.set(true);
    this.hintError.set(null);

    this.api
      .updateGiftHint(this.participantToken(), { giftHint: this.hintDraft().trim() })
      .subscribe({
        next: (resp) => {
          this.hintDraft.set(resp.giftHint);
          this.view.update((v) =>
            v ? { ...v, me: { ...v.me, giftHint: resp.giftHint } } : v,
          );
          this.savingHint.set(false);
          this.hintSaved.set(true);
          setTimeout(() => this.hintSaved.set(false), 1800);
        },
        error: (err) => {
          this.savingHint.set(false);
          this.hintError.set(extractApiError(err, 'Impossibile salvare l’indizio.'));
        },
      });
  }

  async saveMemo(): Promise<void> {
    const v = this.view();
    if (!v?.assignment) return;

    const lines = [
      `🎁 Babbo Segreto — ${v.room.name}`,
      `Devi fare un regalo a: ${v.assignment.displayName}`,
    ];
    if (v.room.budgetEur) {
      lines.push(`Budget: €0–${v.room.budgetEur}`);
    }
    if (v.room.eventInfo) {
      lines.push(`Consegna: ${v.room.eventInfo}`);
    }
    if (v.assignment.giftHint) {
      lines.push(`Indizio: ${v.assignment.giftHint}`);
    }

    const ok = await this.clipboard.copy(lines.join('\n'));
    if (ok) {
      this.memoCopied.set(true);
      setTimeout(() => this.memoCopied.set(false), 2000);
    }
  }
}
