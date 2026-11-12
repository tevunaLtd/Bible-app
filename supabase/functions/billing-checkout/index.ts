import { corsHeaders, json, optionsResponse } from '../_shared/cors.ts';
import { requireUser } from '../_shared/auth.ts';
import { configuredProvider, providerConfigurationError, validateReturnUrl } from '../_shared/billing.ts';

type CheckoutRequest = {
  churchId?: string;
  planCode?: string;
  successUrl?: string;
  cancelUrl?: string;
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse();
  if (request.method !== 'POST') return json({ code: 'method_not_allowed' }, 405);

  try {
    const { client, user } = await requireUser(request);
    const payload = await request.json() as CheckoutRequest;
    const churchId = payload.churchId?.trim();
    const planCode = payload.planCode?.trim();
    if (!churchId || !planCode) return json({ code: 'invalid_request', message: 'churchId and planCode are required.' }, 400);

    const successUrl = validateReturnUrl(payload.successUrl);
    const cancelUrl = validateReturnUrl(payload.cancelUrl);
    if (!successUrl || !cancelUrl) return json({ code: 'invalid_return_url', message: 'Valid successUrl and cancelUrl values are required.' }, 400);

    const { data: allowed, error: permissionError } = await client.rpc('has_church_permission', {
      target_church_id: churchId,
      required_permission: 'finance.manage',
    });
    if (permissionError || allowed !== true) return json({ code: 'forbidden', message: 'You do not have billing permission for this church.' }, 403);

    const { data: plan, error: planError } = await client
      .from('subscription_plans')
      .select('id, code, name, currency, price_minor, billing_interval, is_active')
      .eq('code', planCode)
      .eq('is_active', true)
      .maybeSingle();
    if (planError) return json({ code: 'billing_schema_unavailable', message: 'Subscription plans are not available. Apply the CHMS migration first.' }, 503);
    if (!plan) return json({ code: 'plan_not_found', message: 'The selected subscription plan is not available.' }, 404);

    const provider = configuredProvider();
    if (!provider) return json(providerConfigurationError(), 503);

    // Provider adapters are deliberately not guessed here. Once a provider is
    // selected, its secret-key checkout adapter is added behind this boundary.
    // No browser redirect is ever treated as proof of payment.
    return json({
      code: 'billing_provider_adapter_pending',
      message: `The ${provider} adapter is not enabled in this release. No payment was initiated.`,
      churchId,
      planCode: plan.code,
      requestedBy: user.id,
      returnUrls: { successUrl, cancelUrl },
    }, 501, { 'Cache-Control': 'no-store' });
  } catch (error) {
    return json({ code: 'billing_request_failed', message: error instanceof Error ? error.message : 'Unable to create checkout.' }, 401, { 'Cache-Control': 'no-store' });
  }
});
