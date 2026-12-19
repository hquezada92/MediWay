import { Injectable, computed, effect, signal } from '@angular/core';
import { EN, TranslationKey } from './translations.en';
import { ES } from './translations.es';

export type AppLang = 'en' | 'es';

const STORAGE_KEY = 'mw_lang';
const DICTS: Record<AppLang, Record<TranslationKey, string>> = { en: EN, es: ES };

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<AppLang>(this.detectInitialLang());
  readonly locale = computed(() => (this.lang() === 'es' ? 'es-SV' : 'en-US'));

  constructor() {
    effect(() => {
      const current = this.lang();
      if (typeof document !== 'undefined') {
        document.documentElement.lang = current;
      }
    });
  }

  setLang(lang: AppLang): void {
    this.lang.set(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }

  t(key: TranslationKey, params?: Record<string, string | number>): string {
    const dict = DICTS[this.lang()];
    let text = dict[key] ?? EN[key] ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  }

  statusLabel(status: string | null | undefined): string {
    if (!status) return '—';
    const key = `status.${status.toLowerCase()}` as TranslationKey;
    const dict = DICTS[this.lang()];
    return dict[key] ?? status;
  }

  roleLabel(role: string | null | undefined): string {
    if (!role) return this.t('role.Staff');
    const key = `role.${role}` as TranslationKey;
    const dict = DICTS[this.lang()];
    return dict[key] ?? role;
  }

  notificationKindLabel(kind: string | null | undefined): string {
    if (!kind) return '—';
    const key = `notifKind.${kind}` as TranslationKey;
    const dict = DICTS[this.lang()];
    return dict[key] ?? kind.replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  formatDate(value: string | Date | null | undefined, mode: 'datetime' | 'date' | 'time' = 'datetime'): string {
    if (!value) return '—';
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    const loc = this.locale();
    if (mode === 'date') {
      return new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }).format(d);
    }
    if (mode === 'time') {
      return new Intl.DateTimeFormat(loc, { timeStyle: 'short' }).format(d);
    }
    return new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  }

  private detectInitialLang(): AppLang {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'en' || stored === 'es') return stored;
    } catch {
      // ignore
    }
    if (typeof navigator !== 'undefined') {
      const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
      for (const l of langs) {
        if (l?.toLowerCase().startsWith('es')) return 'es';
        if (l?.toLowerCase().startsWith('en')) return 'en';
      }
    }
    return 'en';
  }
}
