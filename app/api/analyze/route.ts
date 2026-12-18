import { NextResponse } from 'next/server';

// Moderation runs internally as part of an authenticated submission.
export async function POST() {
  return NextResponse.json({ error: 'Direct analysis is unavailable.' }, { status: 404 });
}
