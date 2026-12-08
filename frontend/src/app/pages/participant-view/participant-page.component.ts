import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  extractApiError,
  ParticipantViewResponse,
  SecretSantaApiService,
} from '../../api/secret-santa-api.service';
import { ClipboardService } from '../../shared/clipboard.service';
import { MonogramAvatarComponent } from '../../shared/components/monogram-avatar.component';

@Component({
  selector: 'app-participant-page',
  standalone: true,
  imports: [FormsModule, RouterLink, MonogramAvatarComponent],
  template: `
    <div class="min-h-screen flex justify-center bg-dark-surface">
      <div class="w-full max-w-[390px] min-h-screen bg-dark-surface aura-canvas-reveal flex flex-col justify-between px-page-margin py-gutter-lg gap-gutter-lg">

        <!-- Top Floating Bar -->
        <header class="flex items-center justify-between gap-gutter-sm">
          <a
            routerLink="/"
            aria-label="Torna alla home"
            class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
          >
            <span class="material-symbols-outlined text-title-lg" aria-hidden="true">arrow_back</span>
          </a>

          @if (view(); as v) {
            <div class="inline-flex items-center gap-gutter-sm rounded-full bg-dark-surface-container-high border border-dark-outline-variant px-gutter-md py-gutter-sm min-w-0">
              <span class="material-symbols-outlined text-label-lg text-dark-tertiary shrink-0" aria-hidden="true">lock</span>
              <span class="font-label text-label-sm text-dark-on-surface truncate">
                {{ v.room.name }} · {{ v.me.displayName }}
              </span>
            </div>
          } @else {
            <div class="inline-flex items-center gap-gutter-sm rounded-full bg-dark-surface-container-high border border-dark-outline-variant px-gutter-md py-gutter-sm">
              <span class="material-symbols-outlined text-label-lg text-dark-tertiary" aria-hidden="true">lock</span>
              <span class="font-label text-label-sm text-dark-on-surface">Link segreto</span>
            </div>
          }

          @if (view()?.room?.status === 'DRAWN') {
            <button
              type="button"
              (click)="toggleReveal()"
              aria-label="Nascondi o mostra abbinamento"
              class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
            >
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">
                {{ revealed() ? 'visibility_off' : 'visibility' }}
              </span>
            </button>
          } @else {
            <button
              type="button"
              (click)="loadView()"
              aria-label="Aggiorna stato stanza"
              class="inline-flex items-center justify-center w-11 h-11 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant transition-transform duration-state-change ease-state-change hover:bg-dark-surface-bright active:scale-95 shrink-0"
            >
              <span class="material-symbols-outlined text-title-lg" aria-hidden="true">refresh</span>
            </button>
          }
        </header>

        @if (loading()) {
          <main class="flex flex-col items-center justify-center gap-gutter-md my-auto py-section">
            <div class="w-12 h-12 rounded-full border-2 border-dark-primary border-t-transparent animate-spin"></div>
            <p class="font-body text-body-md text-dark-on-surface-variant">Apertura busta segreta...</p>
          </main>
        } @else if (loadError()) {
          <main class="flex flex-col items-center text-center gap-gutter-md my-auto py-section">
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
          <main class="flex flex-col items-center gap-gutter-lg my-auto animate-surface-enter">
            <div class="text-center flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-dark-primary">
                {{ v.room.status === 'DRAWN' ? 'Il tuo abbinamento segreto' : 'Sala d’attesa · ' + v.room.participantCount + ' partecipanti' }}
              </span>
              <h1 class="font-display text-display-md-mobile text-dark-on-surface text-balance">
                @if (v.room.status === 'OPEN') {
                  Sorteggio non ancora avviato
                } @else if (revealed()) {
                  Devi fare un regalo a
                } @else {
                  Il sorteggio è pronto!
                }
              </h1>
            </div>

            <!-- Stacked Card Deck Wrapper -->
            <div class="relative w-full pb-gutter-md pr-gutter-sm">
              <div class="absolute inset-0 translate-x-2 translate-y-2 rounded-xl bg-dark-amber-container border border-dark-outline-variant opacity-80" aria-hidden="true"></div>
              <div class="absolute inset-0 translate-x-1 translate-y-1 rounded-xl bg-dark-secondary-container border border-dark-outline-variant opacity-90" aria-hidden="true"></div>

              <!-- Front Collectible Card -->
              <article class="relative w-full rounded-xl bg-dark-surface-container border border-dark-outline-variant overflow-hidden grid grid-cols-[1fr_48px]">
                @if (v.room.status === 'DRAWN' && revealed() && v.assignment; as recipient) {
                  <!-- Revealed State -->
                  <div
                    role="button"
                    tabindex="0"
                    (click)="toggleReveal()"
                    (keydown.enter)="toggleReveal()"
                    (keydown.space)="onSpaceToggle($event)"
                    class="p-gutter-lg flex flex-col gap-gutter-md cursor-pointer focus:outline-none"
                  >
                    <div class="flex items-center justify-between gap-gutter-sm">
                      <span role="status" class="inline-flex items-center rounded-full bg-dark-tertiary-container text-dark-on-tertiary-container px-gutter-md py-gutter-xs font-label text-label-sm">
                        Solo per te
                      </span>
                      @if (v.room.budgetEur) {
                        <span class="font-mono text-mono-md text-dark-amber tabular-nums">
                          €{{ v.room.budgetEur }} max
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

                    <div class="border-t border-dark-outline-variant pt-gutter-md flex flex-col gap-gutter-xs">
                      <span class="font-label text-label-sm text-dark-secondary">Indizio regalo</span>
                      <p class="font-body text-body-md text-dark-on-surface text-pretty">
                        {{ recipient.giftHint ? recipient.giftHint : 'Nessun indizio lasciato: sorprendilo tu!' }}
                      </p>
                    </div>
                  </div>
                } @else {
                  <!-- Sealed / Waiting State -->
                  <div
                    [attr.role]="v.room.status === 'DRAWN' ? 'button' : null"
                    [attr.tabindex]="v.room.status === 'DRAWN' ? 0 : null"
                    (click)="v.room.status === 'DRAWN' ? toggleReveal() : null"
                    (keydown.enter)="v.room.status === 'DRAWN' ? toggleReveal() : null"
                    (keydown.space)="v.room.status === 'DRAWN' ? onSpaceToggle($event) : null"
                    [class]="v.room.status === 'DRAWN'
                      ? 'p-gutter-lg flex flex-col items-center justify-center text-center gap-gutter-md min-h-[360px] cursor-pointer focus:outline-none'
                      : 'p-gutter-lg flex flex-col items-center justify-center text-center gap-gutter-md min-h-[320px]'"
                  >
                    <div class="w-40 h-40 rounded-xl overflow-hidden border border-dark-outline-variant bg-dark-surface-container-low">
                      <img
                        src="/assets/images/mystery-envelope.jpg"
                        alt="Busta segreta sigillata"
                        class="w-full h-full object-cover"
                      >
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                      <h2 class="font-headline text-headline-lg-mobile text-dark-primary">
                        Busta sigillata
                      </h2>
                      <p class="font-body text-body-md text-dark-on-surface-variant text-pretty">
                        @if (v.room.status === 'DRAWN') {
                          Tocca per scoprire a chi dovrai fare il regalo quest'anno.
                        } @else {
                          Sei nella stanza! Appena l'organizzatore avvia il sorteggio scoprirai qui il tuo abbinamento.
                        }
                      </p>
                    </div>
                    @if (v.room.status === 'DRAWN') {
                      <span class="inline-flex items-center gap-gutter-xs rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-gutter-xs font-label text-label-sm">
                        <span class="material-symbols-outlined text-body-md" aria-hidden="true">touch_app</span>
                        <span>Scopri chi hai pescato</span>
                      </span>
                    }
                  </div>
                }

                <!-- Vertical Side-Ribbon -->
                <div class="bg-dark-primary text-dark-on-primary flex flex-col items-center justify-between py-gutter-lg px-gutter-xs">
                  <span class="material-symbols-outlined text-title-md" aria-hidden="true">redeem</span>
                  <span class="vertical-tab-text font-headline text-label-sm tracking-wider">BABBO SEGRETO 2026</span>
                  <span class="font-mono text-mono-md tabular-nums">{{ slotLabel() }}</span>
                </div>
              </article>
            </div>

            @if (v.room.status === 'DRAWN') {
              <p class="font-body text-body-md text-dark-on-surface-variant text-center">
                Tocca l'occhio in alto o la card per coprire lo schermo se qualcuno sta sbirciando.
              </p>
            }

            <!-- Participant's own Gift Hint Editor -->
            @if (v.room.status === 'OPEN' || hintEditorOpen()) {
              <section class="w-full rounded-xl bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                <div class="flex items-center justify-between gap-gutter-sm">
                  <span class="font-label text-label-lg text-dark-secondary">Il tuo indizio regalo</span>
                  @if (hintSaved()) {
                    <span class="font-label text-label-sm text-dark-secondary">Salvato ✓</span>
                  }
                </div>
                <p class="font-body text-body-md text-dark-on-surface-variant">
                  Scrivi cosa ti piace o cosa vorresti ricevere: lo vedrà solo chi ti ha pescato.
                </p>
                <textarea
                  rows="3"
                  maxlength="500"
                  [ngModel]="hintDraft()"
                  (ngModelChange)="hintDraft.set($event)"
                  placeholder="Es. Vinili jazz, matcha cerimoniale, libri di architettura..."
                  class="w-full rounded-md bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface placeholder:text-dark-on-surface-variant px-gutter-md py-gutter-sm font-body text-body-md focus:outline-none focus:border-dark-primary focus:ring-1 focus:ring-dark-primary"
                ></textarea>
                @if (hintError()) {
                  <p class="font-label text-label-sm text-dark-error">{{ hintError() }}</p>
                }
                <button
                  type="button"
                  [disabled]="savingHint()"
                  (click)="saveHint()"
                  class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-surface-bright border border-dark-outline-variant text-dark-on-surface px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-dark-surface-container-highest transition-colors disabled:opacity-60"
                >
                  <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit_note</span>
                  <span>{{ savingHint() ? 'Salvataggio...' : 'Salva indizio' }}</span>
                </button>
              </section>
            } @else {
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
          <footer class="flex flex-col gap-gutter-sm pt-gutter-sm">
            @if (v.room.status === 'DRAWN' && v.assignment) {
              <button
                type="button"
                (click)="saveMemo()"
                class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-inverse-surface text-dark-inverse-on-surface px-gutter-lg py-gutter-md font-label text-label-lg transition-transform duration-state-change ease-state-change hover:scale-[1.02] active:scale-[0.98]"
              >
                <span>{{ memoCopied() ? 'Promemoria copiato ✓' : 'Salva promemoria' }}</span>
              </button>
            } @else {
              <button
                type="button"
                (click)="loadView()"
                class="w-full inline-flex items-center justify-center gap-gutter-sm rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface px-gutter-lg py-gutter-md font-label text-label-lg hover:bg-dark-surface-bright transition-colors"
              >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">refresh</span>
                <span>Aggiorna stato sorteggio</span>
              </button>
            }
          </footer>
          }
        }

      </div>
    </div>
  `,
})
export class ParticipantPageComponent implements OnInit {
  private readonly api = inject(SecretSantaApiService);
  private readonly clipboard = inject(ClipboardService);

  readonly participantToken = input.required<string>();

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly view = signal<ParticipantViewResponse | null>(null);
  readonly revealed = signal(false);
  readonly hintDraft = signal('');
  readonly savingHint = signal(false);
  readonly hintSaved = signal(false);
  readonly hintError = signal<string | null>(null);
  readonly hintEditorOpen = signal(false);
  readonly memoCopied = signal(false);

  readonly slotLabel = computed(() => {
    const slot = this.view()?.me.slotNumber ?? 1;
    return `N.${String(slot).padStart(2, '0')}`;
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

  toggleReveal(): void {
    this.revealed.update((v) => !v);
  }

  onSpaceToggle(event: Event): void {
    event.preventDefault();
    this.toggleReveal();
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
      lines.push(`Budget: €${v.room.budgetEur}`);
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
