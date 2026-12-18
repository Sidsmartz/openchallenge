import { NextResponse } from 'next/server';

// Disabled until downloads can run in an isolated, authenticated worker with
// strict network, file size and resource limits.
export async function POST() {
  return NextResponse.json({ error: 'YouTube downloads are temporarily unavailable.' }, { status: 503 });
}
