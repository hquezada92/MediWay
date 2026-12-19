import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
}

export interface TextPromptOptions {
  title: string;
  message?: string;
  label: string;
  placeholder?: string;
  initialValue?: string;
  required?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
}

export interface SchedulePromptOptions {
  title: string;
  message?: string;
  initialIso?: string;
  initialDuration?: number;
  showDuration?: boolean;
  confirmLabel?: string;
}

export interface SchedulePromptResult {
  scheduledAtIso: string;
  durationMinutes: number;
}

export type ActiveDialog =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: 'text'; options: TextPromptOptions; resolve: (value: string | null) => void }
  | { kind: 'schedule'; options: SchedulePromptOptions; resolve: (value: SchedulePromptResult | null) => void };

@Injectable({ providedIn: 'root' })
export class DialogService {
  private readonly current = signal<ActiveDialog | null>(null);
  readonly active = this.current.asReadonly();

  confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      this.current.set({ kind: 'confirm', options, resolve });
    });
  }

  promptText(options: TextPromptOptions): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
      this.current.set({ kind: 'text', options, resolve });
    });
  }

  promptSchedule(options: SchedulePromptOptions): Promise<SchedulePromptResult | null> {
    return new Promise<SchedulePromptResult | null>((resolve) => {
      this.current.set({ kind: 'schedule', options, resolve });
    });
  }

  close(value: unknown): void {
    const dlg = this.current();
    if (!dlg) return;
    this.current.set(null);
    (dlg.resolve as (v: unknown) => void)(value);
  }
}
