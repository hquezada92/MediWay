import { Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { Appointment, Patient } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { PatientsService } from '../../core/api/patients.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ClinicalDatePipe } from '../pipes/clinical-format.pipe';
import { StatusLabelPipe, TranslatePipe } from '../pipes/translate.pipe';

interface CalendarCell {
  date: Date;
  isoDate: string; // YYYY-MM-DD (local)
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  appointments: Appointment[];
}

function toLocalIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildMonthGrid(year: number, monthIndex: number, appointments: Appointment[]): CalendarCell[] {
  const todayIso = toLocalIsoDate(new Date());
  const byDay = new Map<string, Appointment[]>();
  for (const a of appointments) {
    const key = toLocalIsoDate(new Date(a.scheduledAt));
    const list = byDay.get(key);
    if (list) list.push(a);
    else byDay.set(key, [a]);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }

  const firstOfMonth = new Date(year, monthIndex, 1);
  const startOffset = firstOfMonth.getDay(); // 0 = Sunday
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  const lastOfMonth = new Date(year, monthIndex + 1, 0);
  const totalSlots = startOffset + lastOfMonth.getDate() > 35 ? 42 : 35;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const isoDate = toLocalIsoDate(d);
    cells.push({
      date: d,
      isoDate,
      dayNumber: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex,
      isToday: isoDate === todayIso,
      appointments: byDay.get(isoDate) ?? [],
    });
  }
  return cells;
}

function capitalizeFirst(value: string, locale: string): string {
  return value ? value.charAt(0).toLocaleUpperCase(locale) + value.slice(1) : value;
}

@Component({
  selector: 'app-appointment-calendar',
  standalone: true,
  imports: [RouterLink, ClinicalDatePipe, TranslatePipe, StatusLabelPipe],
  template: `
    <section class="surface calendar-card" aria-labelledby="cal-month-heading">
      <div class="cal-head">
        <div class="cal-title-group">
          <h2 id="cal-month-heading">{{ monthLabel() }}</h2>
          @if (loading()) {
            <span class="muted small">{{ 'common.updating' | t }}</span>
          } @else {
            <span class="muted small num">
              {{
                monthAppointments().length === 1
                  ? ('cal.appointmentSingle' | t)
                  : ('cal.appointmentsCount' | t: { count: monthAppointments().length })
              }}
            </span>
          }
        </div>

        <div class="cal-legend" aria-label="Status legend">
          <span class="legend-item"><span class="dot dot-upcoming" aria-hidden="true"></span>{{ 'cal.legend.upcoming' | t }}</span>
          <span class="legend-item"><span class="dot dot-completed" aria-hidden="true"></span>{{ 'cal.legend.completed' | t }}</span>
          <span class="legend-item"><span class="dot dot-canceled" aria-hidden="true"></span>{{ 'cal.legend.canceled' | t }}</span>
          <span class="legend-item"><span class="dot dot-overdue" aria-hidden="true"></span>{{ 'cal.legend.overdue' | t }}</span>
        </div>

        <div class="cal-nav" role="group" aria-label="Calendar navigation">
          <button type="button" class="btn btn-sm" (click)="prevMonth()" [attr.aria-label]="'cal.prevAria' | t">
            &lsaquo; {{ 'cal.prev' | t }}
          </button>
          <button type="button" class="btn btn-sm" (click)="goToday()">{{ 'cal.today' | t }}</button>
          <button type="button" class="btn btn-sm" (click)="nextMonth()" [attr.aria-label]="'cal.nextAria' | t">
            {{ 'cal.next' | t }} &rsaquo;
          </button>
        </div>
      </div>

      @if (error()) {
        <div class="cal-error">
          <p class="alert-error" role="alert">{{ error() }}</p>
        </div>
      }

      <div class="cal-body">
        <div class="cal-grid-wrap">
          <div class="weekday-row" aria-hidden="true">
            @for (w of weekdays(); track w) {
              <div class="weekday-cell">{{ w }}</div>
            }
          </div>

          <div class="days-grid" role="grid" [attr.aria-label]="monthLabel()">
            @for (cell of cells(); track cell.isoDate) {
              <div
                class="day-cell"
                role="gridcell"
                [class.outside]="!cell.inCurrentMonth"
                [class.today]="cell.isToday"
                [class.selected]="selectedIso() === cell.isoDate"
                [class.has-upcoming]="hasStatus(cell, 'upcoming')"
                (click)="selectDay(cell)">
                <div class="day-top">
                  <button
                    type="button"
                    class="day-num-btn num"
                    [class.today-pill]="cell.isToday"
                    [attr.aria-label]="dayAriaLabel(cell)"
                    [attr.aria-pressed]="selectedIso() === cell.isoDate"
                    (click)="selectDay(cell); $event.stopPropagation()">
                    {{ cell.dayNumber }}
                  </button>
                  @if (canSchedule()) {
                    <button
                      type="button"
                      class="quick-add-btn"
                      [attr.aria-label]="'cal.scheduleOnAria' | t: { date: shortLabel(cell.date) }"
                      [title]="'cal.scheduleOnAria' | t: { date: shortLabel(cell.date) }"
                      (click)="scheduleOn(cell.isoDate); $event.stopPropagation()">
                      +
                    </button>
                  }
                </div>

                @if (cell.appointments.length) {
                  <ul class="chip-list">
                    @for (a of cell.appointments.slice(0, 3); track a.id) {
                      <li>
                        <a
                          class="appt-chip"
                          [class]="'appt-chip chip-' + visualState(a)"
                          [routerLink]="['/appointments', a.id]"
                          (click)="$event.stopPropagation()"
                          [title]="(a.scheduledAt | clinicalDate: 'time') + ' · ' + patientName(a.patientId) + ' (' + (a.status | statusLabel) + ')'">
                          <span class="chip-time num">{{ a.scheduledAt | clinicalDate: 'time' }}</span>
                          <span class="chip-name truncate">{{ patientName(a.patientId) }}</span>
                        </a>
                      </li>
                    }
                    @if (cell.appointments.length > 3) {
                      <li class="more-count num">{{ 'cal.more' | t: { count: cell.appointments.length - 3 } }}</li>
                    }
                  </ul>

                  <div class="mobile-dots" aria-hidden="true">
                    @for (a of cell.appointments.slice(0, 4); track a.id) {
                      <span class="dot" [class]="'dot dot-' + visualState(a)"></span>
                    }
                  </div>
                }
              </div>
            }
          </div>
        </div>

        <aside class="day-agenda" aria-labelledby="selected-day-heading">
          <div class="agenda-head">
            <div>
              <h3 id="selected-day-heading">{{ selectedDayLabel() }}</h3>
              <p class="muted small num">
                {{
                  selectedDayAppointments().length === 1
                    ? ('cal.visitSingle' | t)
                    : ('cal.visitsCount' | t: { count: selectedDayAppointments().length })
                }}
              </p>
            </div>
            @if (canSchedule()) {
              <button
                type="button"
                class="btn btn-primary btn-sm"
                (click)="scheduleOn(selectedIso())">
                {{ 'cal.scheduleOn' | t: { date: selectedShortLabel() } }}
              </button>
            }
          </div>

          @if (selectedDayAppointments().length) {
            <ul class="agenda-list">
              @for (a of selectedDayAppointments(); track a.id) {
                <li class="agenda-item" [class]="'agenda-item agenda-' + visualState(a)">
                  <div class="agenda-item-top">
                    <strong class="num">{{ a.scheduledAt | clinicalDate: 'time' }}</strong>
                    <span class="badge" [class]="'badge-' + a.status.toLowerCase()">{{ a.status | statusLabel }}</span>
                  </div>
                  <div class="agenda-patient">{{ patientName(a.patientId) }}</div>
                  <div class="muted small num">
                    {{ a.durationMinutes }}&nbsp;min
                    @if (a.reason) { · {{ a.reason }} }
                  </div>
                  @if (a.cancelReason) {
                    <div class="cancel-note small">{{ 'cal.cancelReason' | t: { reason: a.cancelReason } }}</div>
                  }
                  <div class="agenda-actions">
                    <a class="btn btn-sm" [routerLink]="['/appointments', a.id]">{{ 'cal.openVisit' | t }}</a>
                  </div>
                </li>
              }
            </ul>
          } @else {
            <div class="agenda-empty">
              <p class="muted small">{{ 'cal.noVisits' | t: { date: selectedShortLabel() } }}</p>
            </div>
          }
        </aside>
      </div>
    </section>
  `,
  styles: `
    .calendar-card { display: grid; }
    .cal-head { display: flex; align-items: center; justify-content: space-between; gap: 0.85rem; flex-wrap: wrap; padding: 0.9rem 1.25rem; background: var(--bg-toolbar); border-bottom: 1px solid var(--border-subtle); }
    .cal-title-group { display: flex; align-items: baseline; gap: 0.65rem; }
    .cal-title-group h2 { font-size: 1.15rem; }
    .cal-legend { display: flex; align-items: center; gap: 0.85rem; flex-wrap: wrap; font-size: 0.78rem; color: var(--ink-muted); }
    .legend-item { display: inline-flex; align-items: center; gap: 0.35rem; }
    .dot { width: 0.55rem; height: 0.55rem; border-radius: 999px; display: inline-block; flex-shrink: 0; }
    .dot-upcoming { background: var(--status-info-ink); }
    .dot-completed { background: var(--status-ok-ink); }
    .dot-canceled { background: var(--status-danger-ink); }
    .dot-overdue { background: var(--status-warn-ink); }
    .cal-nav { display: inline-flex; align-items: center; gap: 0.35rem; }
    .cal-error { padding: 0.85rem 1.25rem 0; }
    .cal-body { display: grid; grid-template-columns: minmax(0, 1fr) 17.5rem; align-items: stretch; }
    .cal-grid-wrap { min-width: 0; display: grid; grid-template-rows: auto 1fr; }
    .weekday-row, .days-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
    .weekday-row { background: var(--bg-toolbar); border-bottom: 1px solid var(--border-subtle); }
    .weekday-cell { padding: 0.52rem 0.55rem; font-size: 0.76rem; font-weight: 600; color: var(--ink-muted); }
    .day-cell { min-height: 7.4rem; padding: 0.45rem; border-right: 1px solid var(--border-subtle); border-bottom: 1px solid var(--border-subtle); background: var(--bg-surface); display: grid; align-content: start; gap: 0.35rem; cursor: pointer; min-width: 0; overflow: hidden; transition: background-color 110ms ease; }
    .day-cell:nth-child(7n) { border-right: 0; }
    .day-cell:hover { background: var(--bg-hover); }
    .day-cell.outside { background: var(--bg-outside); color: var(--ink-muted); }
    .day-cell.outside .day-num-btn { color: var(--ink-faint); }
    .day-cell.today { background: var(--brand-tint-soft); }
    .day-cell.selected { box-shadow: inset 0 0 0 2px var(--brand-ink); }
    .day-top { display: flex; align-items: center; justify-content: space-between; gap: 0.25rem; }
    .day-num-btn { background: none; border: 0; padding: 0; min-width: 1.7rem; height: 1.7rem; border-radius: 999px; display: inline-grid; place-items: center; font: inherit; font-size: 0.85rem; font-weight: 600; color: var(--ink-primary); cursor: pointer; }
    .day-num-btn.today-pill { background: var(--brand-primary); color: #fff; }
    .quick-add-btn { width: 1.45rem; height: 1.45rem; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle); background: var(--bg-surface); color: var(--ink-muted); font: inherit; font-size: 0.95rem; font-weight: 600; line-height: 1; display: inline-grid; place-items: center; cursor: pointer; opacity: 0; touch-action: manipulation; transition: opacity 110ms ease, background-color 110ms ease, color 110ms ease, border-color 110ms ease; }
    .day-cell:hover .quick-add-btn, .day-cell.selected .quick-add-btn, .quick-add-btn:focus-visible { opacity: 1; }
    .quick-add-btn:hover { background: var(--brand-primary); border-color: var(--brand-primary); color: #fff; }
    .chip-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.24rem; min-width: 0; }
    .chip-list li { min-width: 0; overflow: hidden; }
    .appt-chip { display: flex; align-items: center; gap: 0.28rem; width: 100%; max-width: 100%; overflow: hidden; padding: 0.2rem 0.35rem; border-radius: 5px; border: 1px solid transparent; border-left-width: 3px; font-size: 0.72rem; line-height: 1.25; text-decoration: none; transition: filter 110ms ease; }
    .appt-chip:hover { filter: brightness(0.96); }
    .chip-time { font-weight: 600; flex-shrink: 0; }
    .chip-name { min-width: 0; flex: 1; }
    .chip-upcoming { background: var(--status-info-bg); border-color: var(--status-info-border); border-left-color: var(--status-info-ink); color: var(--status-info-ink); }
    .chip-completed { background: var(--status-ok-bg); border-color: var(--status-ok-border); border-left-color: var(--status-ok-ink); color: var(--status-ok-ink); }
    .chip-canceled { background: var(--status-danger-bg); border-color: var(--status-danger-border); border-left-color: var(--status-danger-ink); color: var(--status-danger-ink); text-decoration: line-through; }
    .chip-overdue { background: var(--status-warn-bg); border-color: var(--status-warn-border); border-left-color: var(--status-warn-ink); color: var(--status-warn-ink); }
    .more-count { font-size: 0.72rem; font-weight: 600; color: var(--ink-muted); padding-left: 0.2rem; }
    .mobile-dots { display: none; }
    .day-agenda { border-left: 1px solid var(--border-subtle); background: var(--bg-toolbar); display: flex; flex-direction: column; min-width: 0; }
    .agenda-head { padding: 0.9rem 1rem; border-bottom: 1px solid var(--border-subtle); background: var(--bg-surface); display: grid; gap: 0.65rem; }
    .agenda-head h3 { color: var(--ink-primary); font-size: 0.94rem; }
    .agenda-head .btn { width: 100%; }
    .agenda-list { list-style: none; margin: 0; padding: 0.75rem; display: grid; gap: 0.6rem; align-content: start; }
    .agenda-item { padding: 0.72rem 0.8rem; border-radius: var(--radius-md); background: var(--bg-surface); border: 1px solid var(--border-subtle); border-left-width: 3px; display: grid; gap: 0.22rem; }
    .agenda-upcoming { border-left-color: var(--status-info-ink); }
    .agenda-completed { border-left-color: var(--status-ok-ink); }
    .agenda-canceled { border-left-color: var(--status-danger-ink); }
    .agenda-overdue { border-left-color: var(--status-warn-ink); }
    .agenda-item-top { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; font-size: 0.875rem; }
    .agenda-patient { font-weight: 600; font-size: 0.885rem; color: var(--ink-primary); }
    .cancel-note { color: var(--status-danger-ink); }
    .agenda-actions { margin-top: 0.3rem; }
    .agenda-empty { padding: 1.75rem 1rem; text-align: center; }
    @media (max-width: 1120px) {
      .cal-body { grid-template-columns: 1fr; }
      .day-agenda { border-left: 0; border-top: 1px solid var(--border-subtle); }
      .agenda-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; }
      .agenda-head .btn { width: auto; }
    }
    @media (max-width: 720px) {
      .day-cell { min-height: 4.1rem; padding: 0.35rem; }
      .quick-add-btn, .chip-list { display: none; }
      .mobile-dots { display: flex; flex-wrap: wrap; gap: 0.25rem; padding-left: 0.2rem; }
    }
  `,
})
export class AppointmentCalendar implements OnInit {
  private readonly appointmentsSvc = inject(AppointmentsService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  readonly patientId = input<string>('');
  readonly refreshTrigger = input<number>(0);
  readonly canSchedule = computed(() => this.auth.hasRole('Doctor', 'Assistant'));

  readonly weekdays = computed(() => {
    const locale = this.i18n.locale();
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    // Jan 4, 2026 is a Sunday
    return Array.from({ length: 7 }, (_, i) =>
      capitalizeFirst(fmt.format(new Date(2026, 0, 4 + i)), locale),
    );
  });

  private readonly now = new Date();
  readonly viewYear = signal(this.now.getFullYear());
  readonly viewMonth = signal(this.now.getMonth());
  readonly selectedIso = signal(toLocalIsoDate(this.now));

  readonly monthAppointments = signal<Appointment[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  private patientMap = signal(new Map<string, string>());
  private activeSub?: Subscription;

  readonly monthLabel = computed(() => {
    const locale = this.i18n.locale();
    return capitalizeFirst(
      new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
        new Date(this.viewYear(), this.viewMonth(), 1),
      ),
      locale,
    );
  });

  readonly cells = computed(() =>
    buildMonthGrid(this.viewYear(), this.viewMonth(), this.monthAppointments()),
  );

  readonly selectedDate = computed(() => {
    const [y, m, d] = this.selectedIso().split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  });

  readonly selectedDayLabel = computed(() => {
    const locale = this.i18n.locale();
    return capitalizeFirst(
      new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(this.selectedDate()),
      locale,
    );
  });

  readonly selectedShortLabel = computed(() => this.shortLabel(this.selectedDate()));

  readonly selectedDayAppointments = computed(() => {
    const iso = this.selectedIso();
    return this.monthAppointments()
      .filter((a) => toLocalIsoDate(new Date(a.scheduledAt)) === iso)
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  });

  constructor() {
    effect(() => {
      const year = this.viewYear();
      const month = this.viewMonth();
      const patientId = this.patientId();
      this.refreshTrigger(); // track external updates
      untracked(() => this.loadMonth(year, month, patientId));
    });
  }

  ngOnInit(): void {
    this.patientsSvc.list({ pageSize: 100 }).subscribe({
      next: (r) => {
        this.patientMap.set(new Map(r.items.map((p: Patient) => [p.id, `${p.lastName}, ${p.firstName}`])));
      },
      error: () => void 0,
    });
  }

  patientName(id: string): string {
    return this.patientMap().get(id) ?? id.slice(0, 8);
  }

  visualState(a: Appointment): 'upcoming' | 'completed' | 'canceled' | 'overdue' {
    const status = a.status.toLowerCase();
    if (status === 'canceled') return 'canceled';
    if (status === 'completed') return 'completed';
    if (status === 'noshow') return 'overdue';
    return new Date(a.scheduledAt).getTime() >= Date.now() ? 'upcoming' : 'overdue';
  }

  hasStatus(cell: CalendarCell, state: 'upcoming' | 'completed' | 'canceled' | 'overdue'): boolean {
    return cell.appointments.some((a) => this.visualState(a) === state);
  }

  shortLabel(date: Date): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { month: 'short', day: 'numeric' }).format(date);
  }

  dayAriaLabel(cell: CalendarCell): string {
    const label = new Intl.DateTimeFormat(this.i18n.locale(), {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(cell.date);
    const count = cell.appointments.length;
    if (!count) return label;
    const countLabel =
      count === 1
        ? this.i18n.t('cal.appointmentSingle')
        : this.i18n.t('cal.appointmentsCount', { count });
    return `${label}, ${countLabel}`;
  }

  selectDay(cell: CalendarCell): void {
    this.selectedIso.set(cell.isoDate);
    if (!cell.inCurrentMonth) {
      this.viewYear.set(cell.date.getFullYear());
      this.viewMonth.set(cell.date.getMonth());
    }
  }

  prevMonth(): void {
    const m = this.viewMonth();
    if (m === 0) {
      this.viewYear.update((y) => y - 1);
      this.viewMonth.set(11);
    } else {
      this.viewMonth.set(m - 1);
    }
  }

  nextMonth(): void {
    const m = this.viewMonth();
    if (m === 11) {
      this.viewYear.update((y) => y + 1);
      this.viewMonth.set(0);
    } else {
      this.viewMonth.set(m + 1);
    }
  }

  goToday(): void {
    const today = new Date();
    this.viewYear.set(today.getFullYear());
    this.viewMonth.set(today.getMonth());
    this.selectedIso.set(toLocalIsoDate(today));
  }

  scheduleOn(isoDate: string): void {
    if (!this.canSchedule()) return;
    const pid = this.patientId();
    void this.router.navigate(['/appointments/new'], {
      queryParams: {
        date: isoDate,
        patientId: pid || null,
      },
    });
  }

  private loadMonth(year: number, month: number, patientId: string): void {
    this.activeSub?.unsubscribe();
    this.loading.set(true);
    this.error.set('');

    // Pad by +/- 7 days so leading/trailing visible grid cells also show appointments.
    const from = new Date(year, month, -6, 0, 0, 0).toISOString();
    const to = new Date(year, month + 1, 7, 23, 59, 59).toISOString();

    this.activeSub = this.appointmentsSvc
      .list({
        patientId: patientId || undefined,
        from,
        to,
        page: 1,
        pageSize: 100,
      })
      .subscribe({
        next: (r) => {
          this.monthAppointments.set(r.items);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set(this.i18n.t('cal.loadError'));
        },
      });
  }
}
