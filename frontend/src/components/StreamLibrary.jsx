import { useState } from 'react';
import { motion } from 'framer-motion';
import { Film, Play, Sparkles } from 'lucide-react';

function VideoCard({ video, onSelect }) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <motion.button
      type="button"
      onClick={() => onSelect(video)}
      whileHover={{ y: -4, scale: 1.015 }}
      whileTap={{ scale: 0.99 }}
      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
      className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#12141A] text-left transition-colors hover:border-white/[0.18] hover:bg-[#161922] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
    >
      {/* Thumbnail Container */}
      <div
        className={`relative aspect-video w-full overflow-hidden bg-gradient-to-br ${
          video.fallbackGradient || 'from-slate-800 to-zinc-950'
        }`}
      >
        {!imgFailed && video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt={video.title}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-white/20">
            <Film className="h-10 w-10" />
          </div>
        )}

        {/* Subtle gradient scrim for legibility */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />

        {/* Hover Play Center Button */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white backdrop-blur-sm transition-transform duration-200 group-hover:scale-105">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </div>
        </div>

        {/* Top-Left Resolution & New Badges */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="rounded-md border border-white/15 bg-black/70 px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-100 backdrop-blur-sm">
            {video.maxResolution || '1080p HLS'}
          </span>
          {video.isNew && (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-950">
              <Sparkles className="h-2.5 w-2.5" />
              NEW
            </span>
          )}
        </div>

        {/* Bottom-Right Duration Pill */}
        <span className="absolute right-3 bottom-3 rounded-md bg-black/80 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-100 tabular-nums backdrop-blur-sm">
          {video.duration}
        </span>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-100 transition-colors group-hover:text-sky-300">
            {video.title}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
            {video.description}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 font-mono text-[11px] text-zinc-500">
          <span>{video.uploadedAt}</span>
          <span>
            {video.codec} &middot; {video.fileSize}
          </span>
        </div>
      </div>
    </motion.button>
  );
}

export default function StreamLibrary({ videos, onSelectVideo }) {
  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
            Stream Library
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Select any HLS-packaged title to launch the theater player and test adaptive bitrate
            switching.
          </p>
        </div>

        <div className="rounded-full border border-white/[0.08] bg-[#12141A] px-3.5 py-1.5 font-mono text-xs text-zinc-300 tabular-nums">
          {videos.length} {videos.length === 1 ? 'stream' : 'streams'} available
        </div>
      </div>

      {/* Responsive Video Grid */}
      {videos.length === 0 ? (
        <div
          role="status"
          className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#12141A] py-16 text-center"
        >
          <Film className="h-10 w-10 text-zinc-600" />
          <h2 className="mt-3 text-base font-medium text-zinc-200">No videos in library</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Switch to Upload Studio to ingest and transcode your first video.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((video) => (
            <VideoCard key={video.id} video={video} onSelect={onSelectVideo} />
          ))}
        </div>
      )}
    </section>
  );
}
