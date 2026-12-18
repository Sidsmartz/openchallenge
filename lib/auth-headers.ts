import { supabase } from '@/lib/supabase';

export async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Please sign in to use this feature.');
  return { Authorization: `Bearer ${session.access_token}` };
}
