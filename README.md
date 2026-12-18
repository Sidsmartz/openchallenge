# OpenChallenge

An education and community platform bringing learning resources, video study tools, and campus conversations together for students, faculty, and alumni.

[Repository](https://github.com/Sidsmartz/openchallenge)

## Highlights

- **Learning hub:** Browse and share educational resources and videos, with features for reporting content.
- **Video transcription:** Generate timestamped subtitles with Whisper, with language selection and an optional translation mode. Generated subtitles are cached locally and the transcription route attempts to save them to the video record for reuse.
- **AI study tools:** Turn transcripts into flashcards and explore mind maps powered by generative AI.
- **Collaborative coding:** Edit code together in shared sessions and run supported languages through Judge0.
- **Community:** Create posts, comment, react, and participate in conversations.
- **Moderation:** Google Perspective API scores content for toxicity; flagged content can enter a moderation queue for admin review. Community reporting and administrative actions support the review process.
- **Campus profiles:** Onboarding and profiles for students, faculty, and alumni, including an alumni approval workflow.
- **Messaging:** Conversations and chat features connect members of the community.

## Built with

Next.js App Router, React, TypeScript, Tailwind CSS, Supabase, Google Gemini, Google Perspective API, and OpenAI Whisper. Video playback uses Video.js.

## Getting started

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/Sidsmartz/openchallenge.git
   cd openchallenge
   npm install
   ```

2. Configure a Supabase project and create `.env.local` with the values needed for the features you want to run:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   GOOGLE_PERSPECTIVE_API_KEY=your_perspective_api_key
   GEMINI_API_KEY=your_gemini_api_key
   RAPIDAPI_KEY=your_rapidapi_key
   ADMIN_EMAILS=admin@example.com
   WHISPER_MODEL=base
   WHISPER_PYTHON=python3
   ```

   See [Supabase setup](SUPABASE_SETUP.md), [video schema](VIDEO_DATABASE_SCHEMA.md), and the other feature documents for database requirements. Keep server API keys private. Perspective API is scheduled to sunset at the end of 2026; its integration will need a replacement.

3. For local transcription, install Python dependencies and FFmpeg. See [Whisper setup](WHISPER_SETUP.md) for details.

   ```bash
   pip install -r requirements.txt
   ffmpeg -version
   ```

4. Start the app:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000. `npm run lint` runs ESLint and `npm run build` creates a production build.

## Project layout

- `app/` — pages and API routes
- `components/` — interface components
- `lib/` — shared utilities and Supabase integrations
- `scripts/transcribe.py` — local Whisper transcription

## Status

This project demonstrates a broad set of learning and community features. Review security, database policies, dependency updates, and deployment configuration before using it with real users or sensitive data.

YouTube downloading is temporarily disabled while its server-side execution and resource controls are redesigned. Community submissions require the moderation service to be available.
