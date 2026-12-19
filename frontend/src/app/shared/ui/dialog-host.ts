import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { DialogService } from './dialog.service';

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

@Component({
  selector: 'app-dialog-host',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
  template: `
    @if (dialog.active(); as active) {
      <div class="backdrop" (click)="cancel()">
        <div
          class="modal"
          role="dialog"
          aria-modal="true"
          [attr.aria-labelledby]="'dlg-title'"
          (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h2 id="dlg-title">{{ active.options.title }}</h2>
            <button type="button" class="icon-close" (click)="cancel()" [attr.aria-label]="'common.closeDialog' | t">&times;</button>
          </div>

          @if (active.kind === 'confirm') {
            <div class="modal-body">
              <p>{{ active.options.message }}</p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn" (click)="cancel()">
                {{ active.options.cancelLabel ?? ('common.cancel' | t) }}
              </button>
              <button
                type="button"
                class="btn"
                [class.btn-danger-solid]="active.options.tone === 'danger'"
                [class.btn-primary]="active.options.tone !== 'danger'"
                (click)="dialog.close(true)">
                {{ active.options.confirmLabel ?? ('common.confirm' | t) }}
              </button>
            </div>
          }

          @if (active.kind === 'text') {
            <form (ngSubmit)="submitText()">
              <div class="modal-body">
                @if (active.options.message) {
                  <p class="muted">{{ active.options.message }}</p>
                }
                <div class="field">
                  <label for="dlg-text-input">{{ active.options.label }}</label>
                  <textarea
                    id="dlg-text-input"
                    name="dlgText"
                    rows="3"
                    [(ngModel)]="textValue"
                    [placeholder]="active.options.placeholder ?? ''"></textarea>
                  @if (validationError()) {
                    <span class="field-error" role="alert">{{ validationError() }}</span>
                  }
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn" (click)="cancel()">
                  {{ active.options.cancelLabel ?? ('common.cancel' | t) }}
                </button>
                <button
                  type="submit"
                  class="btn"
                  [class.btn-danger-solid]="active.options.tone === 'danger'"
                  [class.btn-primary]="active.options.tone !== 'danger'">
                  {{ active.options.confirmLabel ?? ('common.confirm' | t) }}
                </button>
              </div>
            </form>
          }

          @if (active.kind === 'schedule') {
            <form (ngSubmit)="submitSchedule()">
              <div class="modal-body">
                @if (active.options.message) {
                  <p class="muted">{{ active.options.message }}</p>
                }
                <div class="field">
                  <label for="dlg-when">{{ 'dialog.whenLabel' | t }}</label>
                  <input id="dlg-when" type="datetime-local" name="when" [(ngModel)]="scheduleWhen" required />
                </div>
                @if (active.options.showDuration) {
                  <div class="field">
                    <label for="dlg-dur">{{ 'dialog.durationLabel' | t }}</label>
                    <input
                      id="dlg-dur"
                      type="number"
                      inputmode="numeric"
                      name="duration"
                      min="5"
                      max="480"
                      [(ngModel)]="scheduleDuration" />
                  </div>
                }
                @if (validationError()) {
                  <span class="field-error" role="alert">{{ validationError() }}</span>
                }
              </div>
              <div class="modal-footer">
                <button type="button" class="btn" (click)="cancel()">{{ 'common.cancel' | t }}</button>
                <button type="submit" class="btn btn-primary">
                  {{ active.options.confirmLabel ?? ('dialog.saveSchedule' | t) }}
                </button>
              </div>
            </form>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 150;
      background: var(--bg-backdrop);
      display: grid;
      place-items: center;
      padding: 1rem;
      overscroll-behavior: contain;
    }

    .modal {
      width: 100%;
      max-width: 28rem;
      max-height: calc(100vh - 2rem);
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-elevated);
    }

    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 1rem 1.25rem;
      border-bottom: 1px solid var(--border-subtle);
    }

    .icon-close {
      background: none;
      border: 0;
      color: var(--ink-muted);
      font-size: 1.3rem;
      line-height: 1;
      padding: 0.2rem 0.4rem;
      border-radius: var(--radius-sm);
      cursor: pointer;
    }

    .icon-close:hover {
      background: var(--bg-subtle);
      color: var(--ink-primary);
    }

    .modal-body {
      padding: 1.1rem 1.25rem;
      display: grid;
      gap: 0.85rem;
      color: var(--ink-secondary);
      font-size: 0.9rem;
    }

    .modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 0.6rem;
      padding: 0.9rem 1.25rem;
      background: var(--bg-toolbar);
      border-top: 1px solid var(--border-subtle);
    }
  `,
})
export class DialogHost {
  readonly dialog = inject(DialogService);
  private readonly i18n = inject(I18nService);

  textValue = '';
  scheduleWhen = '';
  scheduleDuration = 30;
  validationError = signal('');

  constructor() {
    effect(() => {
      const active = this.dialog.active();
      this.validationError.set('');
      if (!active) return;
      if (active.kind === 'text') {
        this.textValue = active.options.initialValue ?? '';
      } else if (active.kind === 'schedule') {
        this.scheduleWhen = toLocalDateTimeInput(active.options.initialIso);
        this.scheduleDuration = active.options.initialDuration ?? 30;
      }
    });
  }

  onEscape(): void {
    if (this.dialog.active()) {
      this.cancel();
    }
  }

  cancel(): void {
    const active = this.dialog.active();
    if (!active) return;
    this.dialog.close(active.kind === 'confirm' ? false : null);
  }

  submitText(): void {
    const active = this.dialog.active();
    if (!active || active.kind !== 'text') return;
    const trimmed = this.textValue.trim();
    if (active.options.required && !trimmed) {
      this.validationError.set(this.i18n.t('dialog.valueRequired'));
      return;
    }
    this.dialog.close(trimmed);
  }

  submitSchedule(): void {
    const active = this.dialog.active();
    if (!active || active.kind !== 'schedule') return;
    if (!this.scheduleWhen) {
      this.validationError.set(this.i18n.t('dialog.whenRequired'));
      return;
    }
    const parsed = new Date(this.scheduleWhen);
    if (Number.isNaN(parsed.getTime())) {
      this.validationError.set(this.i18n.t('dialog.whenInvalid'));
      return;
    }
    const duration = Number(this.scheduleDuration) || 30;
    if (duration < 5 || duration > 480) {
      this.validationError.set(this.i18n.t('dialog.durationInvalid'));
      return;
    }
    this.dialog.close({
      scheduledAtIso: parsed.toISOString(),
      durationMinutes: duration,
    });
  }
}
