import {
  Component,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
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

interface WaitingBubble {
  key: string;
  name: string;
  initials: string;
  isMe: boolean;
  sizeClass: string;
  colorClass: string;
  floatClass: string;
  staggerMs: number;
  floatDelayMs: number;
  offsetClass: string;
}

const OTHER_BUBBLE_COLORS = [
  'bg-dark-amber text-dark-on-amber',
  'bg-dark-tertiary text-dark-on-tertiary',
  'bg-dark-secondary text-dark-on-secondary',
  'bg-dark-primary-container text-dark-on-primary-container',
  'bg-dark-inverse-primary text-dark-inverse-surface',
] as const;

const FLOAT_CLASSES = ['float-a', 'float-b', 'float-c'] as const;
const OFFSET_CLASSES = ['mt-0', 'mt-3', '-mt-1', 'mt-2', '-mt-2'] as const;

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

@Component({
  selector: 'app-participant-page',
  standalone: true,
  imports: [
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
            <div class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-primary shrink-0">
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">redeem</span>
            </div>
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
              aria-label="Crea una nuova stanza"
              class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
            >
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">redeem</span>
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
              <!-- SCREEN 4: SALA D'ATTESA (PLAYFUL & VIBRANT)                  -->
              <!-- ============================================================ -->
              <app-sticky-top-navbar>
                <button
                  type="button"
                  (click)="infoModalOpen.set(true)"
                  aria-label="Guida e informazioni stanza"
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
                  (click)="replayBubblesAndRefresh()"
                  aria-label="Ripeti animazione arrivi e aggiorna"
                  class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
                >
                  <span
                    class="material-symbols-outlined text-title-lg"
                    [class.animate-spin]="refreshing()"
                    aria-hidden="true"
                  >replay</span>
                </button>
              </app-sticky-top-navbar>

              <main class="relative z-10 flex flex-col items-center gap-gutter-xl my-auto py-gutter-sm animate-surface-enter">
                <!-- Airy Headline Block -->
                <section class="flex flex-col items-center text-center gap-gutter-sm">
                  <span
                    role="status"
                    class="inline-flex items-center gap-gutter-sm rounded-full bg-dark-secondary-container text-dark-on-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm"
                  >
                    <span class="w-2 h-2 rounded-full bg-dark-secondary animate-pulse" aria-hidden="true"></span>
                    <span>{{ waitingCountLabel() }}</span>
                  </span>

                  <h1 class="font-display text-display-lg-mobile text-dark-primary text-balance">
                    Ciao {{ v.me.displayName }}, ci sei!
                  </h1>

                  <p class="font-body text-body-md text-dark-on-surface-variant text-pretty max-w-[320px]">
                    {{ waitingMessage() }}
                  </p>
                </section>

                <!-- Vibrant Floating Participant Bubbles Arena -->
                <section
                  aria-label="Partecipanti nella stanza"
                  class="w-full py-gutter-sm flex flex-col items-center gap-gutter-lg"
                >
                  <div class="w-full flex flex-wrap items-center justify-center gap-x-gutter-lg gap-y-gutter-md">
                    @for (b of waitingBubbles(); track b.key) {
                      <div [class]="'relative ' + b.offsetClass">
                        <div
                          [class]="'bubble-pop flex flex-col items-center gap-gutter-xs select-none ' + b.floatClass"
                          [style.animationDelay]="b.staggerMs + 'ms, ' + b.floatDelayMs + 'ms'"
                        >
                          <div
                            [class]="b.sizeClass + ' rounded-full flex items-center justify-center ' + b.colorClass"
                          >
                            <span class="font-headline text-headline-md tracking-tight">{{ b.initials }}</span>
                          </div>
                          <span
                            [class]="b.isMe
                              ? 'bg-dark-surface-container-high rounded-full px-gutter-sm py-gutter-xs font-label text-label-sm text-dark-primary max-w-[110px] truncate'
                              : 'bg-dark-surface-container-high rounded-full px-gutter-sm py-gutter-xs font-label text-label-sm text-dark-on-surface max-w-[110px] truncate'"
                          >
                            {{ b.isMe ? b.name + ' (Tu)' : b.name }}
                          </span>
                        </div>
                      </div>
                    }
                  </div>

                  <!-- Alive Pending Slot / Draw Waiting Orb -->
                  <div class="flex flex-col items-center text-center gap-gutter-sm pt-gutter-xs">
                    <div class="relative flex items-center justify-center">
                      <span
                        class="pending-ring pointer-events-none absolute inset-0 rounded-full bg-dark-primary/35"
                        aria-hidden="true"
                      ></span>
                      <div class="relative w-16 h-16 rounded-full bg-dark-surface-container-high flex items-center justify-center text-dark-primary">
                        <span class="material-symbols-outlined text-title-lg" aria-hidden="true">hourglass_top</span>
                      </div>
                    </div>
                    <span class="font-label text-label-sm text-dark-on-surface-variant">
                      {{ v.room.participantCount < v.room.minParticipants
                        ? 'In attesa di nuovi amici...'
                        : 'In attesa che ' + (v.room.organizerName || "l'organizzatore") + ' avvii il sorteggio...' }}
                    </span>
                    <p class="font-body text-body-md text-dark-on-surface-variant/85 text-pretty max-w-[310px]">
                      Non serve restare qui: puoi chiudere la pagina e riaprire questo link più tardi per controllare.
                    </p>
                  </div>
                </section>

                <!-- Compact Room Details Pills -->
                @if (v.room.organizerName || v.room.eventInfo) {
                  <section class="w-full flex flex-wrap items-center justify-center gap-gutter-sm">
                    @if (v.room.organizerName) {
                      <div class="bg-dark-surface-container-high rounded-full px-gutter-md py-gutter-xs inline-flex items-center gap-gutter-xs">
                        <span class="material-symbols-outlined text-body-md text-dark-amber" aria-hidden="true">stars</span>
                        <span class="font-label text-label-sm text-dark-on-surface-variant">
                          Organizza <strong class="text-dark-on-surface">{{ v.room.organizerName }}</strong>
                        </span>
                      </div>
                    }
                    @if (v.room.eventInfo) {
                      <div class="bg-dark-surface-container-high rounded-full px-gutter-md py-gutter-xs inline-flex items-center gap-gutter-xs">
                        <span class="material-symbols-outlined text-body-md text-dark-secondary" aria-hidden="true">event</span>
                        <span class="font-label text-label-sm text-dark-on-surface">{{ v.room.eventInfo }}</span>
                      </div>
                    }
                  </section>
                }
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
              <!-- SCREEN 5: IL TUO ABBINAMENTO (WEBGL BOOSTER PACK + CARD)     -->
              <!-- ============================================================ -->
              <app-sticky-top-navbar>
                <button
                  type="button"
                  (click)="guideModalOpen.set(true)"
                  aria-label="Guida e informazioni stanza"
                  class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
                >
                  <span class="material-symbols-outlined text-title-lg" aria-hidden="true">redeem</span>
                </button>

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
                          </div>

                          <!-- Reflective Silver Collectible Side-Ribbon (movement-only glare) -->
                          <div class="relative z-10 reflective-silver-strip flex flex-col items-center justify-between gap-gutter-sm py-gutter-lg px-gutter-xs">
                            <span class="relative z-10 material-symbols-outlined text-title-md shrink-0" aria-hidden="true">redeem</span>
                            <span class="relative z-10 vertical-tab-text font-headline text-label-sm tracking-wider whitespace-nowrap">BABBO SEGRETO 2026</span>
                            <span class="relative z-10 vertical-tab-text font-mono text-mono-md font-semibold tabular-nums shrink-0">{{ slotLabel() }}</span>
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

    <!-- Waiting Room Info & Mini Guide Modal -->
    <app-modal-dialog [open]="infoModalOpen()" title="Sala d'Attesa · Guida" (closed)="infoModalOpen.set(false)">
      <p>
        Questo link segreto è personale e ti identifica nella stanza <strong class="text-dark-on-surface">{{ view()?.room?.name }}</strong>.
      </p>
      <p>
        <strong class="text-dark-secondary">1. Attesa libera:</strong> non devi restare collegato su questa pagina — salva questo link e riaprilo più tardi quando vuoi.
      </p>
      <p>
        <strong class="text-dark-amber">2. Estrazione:</strong> appena {{ view()?.room?.organizerName || "l'organizzatore" }} avvia il sorteggio, questo stesso link diventa il tuo pacchetto segreto.
      </p>
      <div class="pt-gutter-xs">
        <a
          routerLink="/"
          (click)="infoModalOpen.set(false)"
          class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-dark-primary hover:underline underline-offset-4"
        >
          <span>Vuoi creare una nuova stanza?</span>
          <span class="material-symbols-outlined text-body-md" aria-hidden="true">arrow_forward</span>
        </a>
      </div>
    </app-modal-dialog>

    <!-- Pairing / Booster / Gift Reveal Guide Modal -->
    <app-modal-dialog [open]="guideModalOpen()" title="Il tuo pacchetto segreto" (closed)="guideModalOpen.set(false)">
      @if (view(); as v) {
        <div class="flex flex-wrap gap-gutter-xs pb-gutter-xs">
          <span class="bg-dark-surface-container-high rounded-full px-gutter-md py-gutter-xs font-label text-label-sm text-dark-on-surface">
            {{ v.room.name }}
          </span>
          @if (v.room.budgetEur) {
            <span class="bg-dark-surface-container-high rounded-full px-gutter-md py-gutter-xs font-mono text-mono-md text-dark-amber tabular-nums">
              €0–{{ v.room.budgetEur }}
            </span>
          }
          @if (v.room.eventInfo) {
            <span class="bg-dark-surface-container-high rounded-full px-gutter-md py-gutter-xs font-label text-label-sm text-dark-secondary">
              {{ v.room.eventInfo }}
            </span>
          }
        </div>
      }
      <p>
        <strong class="text-dark-primary">1. Scarta il pacchetto:</strong> scorri il dito sulla fascia in alto (oppure tocca il pacchetto o il pulsante in basso) per strapparlo.
      </p>
      <p>
        <strong class="text-dark-secondary">2. Card segreta & interattiva:</strong> trascina la card per muoverla e far brillare la fascia argentata. Se qualcuno sta sbirciando, tocca <strong class="text-dark-on-surface">replay</strong> in alto a destra per richiudere il pacchetto.
      </p>
      <p>
        <strong class="text-dark-amber">3. Promemoria:</strong> copia il promemoria del tuo abbinamento con il pulsante in basso.
      </p>
      <div class="pt-gutter-xs">
        <a
          routerLink="/"
          (click)="guideModalOpen.set(false)"
          class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-dark-primary hover:underline underline-offset-4"
        >
          <span>Crea una nuova stanza Babbo Segreto</span>
          <span class="material-symbols-outlined text-body-md" aria-hidden="true">arrow_forward</span>
        </a>
      </div>
    </app-modal-dialog>
  `,
})
export class ParticipantPageComponent implements OnInit, OnDestroy {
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
  readonly memoCopied = signal(false);
  readonly infoModalOpen = signal(false);
  readonly guideModalOpen = signal(false);

  readonly bubbleEpoch = signal(0);

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  readonly canvasClass = computed(() => {
    const status = this.view()?.room.status;
    if (status === 'OPEN') return 'aura-canvas-waiting';
    return 'aura-canvas-reveal';
  });

  readonly slotLabel = computed(() => {
    const slot = this.view()?.me.slotNumber ?? 1;
    return `N.${String(slot).padStart(2, '0')}`;
  });

  readonly waitingCountLabel = computed(() => {
    const room = this.view()?.room;
    if (!room) return '';
    if (room.participantCount < room.minParticipants) {
      return `${room.participantCount} / ${room.minParticipants} dentro`;
    }
    return `${room.participantCount} amici dentro · Pronti!`;
  });

  readonly waitingMessage = computed(() => {
    const room = this.view()?.room;
    if (!room) return '';
    const missing = room.minParticipants - room.participantCount;
    if (missing > 1) {
      return `Mancano ancora ${missing} amici prima di poter avviare il sorteggio.`;
    }
    if (missing === 1) {
      return "Manca solo l'ultimo amico prima di poter avviare il sorteggio.";
    }
    return `Tutti pronti! Appena ${room.organizerName || "l'organizzatore"} avvia il sorteggio, apparirà qui il tuo pacchetto segreto.`;
  });

  readonly waitingBubbles = computed<WaitingBubble[]>(() => {
    const v = this.view();
    if (!v) return [];
    const epoch = this.bubbleEpoch();
    const meName = v.me.displayName;
    const names = v.room.participantNames ?? [];
    const ordered = [
      ...names.filter((n) => n === meName),
      ...names.filter((n) => n !== meName),
    ];

    let otherIdx = 0;
    return ordered.map((name, i) => {
      const isMe = name === meName;
      const colorClass = isMe
        ? 'bg-dark-primary text-dark-on-primary'
        : OTHER_BUBBLE_COLORS[otherIdx++ % OTHER_BUBBLE_COLORS.length];

      return {
        key: `${epoch}-${i}-${name}`,
        name,
        initials: initialsOf(name),
        isMe,
        sizeClass: isMe ? 'w-20 h-20' : i % 3 === 0 ? 'w-[72px] h-[72px]' : 'w-16 h-16',
        colorClass,
        floatClass: FLOAT_CLASSES[i % FLOAT_CLASSES.length],
        staggerMs: Math.min(i * 80, 640),
        floatDelayMs: -(i * 650),
        offsetClass: OFFSET_CLASSES[i % OFFSET_CLASSES.length],
      };
    });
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

  ngOnDestroy(): void {
    this.stopPolling();
  }

  loadView(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getParticipantView(this.participantToken()).subscribe({
      next: (data) => {
        this.view.set(data);
        this.loading.set(false);
        this.syncPolling(data.room.status);
      },
      error: (err) => {
        this.loadError.set(extractApiError(err, 'Impossibile aprire questo link segreto.'));
        this.loading.set(false);
      },
    });
  }

  checkDrawStatus(silent = false): void {
    if (this.refreshing()) return;
    this.refreshing.set(true);
    if (!silent) {
      this.stillWaitingNotice.set(false);
    }
    this.api.getParticipantView(this.participantToken()).subscribe({
      next: (data) => {
        this.view.set(data);
        this.refreshing.set(false);
        this.syncPolling(data.room.status);
        if (!silent && data.room.status === 'OPEN') {
          this.stillWaitingNotice.set(true);
        }
      },
      error: () => {
        this.refreshing.set(false);
      },
    });
  }

  replayBubblesAndRefresh(): void {
    this.bubbleEpoch.update((n) => n + 1);
    this.checkDrawStatus(true);
  }

  triggerRip(): void {
    this.boosterPack?.triggerRip();
  }

  replayPack(): void {
    this.packRipping.set(false);
    this.packUncovered.set(false);
    this.boosterPack?.reset();
    this.cardDeck?.reset();
  }

  onPackRipStart(): void {
    this.packRipping.set(true);
  }

  onPackUncovered(): void {
    this.packUncovered.set(true);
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

    const ok = await this.clipboard.copy(lines.join('\n'));
    if (ok) {
      this.memoCopied.set(true);
      setTimeout(() => this.memoCopied.set(false), 2000);
    }
  }

  private syncPolling(status: string): void {
    if (status === 'OPEN') {
      if (this.pollTimer === null && typeof window !== 'undefined') {
        this.pollTimer = setInterval(() => {
          if (!document.hidden && !this.refreshing()) {
            this.checkDrawStatus(true);
          }
        }, 15000);
      }
    } else {
      this.stopPolling();
    }
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
