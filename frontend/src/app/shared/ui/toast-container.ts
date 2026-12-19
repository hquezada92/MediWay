import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../pipes/translate.pipe';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div class="toast-region" aria-live="polite" aria-atomic="false">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast" [class]="'toast toast-' + t.kind" [attr.role]="t.kind === 'error' ? 'alert' : 'status'">
          <span class="toast-msg">{{ t.message }}</span>
          <button
            type="button"
            class="toast-close"
            (click)="toast.dismiss(t.id)"
            [attr.aria-label]="'common.dismiss' | t">
            &times;
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .toast-region {
      position: fixed;
      right: 1.25rem;
      bottom: 1.25rem;
      z-index: 200;
      display: grid;
      gap: 0.55rem;
      max-width: min(24rem, calc(100vw - 2rem));
      pointer-events: none;
    }

    .toast {
      pointer-events: auto;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem 0.9rem;
      border-radius: var(--radius-md);
      background: var(--ink-primary);
      color: #ffffff;
      font-size: 0.875rem;
      line-height: 1.4;
      box-shadow: var(--shadow-elevated);
      border: 1px solid rgb(255 255 255 / 0.12);
    }

    .toast-success {
      background: #14532d;
      border-color: rgb(187 247 208 / 0.25);
    }

    .toast-error {
      background: #991b1b;
      border-color: rgb(254 202 202 / 0.25);
    }

    .toast-msg {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .toast-close {
      background: none;
      border: 0;
      color: rgb(255 255 255 / 0.8);
      font-size: 1.15rem;
      line-height: 1;
      cursor: pointer;
      padding: 0.1rem 0.25rem;
      border-radius: 4px;
    }

    .toast-close:hover {
      color: #ffffff;
      background: rgb(255 255 255 / 0.14);
    }
  `,
})
export class ToastContainer {
  readonly toast = inject(ToastService);
}
