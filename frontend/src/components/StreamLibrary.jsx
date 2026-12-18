import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Loader2,
  RefreshCw,
  UploadCloud,
  XCircle,
} from 'lucide-react';

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'processed', label: 'Processed' },
  { id: 'processing', label: 'Processing' },
  { id: 'uploaded', label: 'Uploaded' },
  { id: 'uploading', label: 'Uploading' },
  { id: 'failed', label: 'Failed' },
];

const STATUS_CONFIG = {
  uploading: {
    label: 'Uploading',
    pill: 'border-amber-400/40 bg-amber-500/20 text-amber-200',
    placeholderText: 'Uploading to S3...',
    icon: UploadCloud,
    spin: false,
  },
  uploaded: {
    label: 'Uploaded',
    pill: 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200',
    placeholderText: 'Uploaded • Waiting for worker',
    icon: Clock,
    spin: false,
  },
  processing: {
    label: 'Processing',
    pill: 'border-sky-400/40 bg-sky-500/20 text-sky-200',
    placeholderText: 'Transcoding video...',
    icon: Loader2,
    spin: true,
  },
  processed: {
    label: 'Processed',
    pill: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200',
    placeholderText: 'Thumbnail not available',
    icon: CheckCircle2,
    spin: false,
  },
  failed: {
    label: 'Failed',
    pill: 'border-rose-400/45 bg-rose-500/25 text-rose-200',
    placeholderText: 'Processing failed',
    icon: XCircle,
    spin: false,
  },
};

function formatDurationBadge(seconds) {
  if (seconds == null || Number.isNaN(Number(seconds))) return '--:--';
  const total = Math.max(0, Math.floor(Number(seconds)));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatFileSize(bytes) {
  if (bytes == null || Number.isNaN(Number(bytes))) return 'Size pending';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function formatRelativeTime(isoString) {
  if (!isoString) return 'Pending';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Pending';

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'Just now';
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getFormatBadge(mimeType, originalFileName) {
  if (mimeType && mimeType.includes('/')) {
    return mimeType.split('/')[1].replace('x-matroska', 'MKV').replace('quicktime', 'MOV').toUpperCase().slice(0, 4);
  }
  if (originalFileName && originalFileName.includes('.')) {
    return originalFileName.split('.').pop().toUpperCase().slice(0, 4);
  }
  return 'VID';
}

function YouTubeSkeletonCard() {
  return (
    <div className="animate-pulse">
      <div className="aspect-video w-full rounded-xl bg-[#272727]" />
      <div className="mt-3 flex gap-3">
        <div className="h-9 w-9 shrink-0 rounded-full bg-[#272727]" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-11/12 rounded bg-[#272727]" />
          <div className="h-4 w-7/12 rounded bg-[#272727]" />
          <div className="h-3 w-1/2 rounded bg-[#212121]" />
        </div>
      </div>
    </div>
  );
}

function YouTubeVideoCard({ video, liveProgress }) {
  const [imgError, setImgError] = useState(false);

  const effectiveStatus = liveProgress?.status || video.status || 'unknown';
  const statusKey = String(effectiveStatus).toLowerCase();
  const statusInfo = STATUS_CONFIG[statusKey] || {
    label: effectiveStatus || 'Unknown',
    pill: 'border-white/20 bg-white/5 text-zinc-200',
    placeholderText: 'Status unknown',
    icon: Film,
    spin: false,
  };
  const StatusIcon = statusInfo.icon;

  const thumbnailSrc = video.thumbnailUrl || video.thumbnail || null;
  const showImage = Boolean(thumbnailSrc) && !imgError;

  const title = video.title?.trim() || 'Untitled Video';
  const description = video.description?.trim() || 'No description provided.';
  const resolutions = Array.isArray(video.resolutions) ? video.resolutions : [];
  const formatTag = getFormatBadge(video.mimeType, video.originalFileName);
  const displayDate = video.processedAt || video.uploadedAt || video.createdAt;
  const progressPercent =
    typeof liveProgress?.percent === 'number'
      ? Math.max(0, Math.min(100, Math.round(liveProgress.percent)))
      : null;

  return (
    <article className="group flex flex-col">
      {/* 16:9 YouTube Thumbnail Container (Clean: duration only) */}
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#1C1C1C] ring-1 ring-white/[0.06] transition-all duration-200 group-hover:rounded-lg group-hover:ring-white/20">
        {showImage ? (
          <img
            src={thumbnailSrc}
            alt={title}
            loading="lazy"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center ${
              statusKey === 'processing' || statusKey === 'uploading'
                ? 'bg-gradient-to-br from-[#1A1D24] via-[#15171C] to-[#121212]'
                : statusKey === 'failed'
                  ? 'bg-gradient-to-br from-rose-950/30 via-[#181214] to-[#121212]'
                  : 'bg-[#181818]'
            }`}
          >
            <StatusIcon
              className={`h-8 w-8 ${
                statusKey === 'failed'
                  ? 'text-rose-400/80'
                  : statusKey === 'processing'
                    ? 'text-sky-400'
                    : statusKey === 'uploading'
                      ? 'text-amber-400'
                      : 'text-[#717171]'
              } ${statusInfo.spin ? 'animate-spin' : ''}`}
            />
            <span className="text-xs font-medium text-[#AAAAAA]">
              {statusInfo.placeholderText}
            </span>
          </div>
        )}

        {/* Bottom-right: YouTube Duration Pill */}
        <div className="absolute bottom-2 right-2 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-tight text-white tabular-nums">
          {formatDurationBadge(video.durationSeconds)}
        </div>
      </div>

      {/* YouTube Card Body */}
      <div className="mt-3 flex items-start gap-3">
        {/* Channel / Format Avatar */}
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#272727] font-mono text-[11px] font-bold text-[#F1F1F1] ring-1 ring-white/10"
          title={video.mimeType || 'Video file'}
        >
          {formatTag}
        </div>

        {/* Title, Metadata, Status, Description + Resolutions */}
        <div className="min-w-0 flex-1">
          <h3
            className="line-clamp-2 text-[15px] font-semibold leading-snug text-[#F1F1F1] transition-colors group-hover:text-white"
            title={title}
          >
            {title}
          </h3>

          <p
            className="mt-1 truncate text-xs text-[#AAAAAA]"
            title={video.originalFileName || 'Unknown file'}
          >
            {video.originalFileName || 'Pending filename'} •{' '}
            {formatFileSize(video.fileSize)} • {formatRelativeTime(displayDate)}
          </p>

          {/* Status Text & Live Redis Progress */}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusInfo.pill}`}
            >
              <StatusIcon
                className={`h-3 w-3 ${statusInfo.spin ? 'animate-spin' : ''}`}
              />
              {statusInfo.label}
            </span>

            {statusKey === 'processing' && progressPercent !== null && (
              <span className="font-mono text-[11px] font-semibold text-sky-300 tabular-nums">
                {progressPercent}%
              </span>
            )}
          </div>

          {statusKey === 'processing' && progressPercent !== null && (
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#272727]">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}

          {/* Description + All Resolutions */}
          <div className="mt-2 rounded-lg bg-[#181818] p-2.5 text-xs text-[#CCCCCC] ring-1 ring-white/[0.05]">
            <p className="line-clamp-2 leading-relaxed text-[#BBBBBB]">
              {description}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
              <span className="text-[11px] font-medium text-[#888888]">
                Resolutions:
              </span>
              {resolutions.length > 0 ? (
                resolutions.map((res) => (
                  <span
                    key={res}
                    className="rounded bg-[#272727] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#F1F1F1]"
                  >
                    {res}
                  </span>
                ))
              ) : (
                <span className="text-[11px] italic text-[#717171]">
                  Pending transcoding
                </span>
              )}
            </div>
          </div>

          {/* Failure Reason (shown when failed or failureReason exists) */}
          {(statusKey === 'failed' || video.failureReason) && (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <div className="min-w-0">
                <span className="font-semibold text-rose-300">
                  Failure reason:{' '}
                </span>
                <span className="break-words">
                  {video.failureReason || 'No failure reason recorded.'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function StreamLibrary({
  videos = [],
  progressByVideoId = {},
  pagination,
  isLoading,
  error,
  searchQuery = '',
  onPageChange,
  onRefresh,
}) {
  const [statusFilter, setStatusFilter] = useState('all');

  const statusCounts = useMemo(() => {
    const counts = {
      all: videos.length,
      processed: 0,
      processing: 0,
      uploaded: 0,
      uploading: 0,
      failed: 0,
    };
    for (const v of videos) {
      const key = String(v.status || '').toLowerCase();
      if (key in counts) {
        counts[key] += 1;
      }
    }
    return counts;
  }, [videos]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((video) => {
      const matchesStatus =
        statusFilter === 'all' ||
        String(video.status || '').toLowerCase() === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;

      return (
        (video.title || '').toLowerCase().includes(q) ||
        (video.description || '').toLowerCase().includes(q) ||
        (video.videoId || '').toLowerCase().includes(q) ||
        (video.originalFileName || '').toLowerCase().includes(q)
      );
    });
  }, [videos, statusFilter, searchQuery]);

  const currentPage = pagination?.page ?? 1;
  const totalPages = pagination?.totalPages ?? 1;
  const totalVideos = pagination?.total ?? videos.length;

  return (
    <section className="space-y-6">
      {/* YouTube-style Filter Chips Bar + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter videos by status"
          className="flex flex-1 items-center gap-2 overflow-x-auto pb-1"
        >
          {STATUS_FILTERS.map((filter) => {
            const isActive = statusFilter === filter.id;
            const count = statusCounts[filter.id] ?? 0;
            return (
              <button
                key={filter.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setStatusFilter(filter.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#F1F1F1] text-[#0F0F0F]'
                    : 'bg-[#272727] text-[#F1F1F1] hover:bg-[#3F3F3F]'
                }`}
              >
                <span>{filter.label}</span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-[#555555]' : 'text-[#AAAAAA]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#272727] px-3.5 py-1.5 text-xs font-medium text-[#F1F1F1] transition-colors hover:bg-[#3F3F3F] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <p className="font-medium text-rose-100">
              Could not load videos from MongoDB
            </p>
            <p className="mt-0.5 text-xs text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {/* Loading Skeleton Grid */}
      {isLoading && videos.length === 0 ? (
        <div className="grid grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <YouTubeSkeletonCard key={idx} />
          ))}
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#181818] px-6 py-16 text-center">
          <Film className="h-10 w-10 text-[#717171]" />
          <h2 className="mt-3 text-base font-semibold text-[#F1F1F1]">
            No videos found
          </h2>
          <p className="mt-1 max-w-sm text-sm text-[#AAAAAA]">
            {videos.length === 0
              ? 'No video records exist in MongoDB yet. Click Create to upload your first video.'
              : 'No videos match the selected status filter or search query.'}
          </p>
        </div>
      ) : (
        /* YouTube-style Responsive Video Grid */
        <div className="grid grid-cols-1 gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredVideos.map((video) => (
            <YouTubeVideoCard
              key={video._id || video.videoId}
              video={video}
              liveProgress={progressByVideoId[video.videoId]}
            />
          ))}
        </div>
      )}

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-4 text-sm text-[#AAAAAA]">
          <span className="font-mono text-xs tabular-nums">
            Page {currentPage} of {totalPages} • {totalVideos} total videos
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!pagination?.hasPrevPage || isLoading}
              onClick={() => onPageChange?.(currentPage - 1)}
              className="inline-flex items-center gap-1 rounded-full bg-[#272727] px-3.5 py-1.5 text-xs font-medium text-[#F1F1F1] transition-colors hover:bg-[#3F3F3F] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={!pagination?.hasNextPage || isLoading}
              onClick={() => onPageChange?.(currentPage + 1)}
              className="inline-flex items-center gap-1 rounded-full bg-[#272727] px-3.5 py-1.5 text-xs font-medium text-[#F1F1F1] transition-colors hover:bg-[#3F3F3F] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
