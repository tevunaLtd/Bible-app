export type BillingProvider = 'paystack' | 'flutterwave' | 'stripe';

export function configuredProvider(): BillingProvider | null {
  const value = (Deno.env.get('BILLING_PROVIDER') || '').toLowerCase();
  return ['paystack', 'flutterwave', 'stripe'].includes(value) ? value as BillingProvider : null;
}

export function providerConfigurationError() {
  return {
    code: 'billing_provider_not_configured',
    message: 'Billing is not configured yet. No payment was initiated.',
  };
}

export function validateReturnUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}
