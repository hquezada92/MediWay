import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { DialogService } from '../ui/dialog.service';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = async (component) => {
  if (!component?.hasUnsavedChanges?.()) {
    return true;
  }
  const dialog = inject(DialogService);
  const i18n = inject(I18nService);
  return dialog.confirm({
    title: i18n.t('unsaved.title'),
    message: i18n.t('unsaved.message'),
    confirmLabel: i18n.t('unsaved.confirm'),
    cancelLabel: i18n.t('unsaved.cancel'),
    tone: 'danger',
  });
};
