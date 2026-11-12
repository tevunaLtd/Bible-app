import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2';

function requiredEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server environment variable: ${name}`);
  return value;
}

export function createUserClient(request: Request): SupabaseClient {
  const authorization = request.headers.get('Authorization') || '';
  return createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
  });
}

export function createAdminClient(): SupabaseClient {
  return createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'));
}

export async function requireUser(request: Request) {
  const client = createUserClient(request);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error('Authentication required');
  return { client, user: data.user as User };
}
