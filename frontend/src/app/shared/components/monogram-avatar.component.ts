import { Component, computed, input } from '@angular/core';

interface PalettePair {
  bg: string;
  fg: string;
}

const AVATAR_PALETTES: readonly PalettePair[] = [
  { bg: 'from-primary-60 to-tertiary-60', fg: 'text-dark-inverse-surface' },
  { bg: 'from-secondary-90 to-primary-60', fg: 'text-dark-on-secondary' },
  { bg: 'from-amber-80 to-tertiary-60', fg: 'text-dark-on-amber' },
  { bg: 'from-primary-40 to-secondary-80', fg: 'text-dark-inverse-surface' },
  { bg: 'from-tertiary-60 to-primary-80', fg: 'text-dark-inverse-surface' },
];

@Component({
  selector: 'app-monogram-avatar',
  standalone: true,
  template: `
    <div
      [class]="'w-32 h-32 rounded-full border-2 border-dark-primary flex items-center justify-center bg-gradient-to-br shadow-lg select-none ' + palette().bg + ' ' + palette().fg"
      [attr.aria-label]="'Iniziali di ' + name()"
    >
      <span class="font-display text-display-lg tracking-tight">{{ initials() }}</span>
    </div>
  `,
})
export class MonogramAvatarComponent {
  readonly name = input.required<string>();

  readonly initials = computed(() => {
    const parts = this.name()
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  });

  readonly palette = computed(() => {
    const value = this.name().trim();
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
    }
    return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
  });
}
