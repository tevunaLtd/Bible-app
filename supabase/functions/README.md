# Shema Edge Functions

These functions are the trusted boundary for operations that must not run in
the browser.

## Functions

- `billing-checkout`: authenticates the caller, checks `finance.manage` for
  the requested church, validates the plan and return URLs, and refuses to
  initiate payment until a provider adapter is configured.
- `billing-webhook`: reserved for provider-native signature verification and
  idempotent subscription-event processing. It currently refuses all events;
  it cannot be used to mark a payment successful yet.

## Required secrets

Configure these with Supabase secrets, never as `VITE_*` variables:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `BILLING_PROVIDER` (`paystack`, `flutterwave`, or `stripe`)
- `BILLING_WEBHOOK_SECRET`

The provider adapter must be implemented and tested before setting
`BILLING_PROVIDER` in production. Until then, the app remains subscription
non-enforcing and no browser redirect can change subscription state.
