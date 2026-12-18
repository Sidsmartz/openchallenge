import { NextResponse } from 'next/server';

// Uploads use Supabase Storage directly; this legacy local endpoint is disabled.
export async function POST() {
  return NextResponse.json({ error: 'Local video uploads are unavailable.' }, { status: 410 });
}
