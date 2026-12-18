import { NextRequest } from 'next/server';
import { POST as analyze } from '@/lib/perspective';

interface ToxicityScores {
  TOXICITY: number;
  SEVERE_TOXICITY: number;
  IDENTITY_ATTACK: number;
  INSULT: number;
  PROFANITY: number;
  THREAT: number;
}

interface ModerationResult {
  scores: ToxicityScores;
  shouldFlag: boolean;
  isAvailable: boolean;
  flaggedReason?: string;
}

const TOXICITY_THRESHOLD = 0.7;

export async function analyzeContent(text: string): Promise<ModerationResult> {
  try {
    const response = await analyze(new NextRequest('http://localhost/api/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    }));

    if (!response.ok) {
      // The caller must reject the submission when analysis is unavailable.
      return {
        scores: {} as ToxicityScores,
        shouldFlag: false,
        isAvailable: false,
      };
    }

    const data = await response.json();
    const scores: ToxicityScores = data.scores;

    // Check if any score exceeds threshold
    const shouldFlag = Object.values(scores).some(
      (score) => score > TOXICITY_THRESHOLD
    );

    // Generate flagged reason if content should be flagged
    let flaggedReason = '';
    if (shouldFlag) {
      const flaggedCategories = Object.entries(scores)
        .filter(([_, score]) => score > TOXICITY_THRESHOLD)
        .map(([category, score]) => `${category} (${(score * 100).toFixed(0)}%)`)
        .join(', ');
      flaggedReason = `Flagged for: ${flaggedCategories}`;
    }

    return {
      scores,
      shouldFlag,
      isAvailable: true,
      flaggedReason,
    };
  } catch (error) {
    console.error('Error analyzing content:', error);
    // The caller must reject the submission when analysis is unavailable.
    return {
      scores: {} as ToxicityScores,
      shouldFlag: false,
      isAvailable: false,
    };
  }
}

export function shouldFlagContent(scores: ToxicityScores): boolean {
  return Object.values(scores).some((score) => score > TOXICITY_THRESHOLD);
}
