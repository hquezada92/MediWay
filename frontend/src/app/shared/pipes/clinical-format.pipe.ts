import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';

@Pipe({ name: 'clinicalDate', standalone: true, pure: false })
export class ClinicalDatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(value: string | Date | null | undefined, mode: 'datetime' | 'date' | 'time' = 'datetime'): string {
    return this.i18n.formatDate(value, mode);
  }
}

@Pipe({ name: 'notificationKind', standalone: true, pure: false })
export class NotificationKindPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(kind: string | null | undefined): string {
    return this.i18n.notificationKindLabel(kind);
  }
}

@Pipe({ name: 'fileSize', standalone: true })
export class FileSizePipe implements PipeTransform {
  transform(bytes: number | null | undefined): string {
    if (bytes == null || Number.isNaN(bytes)) return '—';
    if (bytes < 1024) return `${bytes}\u00A0B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}\u00A0KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)}\u00A0MB`;
  }
}
