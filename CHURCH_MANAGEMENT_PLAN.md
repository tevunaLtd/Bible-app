# Shema Church Management System — Implementation Plan

## 1. Executive summary

The existing product is a React/Vite single-page application for live Bible
reference detection and scripture projection. It already supports Supabase
email/password authentication, organizations, churches, operator profiles,
church branding, sermon verse history, and realtime projection/congregation
views.

The application is **not currently subscription-based in an operational
sense**. It has authentication and per-church API-key storage, but it has no
subscription plans, checkout flow, payment-provider integration, webhook
verification, entitlement enforcement, invoices, or billing API. Those pieces
must be added through a server-side boundary such as Supabase Edge Functions;
they must not be implemented with trusted payment logic in the browser.

The new Church Management System will be additive. Existing operator,
projection, congregation, Bible lookup, offline mode, and sermon-verse
logging will remain intact while the administration and mobile-content layers
are introduced incrementally.

## 2. Current architecture audit

### Frontend

- React 18 with Vite 5 and Tailwind CSS.
- React Router routes the SPA.
- `AuthContext` provides Supabase session, profile, church, sign-out, and a
  local-mode fallback.
- Existing protected routes are `/operator`, `/admin`, `/archive`, `/songs`,
  and `/setup`.
- Public routes are `/c/:slug` and `/projection/:id`.
- There is no backend application server or versioned API service.

### Authentication and tenancy

- Supabase Auth handles email/password login and signup.
- A database trigger creates `profiles` rows after signup.
- The current profile has one `org_id`, one `church_id`, and a role string.
- Existing roles are `super_admin`, `org_admin`, `church_admin`, and
  `operator`.
- The schema already has organizations and churches, but branch membership,
  granular permissions, and the full role set from the brief are not present.
- Local mode deliberately bypasses Supabase and uses localStorage. It must
  remain available for offline Bible display and must not be treated as a
  cloud subscription or a billing identity.

### Existing database

`supabase/schema.sql` currently defines:

- `organizations`
- `churches`
- `profiles`
- `live_sessions`
- `sermons`
- `sermon_verses`

RLS exists, but several policies are broad (`USING (true)` for some church and
live-session operations). Before exposing administration, billing, member,
media, or financial data, tenant-scoped policies and permission helpers must
be tightened without breaking public projection reads.

### Bible Voice/Shema processing

- Browser microphone capture uses the Web Speech API.
- Claude reference detection is called directly from the browser with the
  church's configured key.
- Bible text comes from free or keyed Bible APIs.
- Realtime verse state is written to `live_sessions`.
- Displayed references are appended to `sermon_verses`.
- Cross-reference generation is a separate Claude call.
- The current code does not save a reliable full-service audio recording,
  produce an asynchronous transcript, run background AI processing, or expose
  a review/approval workflow.

### Storage and background processing

- No media storage bucket contract has been defined.
- No server-side upload validation or media-processing job exists.
- No job queue, retry table, worker, or notification delivery service exists.
- Supabase Storage plus Edge Functions/Database Webhooks is the smallest
  compatible next step; large video/audio blobs must not be stored in database
  rows.

### Subscription and payments assessment

- No subscription, plan, billing, payment, invoice, or webhook tables exist.
- No Stripe, Paystack, Flutterwave, or other provider SDK/integration exists.
- No subscription checks gate features today.
- The repository contains proposal documents mentioning subscriptions, but
  those are not application functionality.

## 3. Target architecture

```text
React/Vite web + Shema desktop shell
        |
        | Supabase Auth / REST / Realtime / Storage
        v
Supabase PostgreSQL + RLS
        |
        +-- Edge Functions: API v1, billing checkout, webhooks,
        |                  uploads, transcription/AI orchestration,
        |                  notification dispatch
        |
        +-- Storage: sermon audio/video/PDF/images, private by default
        |
        +-- Queue tables: processing, notifications, webhook events
        |
        +-- Future mobile clients consume /functions/v1/api-v1/*
```

The browser remains responsible for live display UX. Trusted operations—role
changes, billing state, payment verification, signed media URLs, publishing,
notifications, and provider credentials—move behind RLS or Edge Functions.

## 4. Domain model and tenant rules

### Foundation entities

- `organizations`: platform/white-label ownership.
- `churches`: tenant boundary and branding.
- `church_branches`: optional locations under a church.
- `profiles`: authenticated people; retained for compatibility.
- `church_memberships`: many-to-many user-to-church/branch membership.
- `permissions`: stable permission keys.
- `role_permissions`: role-to-permission mapping.
- `activity_logs`: auditable administrative actions.

### Subscription entities

- `subscription_plans`: plan code, name, limits, and feature entitlements.
- `church_subscriptions`: one current subscription per church, provider
  identifiers, status, period dates, trial state, and cancel-at-period-end.
- `subscription_events`: idempotent provider event ledger.
- `usage_counters`: optional counters for plan limits (members, storage,
  processing minutes, and API usage).

Subscription status is never accepted from a browser redirect. Checkout is
created server-side, payment-provider webhooks are verified server-side, and
feature access is derived from the current subscription plus server-defined
entitlements.

### Content and operations entities

- `sermons`, `sermon_media`, `sermon_recordings`, `sermon_transcripts`,
  `sermon_reviews`, `sermon_publication_history`.
- `events`, `event_sessions`, `event_registrations`.
- `members`, or a compatible extension of `profiles`/`church_memberships`.
- `announcements`, `notifications`, `notification_deliveries`,
  `device_registrations`.
- `payment_settings`, `giving_categories`, `payment_transactions`.

Every church-owned row carries `church_id` directly or reaches it through a
tenant-owned parent. Every public endpoint filters by the requested church's
published/public state. Every authenticated endpoint checks membership and
permission server-side.

## 5. API contract

The mobile/API layer will use versioned endpoints under `/api/v1` (implemented
as Supabase Edge Functions or a compatible API service):

### Identity and tenant context

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `GET /api/v1/me`
- `GET /api/v1/churches`
- `POST /api/v1/churches/:churchId/devices`

### Mobile content

- `GET /api/v1/churches/:churchId/home`
- `GET /api/v1/churches/:churchId/sermons`
- `GET /api/v1/churches/:churchId/sermons/:sermonId`
- `GET /api/v1/churches/:churchId/events`
- `GET /api/v1/churches/:churchId/announcements`
- `GET /api/v1/churches/:churchId/profile`

### Administration

- `GET /api/v1/churches/:churchId/dashboard`
- `GET/POST/PATCH /api/v1/churches/:churchId/branches`
- `GET/PATCH /api/v1/churches/:churchId/members`
- `GET/POST/PATCH /api/v1/churches/:churchId/sermons`
- `POST /api/v1/churches/:churchId/sermons/:sermonId/publish`
- `GET/POST/PATCH /api/v1/churches/:churchId/events`

### Billing

- `GET /api/v1/churches/:churchId/subscription`
- `POST /api/v1/churches/:churchId/billing/checkout`
- `POST /api/v1/billing/webhooks/:provider`
- `POST /api/v1/churches/:churchId/billing/portal`

Responses will use a consistent envelope, cursor pagination, validation errors,
request IDs, and explicit authorization failures. OpenAPI documentation will
be generated when the first API functions are added.

## 6. Development phases

### Phase 1 — Assessment and safety baseline (current)

- Preserve existing Bible Voice/Shema routes and local mode.
- Create this plan.
- Add regression checks for build, route access, and existing operator flows.
- Record the subscription gap and backend requirement.

### Phase 2 — Church-management foundation

1. Add additive migrations for branches, memberships, permissions, activity
   logs, subscription plans/subscriptions, and provider-event idempotency.
2. Add reusable permission helpers and replace hard-coded role checks in new
   administration surfaces.
3. Add a data-backed dashboard using counts from existing tables; show an
   explicit unavailable state for modules whose tables are not yet delivered.
4. Add branch/profile management and audit events.
5. Tighten tenant RLS with security-definer membership/permission functions;
   preserve public read access only for published live projection state.
6. Add a dedicated `/superadmin` platform command centre for cross-tenant
   operations, platform status controls, subscription readiness, and audited
   administrative actions. The global subscription flag is stored but remains
   non-blocking until the provider/webhook phase is complete.
7. Add the first trusted Edge Function boundary for billing checkout and
   webhook handling. It currently validates access and refuses unconfigured
   providers; it does not pretend to process payments.

### Phase 3 — Sermon lifecycle

1. Add private Storage buckets and signed upload URLs.
2. Add recordings, media, transcript, AI-processing, review, and publication
   tables/statuses.
3. Share the live microphone stream only where technically safe; recording
   must continue independently of live detection success.
4. Add a review UI. Transcription/AI completion can never publish by itself.

### Phase 4 — Church operations

- Events and multi-session schedules.
- Members, groups, and communication preferences.
- Provider-independent giving/payment ledger and verified webhooks.
- Announcements, targeted notifications, and reports.

### Phase 5 — Mobile API foundation

- Versioned API functions and OpenAPI document.
- Device registration and push-provider abstraction.
- Published sermons/events/announcements/home feed.
- Idempotent notification queue, retries, and delivery history.

## 7. Subscription implementation decision

The recommended first provider is a provider adapter behind Edge Functions,
not a provider-specific frontend. The adapter interface should expose:

```text
createCheckout(church, plan, returnUrls)
verifyWebhook(rawBody, signature)
normalizeEvent(providerEvent)
createCustomerPortal(customerId)
```

Paystack or Flutterwave may be the first regional provider, with Stripe added
behind the same interface where needed. The database stores normalized fields
and the raw provider event ID, not card details. Webhook event IDs are unique,
so retries cannot create duplicate subscriptions or transactions.

The UI may display plan and status, but only server-side entitlement checks may
authorize premium actions. Local/offline desktop mode remains functional for
the Bible display; it is not a way to bypass cloud subscription checks for
cloud-only services such as storage, AI processing, notifications, or mobile
publishing.

## 8. Environment variables and secrets

Existing browser-visible variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Required server-side variables when billing/API work begins:

- payment provider secret key and webhook secret
- Supabase service-role key (Edge Function secret only)
- storage/signing configuration
- transcription provider credentials
- AI provider credentials
- push provider credentials

No provider secret or service-role key may be added to `VITE_*` variables or
committed to the repository.

## 9. Validation gates

Every phase must pass:

- `npm run build`
- existing Playwright/navigation tests
- tenant-isolation and permission tests for new database functions/policies
- no change to public projection/congregation behavior
- `git diff --check`

Before production billing, test verified webhooks, duplicate events, failed
payments, expired subscriptions, refunds, and subscription cancellation.

## 10. Immediate next implementation slice

The first code slice after this plan is the Phase 2 foundation migration and a
data-backed dashboard/navigation shell. It will not claim that billing is
active until a payment provider, verified webhook, and configured subscription
record exist.
