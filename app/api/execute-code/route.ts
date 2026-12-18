import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/request-security';

const judgeUrl = 'https://judge0-ce.p.rapidapi.com/submissions';
const allowedLanguages = new Set([50, 54, 62, 63, 71]);

export async function POST(request: Request) {
  const auth = await requireUser(request, 'execute-code', 5);
  if (auth.error) return auth.error;

  const apiKey = process.env.RAPIDAPI_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Code execution is not configured.' }, { status: 503 });
  if (Number(request.headers.get('content-length') || 0) > 65536) {
    return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
  }

  try {
    const { sourceCode, languageId } = await request.json();
    if (typeof sourceCode !== 'string' || !sourceCode.trim() || Buffer.byteLength(sourceCode, 'utf8') > 32000 || !allowedLanguages.has(Number(languageId))) {
      return NextResponse.json({ error: 'Invalid code or language.' }, { status: 400 });
    }

    const headers = { 'Content-Type': 'application/json', 'X-RapidAPI-Key': apiKey, 'X-RapidAPI-Host': 'judge0-ce.p.rapidapi.com' };
    const submission = await fetch(judgeUrl, {
      method: 'POST', headers,
      body: JSON.stringify({ source_code: sourceCode, language_id: Number(languageId), stdin: '' }),
      signal: AbortSignal.timeout(10000),
    });
    if (!submission.ok) throw new Error('Submission failed');
    const { token } = await submission.json();
    if (typeof token !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(token)) throw new Error('Invalid submission response');

    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      const response = await fetch(`${judgeUrl}/${encodeURIComponent(token)}`, { headers, signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('Result lookup failed');
      const result = await response.json();
      if (Number(result.status?.id) > 2) {
        const output = result.stdout || result.compile_output || result.stderr || result.message || result.status?.description || 'No output';
        return NextResponse.json({ output: String(output).slice(0, 32000) });
      }
    }
    return NextResponse.json({ error: 'Code execution timed out.' }, { status: 504 });
  } catch (error) {
    console.error('Code execution error:', error);
    return NextResponse.json({ error: 'Code execution failed.' }, { status: 502 });
  }
}
