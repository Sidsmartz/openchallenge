import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { requireUser, validVideoId } from '@/lib/request-security';

interface Subtitle {
  start: number;
  end: number;
  text: string;
}

interface MindmapNode {
  id: string;
  label: string;
  type: 'main' | 'topic' | 'subtopic' | 'detail';
  timestamp?: number;
}

interface MindmapEdge {
  from: string;
  to: string;
}

interface MindmapData {
  nodes: MindmapNode[];
  edges: MindmapEdge[];
}

const DEFAULT_MODEL = 'gemini-2.5-flash';  // ← Update this to a valid model from ListModels

async function callGemini(prompt: string, model = DEFAULT_MODEL): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Gemini API key not configured');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 4096,
      },
    }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Gemini API request failed: ${resp.status} ${text}`);
  }

  const data = await resp.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) {
    throw new Error('No content returned by Gemini');
  }
  return content;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request, 'mindmap', 5);
    if (auth.error) return auth.error;
    const { videoId } = await request.json();
    if (!validVideoId(videoId)) {
      return NextResponse.json({ error: 'Video ID is required' }, { status: 400 });
    }

    let subtitles: Subtitle[] = [];

    // First, try to get subtitles from database
    try {
      const { supabase } = await import('@/lib/supabase');
      const { data: videoData, error: videoError } = await supabase
        .from('videos')
        .select('subtitles')
        .eq('file_path', videoId)
        .single();

      if (!videoError && videoData?.subtitles) {
        subtitles = JSON.parse(videoData.subtitles);
        console.log('✅ Loaded subtitles from database');
      }
    } catch (dbError) {
      console.log('ℹ️ Could not load from database, trying file system');
    }

    // Fallback to file system if database doesn't have subtitles
    if (subtitles.length === 0) {
      const subtitlesDir = path.join(process.cwd(), 'storage', 'subtitles');
      const subtitlePath = path.join(subtitlesDir, `${videoId}.json`);
      
      if (!existsSync(subtitlePath)) {
        return NextResponse.json({ error: 'Subtitles not found. Please generate subtitles first.' }, { status: 404 });
      }

      subtitles = JSON.parse(await readFile(subtitlePath, 'utf-8'));
      console.log('✅ Loaded subtitles from file system');
    }

    if (subtitles.length === 0) {
      return NextResponse.json({ error: 'No subtitles available for this video.' }, { status: 404 });
    }
    const fullTranscript = subtitles.map(s => s.text).join(' ');
    
    // Use more of the transcript for better analysis
    const transcriptToAnalyze = fullTranscript.substring(0, 8000);
    
    const prompt = `You are an expert at creating detailed, hierarchical mindmaps from educational content. Analyze this video transcript and create a comprehensive mindmap structure.

REQUIREMENTS:
1. Identify the main topic/theme of the video
2. Extract 4-7 key topics (major concepts or sections)
3. For each key topic, identify 2-4 subtopics (supporting concepts)
4. For important subtopics, add 1-3 details (specific points, examples, or facts)
5. Create a clear hierarchy: Main Topic → Topics → Subtopics → Details

RULES:
- Use clear, concise labels (3-8 words max)
- Ensure logical connections between nodes
- Focus on the most important concepts
- Return ONLY valid JSON, no markdown formatting

JSON STRUCTURE:
{
  "nodes": [
    {"id": "1", "label": "Main Topic Title", "type": "main"},
    {"id": "2", "label": "First Key Topic", "type": "topic"},
    {"id": "3", "label": "Subtopic of First Topic", "type": "subtopic"},
    {"id": "4", "label": "Specific Detail or Example", "type": "detail"}
  ],
  "edges": [
    {"from": "1", "to": "2"},
    {"from": "2", "to": "3"},
    {"from": "3", "to": "4"}
  ]
}

VIDEO TRANSCRIPT:
${transcriptToAnalyze}

Generate a detailed mindmap with at least 15-25 nodes covering the main concepts, subtopics, and key details from this content.`;

    const generatedText = await callGemini(prompt);

    let jsonText = generatedText.trim();
    if (jsonText.startsWith('```json')) {
      jsonText = jsonText.replace(/```json\n?/, '').replace(/```$/, '');
    } else if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/```/g, '');
    }

    const mindmapData: MindmapData = JSON.parse(jsonText);
    return NextResponse.json({ success: true, mindmap: mindmapData });
  } catch (err) {
    console.error('Error generating mindmap:', err);
    return NextResponse.json(
      { error: 'Failed to generate mindmap', details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
