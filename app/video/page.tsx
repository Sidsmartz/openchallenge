"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import videojs from "video.js";
import "video.js/dist/video-js.css";
import Sidebar from "@/components/Sidebar";

interface Subtitle {
  start: number;
  end: number;
  text: string;
}

type VideoJSPlayer = ReturnType<typeof videojs>;

export default function VideoPage() {
  const [videoId, setVideoId] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [currentSubtitle, setCurrentSubtitle] = useState<Subtitle | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isGeneratingSubtitles, setIsGeneratingSubtitles] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [subtitleOffset, setSubtitleOffset] = useState(0);
  const [fontSize, setFontSize] = useState(24);
  const [fontFamily, setFontFamily] = useState("Arial");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [notes, setNotes] = useState<any[]>([]);
  const [selectedLanguage, setSelectedLanguage] = useState<string>("auto");
  const [translateToEnglish, setTranslateToEnglish] = useState(false);
  const [translateToLanguage, setTranslateToLanguage] =
    useState<string>("none");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [inputMode, setInputMode] = useState<"upload" | "youtube">("upload");
  const [isTranslating, setIsTranslating] = useState(false);
  const [originalSubtitles, setOriginalSubtitles] = useState<Subtitle[]>([]);
  const [currentSubtitleLanguage, setCurrentSubtitleLanguage] =
    useState<string>("original");

  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<VideoJSPlayer | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const subtitleContainerRef = useRef<HTMLDivElement>(null);

  // Update subtitle display
  const updateSubtitleDisplay = useCallback(
    (currentTime: number) => {
      const subtitle = subtitles.find(
        (sub) => currentTime >= sub.start && currentTime <= sub.end
      );
      setCurrentSubtitle(subtitle || null);
    },
    [subtitles]
  );

  // Initialize video.js player
  useEffect(() => {
    if (videoRef.current && videoUrl && !playerRef.current) {
      const player = videojs(videoRef.current, {
        controls: true,
        responsive: true,
        fluid: true,
        playbackRates: [0.5, 0.75, 1, 1.25, 1.5, 2],
      });

      playerRef.current = player;

      return () => {
        if (playerRef.current) {
          playerRef.current.dispose();
          playerRef.current = null;
        }
      };
    }
  }, [videoUrl]);

  // Handle subtitle updates on timeupdate
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const handleTimeUpdate = () => {
      const currentTime = player.currentTime();
      if (currentTime !== null && currentTime !== undefined) {
        updateSubtitleDisplay(currentTime + subtitleOffset);
      }
    };

    player.on("timeupdate", handleTimeUpdate);

    return () => {
      player.off("timeupdate", handleTimeUpdate);
    };
  }, [subtitles, subtitleOffset, updateSubtitleDisplay]);

  // Handle YouTube URL
  const handleYoutubeSubmit = async () => {
    if (!youtubeUrl.trim()) {
      alert("Please enter a YouTube URL");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    setSubtitles([]);
    setCurrentSubtitle(null);
    setSearchQuery("");
    setSearchResults([]);

    try {
      // Clean up old player
      if (playerRef.current) {
        playerRef.current.dispose();
        playerRef.current = null;
      }

      const response = await fetch("/api/download-youtube", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ youtubeUrl: youtubeUrl.trim() }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to download YouTube video");
      }

      const data = await response.json();
      setVideoId(data.videoId);
      setVideoUrl(data.videoPath);
      setYoutubeUrl("");

      // Try to load existing subtitles
      await loadSubtitles(data.videoId);
    } catch (error) {
      console.error("Error downloading YouTube video:", error);
      alert(
        error instanceof Error
          ? error.message
          : "Failed to download video. Please try again."
      );
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  // Handle file upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("video/")) {
      alert("Please select a valid video file");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    setSubtitles([]);
    setCurrentSubtitle(null);
    setSearchQuery("");
    setSearchResults([]);

    try {
      // Clean up old player
      if (playerRef.current) {
        playerRef.current.dispose();
        playerRef.current = null;
      }

      console.log("📤 Uploading video to Supabase Storage...");

      // Upload video to Supabase Storage
      const { supabase } = await import("@/lib/supabase");
      const fileExt = file.name.split(".").pop();
      const fileName = `${Date.now()}-${Math.random()
        .toString(36)
        .substring(7)}.${fileExt}`;
      const filePath = `${fileName}`;

      console.log("📁 File path:", filePath);

      const { data: uploadData, error: uploadError } = await supabase.storage
        .from("videos")
        .upload(filePath, file, {
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadError) {
        console.error("❌ Upload error:", uploadError);
        throw uploadError;
      }

      console.log("✅ Upload successful:", uploadData);

      // Get public URL
      const {
        data: { publicUrl },
      } = supabase.storage.from("videos").getPublicUrl(filePath);

      console.log("🔗 Public URL:", publicUrl);

      // Save video metadata to database
      const { data: videoData, error: dbError } = await supabase
        .from("videos")
        .insert({
          file_path: filePath,
          file_name: file.name,
          video_url: publicUrl,
        })
        .select()
        .single();

      if (dbError) {
        console.error("❌ Database error:", dbError);
        // Continue anyway, video is uploaded
      } else {
        console.log("✅ Video metadata saved:", videoData);
      }

      setVideoId(filePath);
      setVideoUrl(publicUrl);

      // Try to load existing subtitles from database
      await loadSubtitles(filePath);
    } catch (error) {
      console.error("💥 Error uploading video:", error);
      alert(
        `Failed to upload video: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  // Load subtitles from database
  const loadSubtitles = async (filePath: string) => {
    try {
      console.log("📥 Loading subtitles for:", filePath);
      const { supabase } = await import("@/lib/supabase");

      // First, get the video ID
      const { data: videoData, error: videoError } = await supabase
        .from("videos")
        .select("id")
        .eq("file_path", filePath)
        .single();

      if (videoError || !videoData) {
        console.log("ℹ️ No video found in database");
        return;
      }

      // Load subtitles for this video
      const { data: subtitlesData, error: subtitlesError } = await supabase
        .from("subtitles")
        .select("*")
        .eq("video_id", videoData.id)
        .order("start_time", { ascending: true });

      if (subtitlesError) {
        console.error("❌ Error loading subtitles:", subtitlesError);
        return;
      }

      if (subtitlesData && subtitlesData.length > 0) {
        console.log("✅ Loaded subtitles:", subtitlesData.length);
        const formattedSubtitles = subtitlesData.map((sub) => ({
          start: sub.start_time,
          end: sub.end_time,
          text: sub.text,
        }));
        setSubtitles(formattedSubtitles);
      } else {
        console.log("ℹ️ No subtitles found for this video");
      }
    } catch (error) {
      console.error("💥 Error loading subtitles:", error);
    }
  };

  // Generate subtitles using Whisper
  const generateSubtitles = async () => {
    if (!videoId || !videoUrl) return;

    setIsGeneratingSubtitles(true);
    setSubtitles([]);
    setCurrentSubtitle(null);

    try {
      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers: {
          ...await (await import('@/lib/auth-headers')).authHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          videoId: videoId, // Send the file path/ID
          language: selectedLanguage === "auto" ? null : selectedLanguage,
          translate: translateToEnglish,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to generate subtitles");
      }

      const data = await response.json();
      setSubtitles(data.subtitles);
      setOriginalSubtitles(data.subtitles); // Store original for translation
      setCurrentSubtitleLanguage("original");

      // Save subtitles to database
      await saveSubtitlesToDatabase(videoId, data.subtitles);

      // Update subtitle display if video is playing
      if (playerRef.current && !playerRef.current.paused()) {
        const currentTime = playerRef.current.currentTime();
        if (currentTime !== null && currentTime !== undefined) {
          updateSubtitleDisplay(currentTime + subtitleOffset);
        }
      }
    } catch (error) {
      console.error("Error generating subtitles:", error);
      alert(
        error instanceof Error
          ? error.message
          : "Failed to generate subtitles. Please try again."
      );
    } finally {
      setIsGeneratingSubtitles(false);
    }
  };

  // Translate subtitles
  const translateSubtitles = async (targetLanguage: "hi" | "te") => {
    if (originalSubtitles.length === 0) {
      alert("No subtitles to translate. Generate subtitles first.");
      return;
    }

    setIsTranslating(true);

    try {
      const response = await fetch("/api/translate-subtitles", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...await (await import('@/lib/auth-headers')).authHeaders(),
        },
        body: JSON.stringify({
          subtitles: originalSubtitles,
          targetLanguage,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to translate subtitles");
      }

      const data = await response.json();
      setSubtitles(data.subtitles);
      setCurrentSubtitleLanguage(targetLanguage);

      // Update subtitle display if video is playing
      if (playerRef.current && !playerRef.current.paused()) {
        const currentTime = playerRef.current.currentTime();
        if (currentTime !== null && currentTime !== undefined) {
          updateSubtitleDisplay(currentTime + subtitleOffset);
        }
      }
    } catch (error) {
      console.error("Error translating subtitles:", error);
      alert(
        error instanceof Error
          ? error.message
          : "Failed to translate subtitles. Please try again."
      );
    } finally {
      setIsTranslating(false);
    }
  };

  // Restore original subtitles
  const restoreOriginalSubtitles = () => {
    if (originalSubtitles.length > 0) {
      setSubtitles(originalSubtitles);
      setCurrentSubtitleLanguage("original");
    }
  };

  // Save subtitles to database
  const saveSubtitlesToDatabase = async (
    filePath: string,
    subtitles: Subtitle[]
  ) => {
    try {
      console.log("💾 Saving subtitles to database...");
      const { supabase } = await import("@/lib/supabase");

      // Get the video ID
      const { data: videoData, error: videoError } = await supabase
        .from("videos")
        .select("id")
        .eq("file_path", filePath)
        .single();

      if (videoError || !videoData) {
        console.error("❌ Video not found:", videoError);
        return;
      }

      // Delete existing subtitles for this video
      await supabase.from("subtitles").delete().eq("video_id", videoData.id);

      // Insert new subtitles
      const subtitlesData = subtitles.map((sub) => ({
        video_id: videoData.id,
        start_time: sub.start,
        end_time: sub.end,
        text: sub.text,
        language: selectedLanguage === "auto" ? "en" : selectedLanguage,
      }));

      const { error: insertError } = await supabase
        .from("subtitles")
        .insert(subtitlesData);

      if (insertError) {
        console.error("❌ Error saving subtitles:", insertError);
      } else {
        console.log("✅ Subtitles saved successfully");
      }
    } catch (error) {
      console.error("💥 Error saving subtitles:", error);
    }
  };

  // Load notes/concepts from database
  useEffect(() => {
    loadNotes();
  }, []);

  const loadNotes = async () => {
    try {
      const { supabase } = await import("@/lib/supabase");
      const { data, error } = await supabase
        .from("notes")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && data) {
        setNotes(data);
      }
    } catch (error) {
      console.error("Error loading notes:", error);
    }
  };

  // Search notes/concepts
  const handleSearch = useCallback(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }

    const query = searchQuery.toLowerCase();
    const results = notes.filter((note) =>
      note.title?.toLowerCase().includes(query) ||
      note.content?.toLowerCase().includes(query) ||
      note.subject?.toLowerCase().includes(query)
    );
    setSearchResults(results);
    setShowSearchResults(results.length > 0);
  }, [searchQuery, notes]);

  useEffect(() => {
    const timer = setTimeout(handleSearch, 300);
    return () => clearTimeout(timer);
  }, [handleSearch]);

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!playerRef.current) return;

      // Prevent default for arrow keys and spacebar
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
        e.preventDefault();
      }

      switch (e.key) {
        case 'ArrowLeft':
          seek(-5);
          break;
        case 'ArrowRight':
          seek(5);
          break;
        case 'ArrowUp':
          // Volume up
          const currentVolume = playerRef.current.volume();
          if (currentVolume !== null && currentVolume !== undefined) {
            playerRef.current.volume(Math.min(1, currentVolume + 0.1));
          }
          break;
        case 'ArrowDown':
          // Volume down
          const volume = playerRef.current.volume();
          if (volume !== null && volume !== undefined) {
            playerRef.current.volume(Math.max(0, volume - 0.1));
          }
          break;
        case ' ':
          // Play/Pause
          if (playerRef.current.paused()) {
            playerRef.current.play();
          } else {
            playerRef.current.pause();
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Format time
  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  // Seek controls
  const seek = (seconds: number) => {
    if (playerRef.current) {
      const currentTime = playerRef.current.currentTime();
      const duration = playerRef.current.duration();
      if (
        currentTime !== null &&
        currentTime !== undefined &&
        duration !== null &&
        duration !== undefined
      ) {
        const newTime = Math.max(0, Math.min(duration, currentTime + seconds));
        playerRef.current.currentTime(newTime);
      }
    }
  };

  const jumpTo = (time: number) => {
    if (playerRef.current) {
      const duration = playerRef.current.duration();
      if (duration !== null && duration !== undefined) {
        playerRef.current.currentTime(Math.max(0, Math.min(duration, time)));
      }
    }
  };

  const adjustSubtitleOffset = (seconds: number) => {
    setSubtitleOffset((prev) => prev + seconds);
  };

  return (
    <div className="min-h-screen bg-[#9DC4AA] flex">
      <Sidebar />
      <div className="flex-1 ml-56 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-3xl font-bold text-gray-900 mb-6">
            Video Player with Whisper Subtitles
          </h1>

          {/* File Upload / YouTube */}
          {!videoUrl && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg shadow-lg p-8 mb-6">
              {/* Toggle Buttons */}
              <div className="flex gap-2 mb-6 justify-center">
                <button
                  onClick={() => setInputMode("upload")}
                  className={`px-6 py-2 rounded-lg font-medium transition-colors ${
                    inputMode === "upload"
                      ? "bg-blue-600 text-white"
                      : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
                  }`}
                >
                  Upload File
                </button>
                <button
                  onClick={() => setInputMode("youtube")}
                  className={`px-6 py-2 rounded-lg font-medium transition-colors ${
                    inputMode === "youtube"
                      ? "bg-red-600 text-white"
                      : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
                  }`}
                >
                  YouTube URL
                </button>
              </div>

              {/* Upload Mode */}
              {inputMode === "upload" && (
                <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-12 text-center">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors"
                  >
                    {isUploading ? "Uploading..." : "Choose Video File"}
                  </button>
                  <p className="mt-4 text-gray-600 dark:text-gray-400">
                    Select a video file to upload and play
                  </p>
                </div>
              )}

              {/* YouTube Mode */}
              {inputMode === "youtube" && (
                <div className="border-2 border-dashed border-red-300 dark:border-red-600 rounded-lg p-12">
                  <div className="max-w-2xl mx-auto">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      YouTube Video URL
                    </label>
                    <div className="flex gap-3">
                      <input
                        type="text"
                        value={youtubeUrl}
                        onChange={(e) => setYoutubeUrl(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === "Enter" &&
                          !isUploading &&
                          handleYoutubeSubmit()
                        }
                        placeholder="https://www.youtube.com/watch?v=..."
                        disabled={isUploading}
                        className="flex-1 px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg 
                               bg-white dark:bg-zinc-800 text-gray-900 dark:text-white
                               focus:ring-2 focus:ring-red-500 focus:border-transparent"
                      />
                      <button
                        onClick={handleYoutubeSubmit}
                        disabled={isUploading || !youtubeUrl.trim()}
                        className="px-6 py-3 bg-red-600 hover:bg-red-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors whitespace-nowrap"
                      >
                        {isUploading ? "Downloading..." : "Load Video"}
                      </button>
                    </div>
                    <p className="mt-4 text-sm text-gray-600 dark:text-gray-400 text-center">
                      Paste a YouTube video URL to download and process it
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Video Player */}
          {videoUrl && (
            <div className="space-y-6">
              {/* Video Container */}
              <div
                className="bg-black rounded-lg overflow-hidden relative"
                style={{ aspectRatio: "16/9" }}
              >
                <div data-vjs-player>
                  <video
                    ref={videoRef}
                    className="video-js vjs-big-play-centered"
                    playsInline
                  >
                    <source src={videoUrl} type="video/mp4" />
                    <p className="vjs-no-js">
                      To view this video please enable JavaScript, and consider
                      upgrading to a web browser that
                      <a
                        href="https://videojs.com/html5-video-support/"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        supports HTML5 video
                      </a>
                      .
                    </p>
                  </video>
                </div>

                {/* Custom Subtitle Overlay */}
                {currentSubtitle && (
                  <div
                    ref={subtitleContainerRef}
                    className="absolute bottom-20 left-0 right-0 flex justify-center px-4 pointer-events-none z-10"
                    style={{
                      fontSize: `${fontSize}px`,
                      fontFamily: fontFamily,
                    }}
                  >
                    <div className="bg-black/75 text-white px-4 py-2 rounded-lg max-w-4xl text-center">
                      {currentSubtitle.text}
                    </div>
                  </div>
                )}
              </div>

              {/* Control Panels */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Keyboard Controls Info */}
                <div className="lg:col-span-2 bg-white dark:bg-zinc-900 rounded-lg shadow-lg p-6 space-y-4">
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                    Keyboard Controls
                  </h2>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 bg-gray-50 dark:bg-zinc-800 rounded-lg border-2 border-gray-200 dark:border-gray-700">
                      <div className="flex items-center gap-3 mb-2">
                        <kbd className="px-3 py-1.5 bg-white dark:bg-zinc-900 border-2 border-black rounded text-sm font-bold">←</kbd>
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Rewind 5s</span>
                      </div>
                    </div>
                    
                    <div className="p-4 bg-gray-50 dark:bg-zinc-800 rounded-lg border-2 border-gray-200 dark:border-gray-700">
                      <div className="flex items-center gap-3 mb-2">
                        <kbd className="px-3 py-1.5 bg-white dark:bg-zinc-900 border-2 border-black rounded text-sm font-bold">→</kbd>
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Forward 5s</span>
                      </div>
                    </div>
                    
                    <div className="p-4 bg-gray-50 dark:bg-zinc-800 rounded-lg border-2 border-gray-200 dark:border-gray-700">
                      <div className="flex items-center gap-3 mb-2">
                        <kbd className="px-3 py-1.5 bg-white dark:bg-zinc-900 border-2 border-black rounded text-sm font-bold">↑</kbd>
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Volume Up</span>
                      </div>
                    </div>
                    
                    <div className="p-4 bg-gray-50 dark:bg-zinc-800 rounded-lg border-2 border-gray-200 dark:border-gray-700">
                      <div className="flex items-center gap-3 mb-2">
                        <kbd className="px-3 py-1.5 bg-white dark:bg-zinc-900 border-2 border-black rounded text-sm font-bold">↓</kbd>
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Volume Down</span>
                      </div>
                    </div>
                    
                    <div className="p-4 bg-gray-50 dark:bg-zinc-800 rounded-lg border-2 border-gray-200 dark:border-gray-700 col-span-2">
                      <div className="flex items-center gap-3 mb-2">
                        <kbd className="px-3 py-1.5 bg-white dark:bg-zinc-900 border-2 border-black rounded text-sm font-bold">Space</kbd>
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Play / Pause</span>
                      </div>
                    </div>
                  </div>

                  {/* Generate Subtitles */}
                  {subtitles.length === 0 && (
                    <div className="space-y-3 mt-6 pt-6 border-t-2 border-gray-200 dark:border-gray-700">
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
                        Generate Subtitles
                      </h3>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                          Transcription Language:
                        </label>
                        <select
                          value={selectedLanguage}
                          onChange={(e) => setSelectedLanguage(e.target.value)}
                          disabled={isGeneratingSubtitles}
                          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-zinc-800 text-gray-900 dark:text-white"
                        >
                          <option value="auto">Auto-detect</option>
                          <option value="en">English</option>
                          <option value="es">Spanish</option>
                          <option value="fr">French</option>
                          <option value="de">German</option>
                          <option value="it">Italian</option>
                          <option value="pt">Portuguese</option>
                          <option value="ru">Russian</option>
                          <option value="ja">Japanese</option>
                          <option value="ko">Korean</option>
                          <option value="zh">Chinese</option>
                          <option value="ar">Arabic</option>
                          <option value="hi">Hindi</option>
                          <option value="tr">Turkish</option>
                          <option value="pl">Polish</option>
                          <option value="nl">Dutch</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="translate"
                          checked={translateToEnglish}
                          onChange={(e) =>
                            setTranslateToEnglish(e.target.checked)
                          }
                          disabled={isGeneratingSubtitles}
                          className="w-4 h-4 text-blue-600 rounded"
                        />
                        <label
                          htmlFor="translate"
                          className="text-sm text-gray-700 dark:text-gray-300"
                        >
                          Translate to English
                        </label>
                      </div>

                      <button
                        onClick={generateSubtitles}
                        disabled={isGeneratingSubtitles}
                        className="w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors"
                      >
                        {isGeneratingSubtitles
                          ? "Generating Subtitles with Local Whisper..."
                          : "Generate Subtitles"}
                      </button>
                    </div>
                  )}

                  {subtitles.length > 0 && (
                    <div className="space-y-3 mt-6 pt-6 border-t-2 border-gray-200 dark:border-gray-700">
                      <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
                        <p className="text-sm text-green-800 dark:text-green-300">
                          ✓ Subtitles loaded ({subtitles.length} segments)
                          {currentSubtitleLanguage !== "original" && (
                            <span className="ml-2">
                              - Currently showing:{" "}
                              {currentSubtitleLanguage === "hi"
                                ? "Hindi"
                                : currentSubtitleLanguage === "te"
                                ? "Telugu"
                                : "Original"}
                            </span>
                          )}
                        </p>
                      </div>

                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                        Translate Subtitles
                      </h3>

                      <div className="grid grid-cols-2 gap-3">
                        <button
                          onClick={() => translateSubtitles("hi")}
                          disabled={isTranslating}
                          className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors"
                        >
                          {isTranslating ? "Translating..." : "Translate to Hindi"}
                        </button>

                        <button
                          onClick={() => translateSubtitles("te")}
                          disabled={isTranslating}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors"
                        >
                          {isTranslating ? "Translating..." : "Translate to Telugu"}
                        </button>
                      </div>

                      {currentSubtitleLanguage !== "original" && (
                        <button
                          onClick={restoreOriginalSubtitles}
                          className="w-full px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white font-medium rounded-lg transition-colors"
                        >
                          Restore Original Subtitles
                        </button>
                      )}
                    </div>
                  )}

                  {/* Change Video */}
                  <button
                    onClick={() => {
                      if (playerRef.current) {
                        playerRef.current.dispose();
                        playerRef.current = null;
                      }
                      if (videoUrl && videoUrl.startsWith("blob:")) {
                        URL.revokeObjectURL(videoUrl);
                      }
                      setVideoUrl(null);
                      setVideoId(null);
                      setSubtitles([]);
                      setCurrentSubtitle(null);
                      setSearchQuery("");
                      setSearchResults([]);
                    }}
                    className="w-full px-4 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-900 dark:text-white font-medium rounded-lg transition-colors"
                  >
                    Change Video
                  </button>
                </div>

                {/* Subtitle Controls */}
                <div className="bg-white dark:bg-zinc-900 rounded-lg shadow-lg p-6 space-y-4">
                  <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                    Subtitle Settings
                  </h2>

                  {/* Font Size */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Font Size: {fontSize}px
                    </label>
                    <input
                      type="range"
                      min="12"
                      max="48"
                      value={fontSize}
                      onChange={(e) =>
                        setFontSize(parseInt(e.target.value, 10))
                      }
                      className="w-full"
                    />
                  </div>

                  {/* Font Family */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Font Family:
                    </label>
                    <select
                      value={fontFamily}
                      onChange={(e) => setFontFamily(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-zinc-800 text-gray-900 dark:text-white"
                    >
                      <option value="Arial">Arial</option>
                      <option value="Helvetica">Helvetica</option>
                      <option value="Times New Roman">Times New Roman</option>
                      <option value="Courier New">Courier New</option>
                      <option value="Verdana">Verdana</option>
                      <option value="Georgia">Georgia</option>
                    </select>
                  </div>

                  {/* Subtitle Offset */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Subtitle Timing Offset: {subtitleOffset > 0 ? "+" : ""}
                      {subtitleOffset.toFixed(1)}s
                    </label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => adjustSubtitleOffset(-1)}
                        className="flex-1 px-3 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 rounded-lg text-gray-900 dark:text-white transition-colors"
                      >
                        -1s
                      </button>
                      <button
                        onClick={() => adjustSubtitleOffset(-0.5)}
                        className="flex-1 px-3 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 rounded-lg text-gray-900 dark:text-white transition-colors"
                      >
                        -0.5s
                      </button>
                      <button
                        onClick={() => adjustSubtitleOffset(0.5)}
                        className="flex-1 px-3 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 rounded-lg text-gray-900 dark:text-white transition-colors"
                      >
                        +0.5s
                      </button>
                      <button
                        onClick={() => adjustSubtitleOffset(1)}
                        className="flex-1 px-3 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 rounded-lg text-gray-900 dark:text-white transition-colors"
                      >
                        +1s
                      </button>
                    </div>
                    <button
                      onClick={() => setSubtitleOffset(0)}
                      className="w-full mt-2 px-3 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 rounded-lg text-gray-900 dark:text-white transition-colors"
                    >
                      Reset Offset
                    </button>
                  </div>
                </div>
              </div>

              {/* Search Notes/Concepts */}
              <div className="bg-white dark:bg-zinc-900 rounded-lg shadow-lg p-6">
                <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                  Search Notes & Concepts
                </h2>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search in notes and concepts..."
                  className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-zinc-800 text-gray-900 dark:text-white mb-4"
                />

                {showSearchResults && searchResults.length > 0 && (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {searchResults.map((result, index) => (
                      <div
                        key={index}
                        className="p-3 bg-gray-50 dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700 rounded-lg transition-colors"
                      >
                        <div className="text-sm font-semibold text-gray-900 dark:text-white mb-1">
                          {result.title || result.subject}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                          {result.subject && `Subject: ${result.subject}`}
                        </div>
                        <div className="text-sm text-gray-700 dark:text-gray-300 line-clamp-2">
                          {result.content}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {searchQuery && searchResults.length === 0 && (
                  <p className="text-gray-500 dark:text-gray-400">
                    No notes or concepts found
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
