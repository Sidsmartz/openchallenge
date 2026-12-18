import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/request-security";

interface Subtitle {
  start: number;
  end: number;
  text: string;
}

interface TranslationRequest {
  subtitles: Subtitle[];
  targetLanguage: "hi" | "te"; // Hindi or Telugu
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUser(request, "translate-subtitles", 2);
    if (auth.error) return auth.error;

    // Enforce the limit while reading, even when Content-Length is absent or false.
    const reader = request.body?.getReader();
    if (!reader) return NextResponse.json({ error: "Request body is required" }, { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 256_000) {
        await reader.cancel();
        return NextResponse.json({ error: "Request too large" }, { status: 413 });
      }
      chunks.push(value);
    }
    let payload: TranslationRequest;
    try {
      payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const { subtitles, targetLanguage } = payload || {};

    if (!Array.isArray(subtitles) || subtitles.length === 0 || subtitles.length > 500 || subtitles.some(
      (subtitle) => !subtitle || typeof subtitle.text !== "string" || subtitle.text.length > 2000 ||
        typeof subtitle.start !== "number" || !Number.isFinite(subtitle.start) ||
        typeof subtitle.end !== "number" || !Number.isFinite(subtitle.end) || subtitle.end < subtitle.start
    )) {
      return NextResponse.json(
        { error: "Provide up to 500 valid subtitle segments of at most 2,000 characters each" },
        { status: 400 }
      );
    }

    if (!targetLanguage || !["hi", "te"].includes(targetLanguage)) {
      return NextResponse.json(
        { error: "Target language must be 'hi' (Hindi) or 'te' (Telugu)" },
        { status: 400 }
      );
    }

    const languageNames = {
      hi: "Hindi",
      te: "Telugu",
    };

    const languageCodes = {
      hi: "hi",
      te: "te",
    };

    // Use translate.googleapis.com (free, no API key required for small requests)
    const translatedSubtitles: Subtitle[] = [];

    // Translate one at a time with delays to avoid rate limits
    for (let i = 0; i < subtitles.length; i++) {
      const subtitle = subtitles[i];

      try {
        // Use Google Translate API (free tier)
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${languageCodes[targetLanguage]}&dt=t&q=${encodeURIComponent(subtitle.text)}`;

        const response = await fetch(url, {
          method: "GET",
          signal: AbortSignal.timeout(10000),
          headers: {
            "User-Agent": "Mozilla/5.0",
          },
        });

        if (!response.ok) {
          console.error(`Translation API error: ${response.status}`);
          return NextResponse.json({ error: "Translation service is unavailable" }, { status: 502 });
        }

        const data = await response.json();

        // Google Translate API returns nested arrays
        let translatedText = subtitle.text;
        if (data && data[0] && Array.isArray(data[0])) {
          translatedText = data[0].map((item: any) => item[0]).join("");
        }

        translatedSubtitles.push({
          start: subtitle.start,
          end: subtitle.end,
          text: translatedText || subtitle.text,
        });

        // Add delay to avoid rate limiting (200ms between requests)
        if (i < subtitles.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      } catch (error) {
        console.error(`Error translating subtitle ${i}:`, error);
        return NextResponse.json({ error: "Translation service is unavailable" }, { status: 502 });
      }
    }

    return NextResponse.json({
      success: true,
      subtitles: translatedSubtitles,
      language: targetLanguage,
      message: `Subtitles translated to ${languageNames[targetLanguage]}`,
    });
  } catch (error: any) {
    console.error("Error translating subtitles:", error);
    return NextResponse.json(
      {
        error: "Failed to translate subtitles",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
