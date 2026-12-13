# Stripe production configuration

Configure live Stripe keys only in cPanel environment variables or the authenticated Superadmin integration settings. Use separate test and live values. Configure the webhook endpoint as `https://api.shema.jjmgloballtd.com/api/stripe/webhook` and set `STRIPE_WEBHOOK_SECRET` to the signing secret for that endpoint.

Stripe signatures are verified from the raw request body. Subscription event IDs are stored for idempotent processing. Verify live-mode checkout, renewal, failed payment and cancellation in Stripe before enabling subscription enforcement. Revenue analytics remain unavailable where invoice/refund reconciliation is not configured.
