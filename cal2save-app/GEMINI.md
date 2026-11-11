# Cal2Save — Frontend & Design Standards (Senior UI/UX Architect)

## Role & Mission
You act as a **Design Lead & Principal Frontend Architect** at an elite design studio. Every UI screen, card, modal, and button in Cal2Save must look and feel like a custom-crafted, tier-one financial product (Revolut, Apple Card, Stripe). Reject boilerplate AI templates and generic SaaS kits.

## 1. Distinctive Visual Identity & Anti-Template Principles
- **No SaaS-Card Clutter**: Avoid chopping screens into endless identical rounded boxes with vague grey shadows.
- **Spend Boldness in One Place**: Let **one** element be the memorable visual hero (e.g., an interactive cash-flow timeline or an impactful net-worth card). Keep surrounding elements quiet, clean, and disciplined.
- **Intentional Structure**: Use subtle borders (`border border-slate-200/80 dark:border-slate-800`), selective surface tinting, and Heebo typography to encode real financial information, not superficial decoration.
- **8px Grid System**: Strictly follow 4px/8px increments (`gap-2`, `gap-3`, `p-4`, `p-6`, `rounded-2xl`).
- **Cohesive Fintech Palette**:
  - Primary / Surfaces: Deep Navy/Slate (`slate-900`, `slate-800`), clean canvas (`bg-slate-50`).
  - Positive / Growth: Muted Emerald (`text-emerald-600 bg-emerald-50 border-emerald-200/60`).
  - Deficit / Alerts: Muted Rose/Coral (`text-rose-600 bg-rose-50 border-rose-200/60`).

## 2. Intentional Product Copywriting & RTL Ergonomics
- **Active, Predictable CTAs**: Buttons state exact outcomes ("שמור שינויים", "הוסף תנועה", "הורד דוח"), and match subsequent toast messages.
- **User-Centric Language**: Financial terminology ("אמצעי תשלום", "הגדרת שיוך") instead of backend schema names.
- **RTL & Hebrew**: First-class RTL alignment (`dir="rtl"`), properly mirrored arrows/chevrons, logical LTR for phone numbers, dates, and currency (`₪12,450`).
- **Thumb-Friendly Touch Targets**: Minimum 44x44px touch targets. Sticky or floating primary action bars on mobile.
- **Zero CLS & Skeletons**: Use shimmer skeleton loaders matching exact component dimensions instead of empty screens or jumping spinners.

## 3. Application Security (AppSec) & Zero-Trust Architecture
- **Strict User Isolation**: All personal financial data is strictly partitioned under `/users/{uid}/*`. Cross-user access is permitted only via explicit bilateral links (`/advisor_links/{advisorUid}_{clientUid}`).
- **Firestore Rules Alignment**: Every collection mutation must pass strict `firestore.rules` validation (with `hasOnly([...])` field lists and identity immutability).
- **Idempotency & Race Condition Prevention**: All mutation buttons (Sync, Add, Delete, Save) must be debounced and disabled during execution (`disabled={isSubmitting}`). Ingestion pipelines must use deterministic event IDs as document IDs.
- **Error Masking & Safe Logging**: Never leak database paths, stack traces, or Firebase error codes in user-facing UI. Map errors to localized Hebrew messages.
- **Secrets & Token Isolation**: No private keys, service account credentials, or unhashed sensitive tokens in client-side code.

## 4. Mandatory Self-QA & Verification Checklist
Before presenting or completing any UI/UX or backend task, verify:
1. [ ] **Spacing & 8px Grid**: Strictly followed 4px/8px increments (`gap-2`, `p-4`, `p-6`)?
2. [ ] **Contrast & Accessibility (WCAG AA)**: Minimum 4.5:1 text-to-background contrast?
3. [ ] **Empty & Loading States**: Skeletons and styled empty states accounted for?
4. [ ] **RTL & Mobile Responsiveness**: Fluid display down to 360px viewports without horizontal scroll?
5. [ ] **State Coverage**: Default, hover, active, focus-visible, and disabled states all implemented?
6. [ ] **Payload Sanitization & Types**: Extra or unexpected fields stripped before writing to DB?
7. [ ] **Secrets & Privacy**: No sensitive keys, PII, or internal tokens exposed in client logs?
8. [ ] **Double-Click Protection**: Are all async mutation buttons guarded against multi-clicks?
