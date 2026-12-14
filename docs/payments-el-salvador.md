# Payment Platforms in El Salvador — Research (Phase 7)

Purpose: choose the provider(s) for MediWay's "charge patients online / send payment links"
feature. Evidence gathered Dec 2026. El Salvador's currency is the **USD** (no FX conversion needed;
amounts modeled as integer cents). Bitcoin is legal tender but out of scope for v1.

## Comparison

| Provider | SV presence | Payment links | API + webhooks | Local settlement | Notes |
|---|---|---|---|---|---|
| **Wompi (Banco Agrícola)** | ✅ SV-native (`wompi.sv`, Banco Agrícola) | ✅ `POST /v1/payment_links` + dashboard | ✅ REST + webhooks | ✅ Banco Agrícola accounts | No monthly fee; cards, Puntos Agrícola, installments, BTC via Flexa; bank-backed trust |
| **Tilopay** (ex-Tilopago) | ✅ Central America incl. SV (`es-sv`) | ✅ Links + QR + subscriptions | ✅ Developers portal + API | ✅ Local bank accounts | Regional fintech; strong links API; good for services/professionals |
| **QPayPro** | ✅ Salvadoran (`qpaypro.com/sv`) | ✅ Links + POS + online store | ~ (varies) | ✅ Local | Local gateway; smaller dev ecosystem |
| **Kushki** | ⚠️ LATAM but SV not confirmed | ✅ SmartLink | ✅ Strong API | ⚠️ per-country | Operates MX/CO/CL/EC/PE/BR; SV unclear |
| **Mercado Pago** | ❌ Not in SV | ✅ | ✅ | ❌ | Operates AR/MX/BR/CL/CO/PE/UY only |
| **Stripe** | ❌ Not for SV-based merchants | ✅ | ✅ Best-in-class | ❌ | SV not a supported merchant country (customers can pay, businesses can't onboard) |
| **Paymentez / Xomipay** | ⚠️ Unclear/limited in SV | ~ | ~ | ~ | Not confirmed; deprioritized |

## Recommendation

1. **Primary: Wompi (Banco Agrícola).** Bank-backed, SV-native, payment-links API matches our
   "send a payment link to a patient" flow, no monthly fee, local USD settlement. Best fit for a
   Salvadoran medical practice.
2. **Secondary: Tilopay.** Strong regional payment-links API; good fallback/second adapter if the
   practice isn't with Banco Agrícola.
3. Keep **QPayPro** as a local alternative to evaluate during onboarding.
4. **Exclude** Mercado Pago and Stripe (no SV merchant onboarding). Deprioritize Kushki/Paymentez/
   Xomipay until SV presence is confirmed.

## Integration design implications (provider-agnostic)

- Model money as **integer cents (USD)**; store `Currency = "USD"`.
- `IPaymentProvider` abstraction: `CreatePaymentLinkAsync`, `GetPaymentAsync`, `VerifyWebhookSignature`,
  so Wompi/Tilopay/mock are interchangeable via configuration (`Billing:Provider`).
- **Payment links** (hosted checkout) over raw card capture: keeps MediWay out of PCI scope
  (SAQ-A-like); the provider hosts the card form.
- **Webhooks** (provider → MediWay) update payment status; always **verify signature** and
  **reconcile by fetching** the payment from the provider (webhooks can be spoofed/replayed).
  Use idempotent webhook handling (provider payment id as the idempotency key).
- Emit a **payment domain event** on paid/failed so the Phase-6 notification seam emails the patient.
- Start with a **Mock provider** in dev/CI (deterministic links + a simulate-paid endpoint) so the
  flow is testable before real credentials; wire the Wompi adapter when onboarding completes.

## Onboarding (action for the practice / developer)

- Wompi: register at `wompi.sv` / Banco Agrícola; obtain public/private API keys + webhook secret.
- Tilopay: create merchant account; obtain API credentials from the developers portal.
- Store secrets in user-secrets / env / KMS — never in the repo.
