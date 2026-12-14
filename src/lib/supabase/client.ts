import { createBrowserClient } from '@supabase/ssr'

let client: ReturnType<typeof createBrowserClient> | undefined;

export function createClient() {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

  client = createBrowserClient(url, key);

  // Gracefully clear stale local session if refresh token is invalid/missing
  const origGetUser = client.auth.getUser.bind(client.auth);
  client.auth.getUser = async (...args: Parameters<typeof origGetUser>) => {
    try {
      const result = await origGetUser(...args);
      if (
        result.error &&
        (result.error.code === 'refresh_token_not_found' ||
          result.error.message?.includes('Refresh Token'))
      ) {
        await client?.auth.signOut({ scope: 'local' }).catch(() => {});
        return { data: { user: null }, error: null } as any;
      }
      return result;
    } catch (err: any) {
      if (
        err?.code === 'refresh_token_not_found' ||
        err?.message?.includes('Refresh Token')
      ) {
        await client?.auth.signOut({ scope: 'local' }).catch(() => {});
        return { data: { user: null }, error: null } as any;
      }
      throw err;
    }
  };

  return client;
}

