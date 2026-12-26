import { Component, ElementRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ClinicTest, Patient } from '../../core/api/api.models';
import { AppointmentsService } from '../../core/api/appointments.service';
import { ClinicTestsService } from '../../core/api/clinic-tests.service';
import { PatientsService } from '../../core/api/patients.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { HasUnsavedChanges } from '../../shared/guards/unsaved-changes.guard';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ToastService } from '../../shared/ui/toast.service';

@Component({
  selector: 'app-appointment-form',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, RouterLink, TranslatePipe],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
  template: `
    <main class="page page-narrow">
      <div class="page-header">
        <div class="page-heading">
          <h1>{{ 'apptForm.title' | t }}</h1>
          <p class="page-subtitle">{{ 'apptForm.subtitle' | t }}</p>
        </div>
        <div class="page-actions">
          <a class="btn" routerLink="/appointments">{{ 'apptForm.back' | t }}</a>
        </div>
      </div>

      <form class="surface surface-pad" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="form-grid-3">
          <div class="field">
            <label for="af-patient">{{ 'common.patient' | t }}</label>
            <select
              id="af-patient"
              formControlName="patientId"
              [attr.aria-invalid]="isInvalid('patientId') ? 'true' : null">
              <option value="">{{ 'common.selectPatient' | t }}</option>
              @for (p of patients(); track p.id) {
                <option [value]="p.id">{{ p.lastName }}, {{ p.firstName }}</option>
              }
            </select>
            @if (isInvalid('patientId')) {
              <span class="field-error" role="alert">{{ 'apptForm.patientRequired' | t }}</span>
            }
          </div>

          <div class="field">
            <label for="af-when">{{ 'apptForm.when' | t }}</label>
            <input
              id="af-when"
              type="datetime-local"
              formControlName="when"
              [attr.aria-invalid]="isInvalid('when') ? 'true' : null" />
            @if (isInvalid('when')) {
              <span class="field-error" role="alert">{{ 'apptForm.whenRequired' | t }}</span>
            }
          </div>

          <div class="field">
            <label for="af-duration">{{ 'apptForm.duration' | t }}</label>
            <input
              id="af-duration"
              type="number"
              inputmode="numeric"
              formControlName="durationMinutes"
              min="5"
              max="480"
              [attr.aria-invalid]="isInvalid('durationMinutes') ? 'true' : null" />
            @if (isInvalid('durationMinutes')) {
              <span class="field-error" role="alert">{{ 'apptForm.durationInvalid' | t }}</span>
            }
          </div>
        </div>

        <div class="field">
          <label for="af-reason">{{ 'apptForm.reason' | t }}</label>
          <input id="af-reason" formControlName="reason" [placeholder]="'apptForm.reasonPlaceholder' | t" />
        </div>

        <div class="tests-section">
          <div class="row">
            <div>
              <div class="row">
                <h2>{{ 'apptForm.testsTitle' | t }}</h2>
                @if (selectedCount() > 0) {
                  <span class="badge badge-scheduled num">
                    {{ selectedCount() === 1 ? ('apptForm.selectedCountSingle' | t) : ('apptForm.selectedCountMany' | t: { count: selectedCount() }) }}
                  </span>
                }
              </div>
              <p class="muted small">{{ 'apptForm.testsHint' | t }}</p>
            </div>
            <span class="spacer"></span>
            @if (auth.hasRole('Doctor', 'TenantAdmin')) {
              <a class="btn btn-sm btn-ghost" routerLink="/clinic-tests">{{ 'apptForm.manageCatalog' | t }}</a>
            }
            <button type="button" class="btn btn-sm" (click)="addCustomTest()">{{ 'apptForm.customTestBtn' | t }}</button>
          </div>

          @if (clinicTests().length) {
            <div class="catalog-box">
              @if (clinicTests().length > 5) {
                <div class="field">
                  <label for="af-test-filter" class="sr-only">{{ 'apptForm.searchTestsPlaceholder' | t }}</label>
                  <input
                    id="af-test-filter"
                    type="search"
                    [ngModel]="testFilter()"
                    (ngModelChange)="testFilter.set($event)"
                    [ngModelOptions]="{ standalone: true }"
                    [placeholder]="'apptForm.searchTestsPlaceholder' | t" />
                </div>
              }

              @if (filteredClinicTests().length) {
                <div class="catalog-grid" role="group" [attr.aria-label]="'apptForm.testsTitle' | t">
                  @for (ct of filteredClinicTests(); track ct.id) {
                    <label class="catalog-option" [class.selected]="isCatalogSelected(ct)">
                      <input
                        type="checkbox"
                        class="catalog-checkbox"
                        [checked]="isCatalogSelected(ct)"
                        (change)="toggleCatalogTest(ct)" />
                      <span class="catalog-option-body min-w-0">
                        <span class="catalog-option-top">
                          <strong class="truncate">{{ ct.name }}</strong>
                          @if (ct.category) {
                            <span class="cat-pill">{{ ct.category }}</span>
                          }
                        </span>
                        @if (ct.defaultNotes) {
                          <span class="muted small truncate">{{ ct.defaultNotes }}</span>
                        }
                      </span>
                    </label>
                  }
                </div>
              } @else {
                <p class="muted small">{{ 'apptForm.catalogNoMatch' | t: { query: testFilter().trim() } }}</p>
              }
            </div>
          } @else if (!loadingCatalog()) {
            <p class="muted small">{{ 'apptForm.catalogEmpty' | t }}</p>
          }

          @if (tests.controls.length) {
            <div formArrayName="tests" class="selected-tests-list">
              <h3>{{ 'apptForm.selectedTestsHeading' | t }}</h3>
              @for (t of tests.controls; track $index; let i = $index) {
                <div class="test-row" [formGroupName]="i">
                  <div class="field">
                    <label [for]="'af-test-name-' + i" class="sr-only">{{ 'apptForm.testsTitle' | t }}</label>
                    <input [id]="'af-test-name-' + i" formControlName="testName" [placeholder]="'apptForm.testNamePlaceholder' | t" />
                  </div>
                  <div class="field">
                    <label [for]="'af-test-notes-' + i" class="sr-only">{{ 'apptForm.testsHint' | t }}</label>
                    <input [id]="'af-test-notes-' + i" formControlName="notes" [placeholder]="'apptForm.testNotesPlaceholder' | t" />
                  </div>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    (click)="removeTest(i)"
                    [attr.aria-label]="'apptForm.removeTest' | t: { index: i + 1 }">
                    &times;
                  </button>
                </div>
              }
            </div>
          }
        </div>

        @if (error()) {
          <p class="alert-error" role="alert" aria-live="polite">{{ error() }}</p>
        }

        <div class="row form-footer">
          <a class="btn" routerLink="/appointments">{{ 'common.cancel' | t }}</a>
          <span class="spacer"></span>
          <button type="submit" class="btn btn-primary" [disabled]="saving()">
            {{ (saving() ? 'apptForm.scheduling' : 'apptForm.title') | t }}
          </button>
        </div>
      </form>
    </main>
  `,
  styles: `
    .tests-section {
      padding-top: 0.9rem;
      border-top: 1px solid var(--border-subtle);
      display: grid;
      gap: 0.85rem;
    }

    .catalog-box {
      display: grid;
      gap: 0.65rem;
    }

    .catalog-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.5rem;
      max-height: 16rem;
      overflow-y: auto;
      padding: 0.15rem;
    }

    .catalog-option {
      display: flex;
      align-items: flex-start;
      gap: 0.55rem;
      padding: 0.6rem 0.75rem;
      border-radius: var(--radius-md);
      border: 1px solid var(--border-subtle);
      background: var(--bg-toolbar);
      cursor: pointer;
      transition: border-color 120ms ease, background-color 120ms ease;
    }

    .catalog-option:hover {
      border-color: var(--brand-border);
      background: var(--bg-hover);
    }

    .catalog-option.selected {
      border-color: var(--brand-ink);
      background: var(--brand-tint);
    }

    .catalog-checkbox {
      width: 1rem;
      height: 1rem;
      margin-top: 0.15rem;
      accent-color: var(--brand-primary);
      flex-shrink: 0;
      cursor: pointer;
    }

    .catalog-option-body {
      display: grid;
      gap: 0.15rem;
      flex: 1;
    }

    .catalog-option-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.4rem;
      font-size: 0.85rem;
    }

    .cat-pill {
      display: inline-flex;
      align-items: center;
      padding: 0.08rem 0.42rem;
      border-radius: 999px;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      color: var(--ink-muted);
      font-size: 0.7rem;
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .selected-tests-list {
      display: grid;
      gap: 0.55rem;
      padding-top: 0.5rem;
      border-top: 1px dashed var(--border-subtle);
    }

    .test-row {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      gap: 0.6rem;
      align-items: center;
    }

    .test-row .btn {
      height: 2.45rem;
      min-width: 2.45rem;
    }

    .form-footer {
      padding-top: 0.75rem;
      border-top: 1px solid var(--border-subtle);
    }

    @media (max-width: 720px) {
      .catalog-grid,
      .test-row {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class AppointmentForm implements OnInit, HasUnsavedChanges {
  readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly appointments = inject(AppointmentsService);
  private readonly clinicTestsSvc = inject(ClinicTestsService);
  private readonly patientsSvc = inject(PatientsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  patients = signal<Patient[]>([]);
  clinicTests = signal<ClinicTest[]>([]);
  loadingCatalog = signal(true);
  testFilter = signal('');
  selectedCatalogIds = signal<Set<string>>(new Set());
  customTestsCount = signal(0);
  saving = signal(false);
  error = signal('');
  private savedSuccessfully = false;

  readonly filteredClinicTests = computed(() => {
    const q = this.testFilter().trim().toLowerCase();
    if (!q) return this.clinicTests();
    return this.clinicTests().filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.category ?? '').toLowerCase().includes(q) ||
        (t.defaultNotes ?? '').toLowerCase().includes(q),
    );
  });

  readonly selectedCount = computed(() => this.selectedCatalogIds().size + this.customTestsCount());

  form = this.fb.nonNullable.group({
    patientId: ['', [Validators.required]],
    when: ['', [Validators.required]],
    durationMinutes: [30, [Validators.required, Validators.min(5), Validators.max(480)]],
    reason: [''],
    tests: this.fb.array([]),
  });

  get tests(): FormArray {
    return this.form.get('tests') as FormArray;
  }

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const prefillDate = qp.get('date');
    const prefillPatient = qp.get('patientId');
    if (prefillDate && /^\d{4}-\d{2}-\d{2}$/.test(prefillDate)) {
      this.form.controls.when.setValue(`${prefillDate}T09:00`);
    }
    if (prefillPatient) {
      this.form.controls.patientId.setValue(prefillPatient);
    }
    this.form.markAsPristine();

    this.patientsSvc.list({ pageSize: 100 }).subscribe({
      next: (r) => this.patients.set(r.items),
      error: () => this.error.set(this.i18n.t('apptForm.patientsLoadError')),
    });

    this.clinicTestsSvc.list(false).subscribe({
      next: (list) => {
        this.clinicTests.set(list);
        this.loadingCatalog.set(false);
      },
      error: () => {
        this.loadingCatalog.set(false);
        this.toast.error(this.i18n.t('apptForm.catalogLoadError'));
      },
    });
  }

  isInvalid(controlName: 'patientId' | 'when' | 'durationMinutes'): boolean {
    const c = this.form.controls[controlName];
    return c.invalid && c.touched;
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.savedSuccessfully;
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  isCatalogSelected(ct: ClinicTest): boolean {
    return this.selectedCatalogIds().has(ct.id);
  }

  toggleCatalogTest(ct: ClinicTest): void {
    const existingIndex = this.tests.controls.findIndex((c) => c.get('catalogId')?.value === ct.id);
    if (existingIndex >= 0) {
      this.tests.removeAt(existingIndex);
    } else {
      this.tests.push(
        this.fb.group({
          catalogId: [ct.id],
          testName: [ct.name],
          notes: [ct.defaultNotes ?? ''],
        }),
      );
    }
    this.form.markAsDirty();
    this.recomputeCounts();
  }

  addCustomTest(): void {
    this.tests.push(this.fb.group({ catalogId: [''], testName: [''], notes: [''] }));
    this.form.markAsDirty();
    this.recomputeCounts();
  }

  removeTest(i: number): void {
    this.tests.removeAt(i);
    this.form.markAsDirty();
    this.recomputeCounts();
  }

  private recomputeCounts(): void {
    const catalogIds = new Set<string>();
    let custom = 0;
    for (const ctrl of this.tests.controls) {
      const cid = (ctrl.get('catalogId')?.value as string | null) ?? '';
      if (cid) {
        catalogIds.add(cid);
      } else {
        custom++;
      }
    }
    this.selectedCatalogIds.set(catalogIds);
    this.customTestsCount.set(custom);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const firstInvalid = this.hostEl.nativeElement.querySelector<HTMLElement>(
        'input.ng-invalid, select.ng-invalid, textarea.ng-invalid',
      );
      firstInvalid?.focus();
      return;
    }

    this.saving.set(true);
    this.error.set('');
    const v = this.form.getRawValue();
    const rawTests = (v.tests ?? []) as { testName: string; notes: string }[];
    const tests = rawTests
      .filter((t) => t.testName?.trim())
      .map((t) => ({ testName: t.testName.trim(), notes: t.notes?.trim() || null }));

    this.appointments
      .create({
        patientId: v.patientId,
        scheduledAt: new Date(v.when).toISOString(),
        durationMinutes: v.durationMinutes,
        reason: v.reason.trim() || null,
        tests: tests.length ? tests : null,
      })
      .subscribe({
        next: (a) => {
          this.savedSuccessfully = true;
          this.toast.success(this.i18n.t('apptForm.scheduledToast'));
          void this.router.navigate(['/appointments', a.id]);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.detail ?? err?.error?.errors?.[0]?.message ?? this.i18n.t('apptForm.saveError'));
        },
      });
  }
}
