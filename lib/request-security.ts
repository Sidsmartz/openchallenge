import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// Per-process safeguard; production deployments also need shared rate limiting.
const attempts = new Map<string, { count: number; reset: number }>();

export async function requireUser(request: Request, action: string, limit = 10) {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') || '')?.[1];
  if (!token) return { error: NextResponse.json({ error: 'Sign in required' }, { status: 401 }) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { error: NextResponse.json({ error: 'Authentication unavailable' }, { status: 503 }) };
  const client = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: { user }, error } = await client.auth.getUser(token);
  if (error || !user) return { error: NextResponse.json({ error: 'Invalid session' }, { status: 401 }) };
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.reset <= now) attempts.delete(key);
  const id = `${action}:${user.id}`;
  const entry = attempts.get(id) || { count: 0, reset: now + 60_000 };
  if (entry.count >= limit) return { error: NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 }) };
  entry.count++;
  attempts.set(id, entry);
  return { user, client };
}

export function validVideoId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 && /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9]+)?$/.test(value);
}
