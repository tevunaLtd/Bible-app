import { json, optionsResponse } from '../_shared/cors.ts';
import { configuredProvider } from '../_shared/billing.ts';

// Provider-specific signature verification must be implemented before this
// endpoint is enabled. This function intentionally refuses unsigned or
// un-normalized events so a browser cannot mark a payment successful.
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse();
  if (request.method !== 'POST') return json({ code: 'method_not_allowed' }, 405);

  const provider = configuredProvider();
  if (!provider) return json({ code: 'billing_provider_not_configured', message: 'No billing provider is configured. Event ignored.' }, 503);

  const signature = request.headers.get('x-shema-provider-signature');
  const webhookSecret = Deno.env.get('BILLING_WEBHOOK_SECRET');
  if (!signature || !webhookSecret) return json({ code: 'webhook_not_configured', message: 'Provider webhook verification is not configured.' }, 503);

  // Do not persist the payload until a provider adapter verifies the native
  // signature and normalizes the event into the subscription ledger contract.
  // Keeping this explicit prevents accidental acceptance of a client request.
  return json({ code: 'provider_adapter_pending', message: `${provider} webhook adapter is not enabled yet. No subscription state changed.` }, 501, { 'Cache-Control': 'no-store' });
});
