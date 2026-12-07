import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  Maximize,
  Minimize,
  Pause,
  Play,
  Radio,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ABR_LADDER, QUALITY_BITRATES } from '../data/mockVideos';

const QUALITY_OPTIONS = ['Auto', ...[...ABR_LADDER].reverse()];

function formatTime(totalSeconds) {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function VideoPlayerModal({
  video,
  allVideos,
  onClose,
  onSelectVideo,
  onQualityChange,
}) {
  const playerContainerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState('Auto');
  const [isQualityMenuOpen, setIsQualityMenuOpen] = useState(false);
  const [switchingToast, setSwitchingToast] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const duration = video?.durationSeconds || 240;

  // Simulated playback loop
  useEffect(() => {
    if (!isPlaying) return undefined;
    const interval = setInterval(() => {
      setCurrentTime((prev) => {
        if (prev + 0.25 >= duration) {
          setIsPlaying(false);
          return duration;
        }
        return prev + 0.25;
      });
    }, 250);
    return () => clearInterval(interval);
  }, [isPlaying, duration]);

  // Sync fullscreen state with browser events
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Keyboard shortcuts (Escape to go back, Space to toggle play/pause)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        if (isQualityMenuOpen) {
          setIsQualityMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isQualityMenuOpen, onClose]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  if (!video) return null;

  const progressPct = Math.min(100, (currentTime / duration) * 100);
  const bufferedPct = Math.min(100, progressPct + 18);
  const effectiveResolution = selectedQuality === 'Auto' ? '1080p' : selectedQuality;

  const handleSeek = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const newTime = (clickX / rect.width) * duration;
    setCurrentTime(newTime);
  };

  const handleToggleFullscreen = async () => {
    if (!playerContainerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await playerContainerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked in restricted embeds; ignore gracefully
    }
  };

  const handleQualitySelect = (quality) => {
    setSelectedQuality(quality);
    setIsQualityMenuOpen(false);

    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setSwitchingToast(
      quality === 'Auto' ? 'Switching to Auto (ABR)...' : `Switching to ${quality}...`
    );
    toastTimerRef.current = setTimeout(() => {
      setSwitchingToast('');
    }, 1800);

    if (onQualityChange) {
      onQualityChange(quality, video);
    }
  };

  const otherVideos = allVideos.filter((v) => v.id !== video.id);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Top Bar: Back to Library */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#12141A] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.2] hover:bg-[#181B23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Library</span>
        </button>

        <div className="hidden items-center gap-2 font-mono text-xs text-zinc-400 sm:flex">
          <Radio className="h-3.5 w-3.5 text-emerald-400" />
          <span>HLS Adaptive Stream &middot; master.m3u8</span>
        </div>
      </div>

      {/* Theater-Mode Video Player Container */}
      <div
        ref={playerContainerRef}
        className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-black shadow-2xl"
      >
        {/* Mock Video Viewport */}
        <div
          onClick={() => setIsPlaying((p) => !p)}
          className={`relative aspect-video w-full cursor-pointer select-none overflow-hidden bg-gradient-to-br ${
            video.fallbackGradient || 'from-slate-900 to-black'
          }`}
        >
          {!imgFailed && video.thumbnail && (
            <img
              src={video.thumbnail}
              alt={video.title}
              onError={() => setImgFailed(true)}
              className={`h-full w-full object-cover transition-all duration-700 ${
                isPlaying ? 'scale-[1.03] brightness-95' : 'scale-100 brightness-75'
              }`}
            />
          )}

          {/* Subtle ambient cinema vignette */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/40" />

          {/* Top-Left Live ABR Telemetry Badge */}
          <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 rounded-lg border border-white/15 bg-black/65 px-2.5 py-1 font-mono text-[11px] text-zinc-200 backdrop-blur-md">
            <span
              className={`h-2 w-2 rounded-full ${
                isPlaying ? 'animate-pulse bg-emerald-400' : 'bg-zinc-500'
              }`}
            />
            <span>{selectedQuality === 'Auto' ? `Auto (${effectiveResolution})` : selectedQuality}</span>
            <span className="text-zinc-500">&middot;</span>
            <span className="text-zinc-400">{QUALITY_BITRATES[selectedQuality]}</span>
          </div>

          {/* ABR Switching Toast */}
          <AnimatePresence>
            {switchingToast && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                role="status"
                className="pointer-events-none absolute top-4 right-4 flex items-center gap-2 rounded-lg border border-amber-400/35 bg-black/80 px-3 py-1.5 font-mono text-xs text-amber-300 shadow-lg backdrop-blur-md"
              >
                <span className="h-1.5 w-1.5 animate-ping rounded-full bg-amber-400" />
                <span>{switchingToast}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Center Pause Overlay */}
          <AnimatePresence>
            {!isPlaying && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.15 }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-black/75 text-white shadow-xl backdrop-blur-md">
                  <Play className="ml-1 h-7 w-7 fill-current" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Player Controls */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-20 border-t border-white/[0.08] bg-[#0D0F14]/95 px-4 pt-3 pb-3.5 backdrop-blur-md sm:px-5"
        >
          {/* Seek Bar with Buffer Preview */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Seek video timeline"
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={Math.floor(currentTime)}
            onClick={handleSeek}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') setCurrentTime((t) => Math.min(duration, t + 5));
              if (e.key === 'ArrowLeft') setCurrentTime((t) => Math.max(0, t - 5));
            }}
            className="group relative mb-3 flex h-4 cursor-pointer items-center focus-visible:outline-none"
          >
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.12] transition-all group-hover:h-2">
              {/* Buffered Segment Preview */}
              <div
                style={{ width: `${bufferedPct}%` }}
                className="absolute inset-y-0 left-0 rounded-full bg-white/25 transition-all duration-300"
              />
              {/* Active Playhead */}
              <div
                style={{ width: `${progressPct}%` }}
                className="absolute inset-y-0 left-0 rounded-full bg-sky-400"
              />
            </div>
          </div>

          {/* Control Buttons Row */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              {/* Play / Pause */}
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.08] text-zinc-100 transition-colors hover:bg-white/[0.15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                )}
              </button>

              {/* Volume */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="rounded-lg p-1.5 text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setVolume(val);
                    if (val > 0 && isMuted) setIsMuted(false);
                  }}
                  aria-label="Volume"
                  className="hidden h-1 w-20 cursor-pointer accent-sky-400 sm:block"
                />
              </div>

              {/* Timecode */}
              <div className="font-mono text-xs text-zinc-300 tabular-nums">
                <span>{formatTime(currentTime)}</span>
                <span className="mx-1 text-zinc-600">/</span>
                <span className="text-zinc-400">{video.duration}</span>
              </div>
            </div>

            {/* Right Controls: Quality Gear Menu & Fullscreen */}
            <div className="relative flex items-center gap-2">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsQualityMenuOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={isQualityMenuOpen}
                  aria-label="Stream quality settings"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                    isQualityMenuOpen
                      ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                      : 'border-white/[0.1] bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>{selectedQuality}</span>
                </button>

                {/* Quality Selector Popover */}
                <AnimatePresence>
                  {isQualityMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      role="menu"
                      aria-label="Select stream quality"
                      className="absolute right-0 bottom-11 z-30 w-48 overflow-hidden rounded-xl border border-white/[0.12] bg-[#141720]/95 p-1.5 shadow-2xl backdrop-blur-xl"
                    >
                      <div className="border-b border-white/[0.07] px-2.5 py-1.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                        ABR Quality
                      </div>
                      <div className="mt-1 space-y-0.5">
                        {QUALITY_OPTIONS.map((q) => {
                          const isSelected = selectedQuality === q;
                          return (
                            <button
                              key={q}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isSelected}
                              onClick={() => handleQualitySelect(q)}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                isSelected
                                  ? 'bg-sky-500/20 font-medium text-sky-200'
                                  : 'text-zinc-300 hover:bg-white/[0.07]'
                              }`}
                            >
                              <span className="flex items-center gap-2 font-mono">
                                <span>{q}</span>
                                <span className="text-[10px] text-zinc-500">
                                  {QUALITY_BITRATES[q]}
                                </span>
                              </span>
                              {isSelected && <Check className="h-3.5 w-3.5 text-sky-400" />}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.05] text-zinc-200 transition-colors hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              >
                {isFullscreen ? (
                  <Minimize className="h-4 w-4" />
                ) : (
                  <Maximize className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Below Player: Video Metadata + Compact Up Next Switcher */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Video Info */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#12141A] p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 font-mono text-xs font-medium text-sky-300">
              {selectedQuality === 'Auto' ? `Auto (${effectiveResolution} HLS)` : `${selectedQuality} HLS`}
            </span>
            <span className="rounded-full border border-white/[0.08] bg-[#181B23] px-3 py-1 font-mono text-xs text-zinc-400">
              {video.codec}
            </span>
            <span className="rounded-full border border-white/[0.08] bg-[#181B23] px-3 py-1 font-mono text-xs text-zinc-400">
              {video.uploadedAt}
            </span>
          </div>

          <h1 className="mt-4 text-xl font-semibold tracking-tight text-zinc-100">
            {video.title}
          </h1>
          <p className="mt-2.5 max-w-[70ch] text-sm leading-relaxed text-zinc-400">
            {video.description}
          </p>
        </div>

        {/* Compact List of Other Videos */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#12141A] p-5 lg:col-span-5">
          <h2 className="text-sm font-semibold tracking-tight text-zinc-200">
            Switch Stream
          </h2>
          <div className="mt-3 space-y-2.5">
            {otherVideos.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectVideo(item)}
                className="group flex w-full items-center gap-3 rounded-xl border border-white/[0.06] bg-[#161922]/70 p-2 text-left transition-colors hover:border-white/[0.16] hover:bg-[#1B1F2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              >
                <div
                  className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br ${
                    item.fallbackGradient || 'from-slate-800 to-zinc-950'
                  }`}
                >
                  {item.thumbnail && (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute right-1 bottom-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[10px] text-zinc-100 tabular-nums">
                    {item.duration}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-zinc-100 group-hover:text-sky-300">
                    {item.title}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-zinc-500">
                    {item.maxResolution} &middot; {item.uploadedAt}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
