import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { I18nService } from './core/i18n/i18n.service';
import { ThemeService } from './core/theme/theme.service';
import { DialogHost } from './shared/ui/dialog-host';
import { ToastContainer } from './shared/ui/toast-container';

@Component({
  imports: [RouterOutlet, DialogHost, ToastContainer],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('MediWay');
  // Eagerly instantiate ThemeService and I18nService so attributes & listeners initialize on boot.
  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18nService);
}
