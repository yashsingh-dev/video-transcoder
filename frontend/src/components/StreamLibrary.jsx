import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Film,
  HardDrive,
  Loader2,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';

const STATUS_STYLES = {
  processed: {
    label: 'processed',
    badge: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
    icon: CheckCircle2,
  },
  processing: {
    label: 'processing',
    badge: 'border-sky-400/35 bg-sky-500/15 text-sky-300',
    icon: Loader2,
  },
  uploaded: {
    label: 'uploaded',
    badge: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-300',
    icon: CheckCircle2,
  },
  uploading: {
    label: 'uploading',
    badge: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
    icon: Loader2,
  },
  failed: {
    label: 'failed',
    badge: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
    icon: XCircle,
  },
};

function formatFileSize(bytes) {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(2)} MB`;
}

function formatDuration(seconds) {
  if (seconds == null) return '—';
  const secs = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')} (${secs}s)`;
}

function formatTimestamp(isoString) {
  if (!isoString) return 'null';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function MetadataField({ label, value, mono = true }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/[0.06] bg-[#0B0D12] px-3 py-2">
      <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
        {label}
      </dt>
      <dd
        className={`mt-0.5 truncate text-xs text-zinc-200 ${
          mono ? 'font-mono' : ''
        }`}
        title={value != null ? String(value) : 'null'}
      >
        {value !== undefined && value !== null && value !== '' ? String(value) : 'null'}
      </dd>
    </div>
  );
}

function VideoRecordCard({ video }) {
  const statusConfig = STATUS_STYLES[video.status] || {
    label: video.status || 'unknown',
    badge: 'border-white/15 bg-white/5 text-zinc-300',
    icon: Film,
  };
  const StatusIcon = statusConfig.icon;
  const isSpinning = video.status === 'processing' || video.status === 'uploading';

  return (
    <article className="rounded-2xl border border-white/[0.08] bg-[#12141A] p-5 transition-colors hover:border-white/[0.15]">
      {/* Card Header: Title, Status, Resolution Pills */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="truncate text-base font-semibold tracking-tight text-zinc-100">
              {video.title}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${statusConfig.badge}`}
            >
              <StatusIcon className={`h-3 w-3 ${isSpinning ? 'animate-spin' : ''}`} />
              {statusConfig.label}
            </span>
          </div>
          {video.description ? (
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              {video.description}
            </p>
          ) : (
            <p className="mt-1.5 text-xs italic text-zinc-600">No description provided</p>
          )}
        </div>

        {/* Summary Pills */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-zinc-300 tabular-nums">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#181B23] px-2.5 py-1">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            {formatDuration(video.durationSeconds)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#181B23] px-2.5 py-1">
            <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
            {formatFileSize(video.fileSize)}
          </span>
        </div>
      </div>

      {/* Resolutions Ladder */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
          Resolutions:
        </span>
        {Array.isArray(video.resolutions) && video.resolutions.length > 0 ? (
          video.resolutions.map((res) => (
            <span
              key={res}
              className="rounded-md border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-300"
            >
              {res}
            </span>
          ))
        ) : (
          <span className="font-mono text-xs text-zinc-500">None yet</span>
        )}
      </div>

      {/* Failure Reason (if any) */}
      {video.failureReason && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span className="font-mono">{video.failureReason}</span>
        </div>
      )}

      {/* Complete MongoDB Document Fields */}
      <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <MetadataField label="_id" value={video._id} />
        <MetadataField label="videoId" value={video.videoId} />
        <MetadataField label="originalFileName" value={video.originalFileName} />
        <MetadataField label="mimeType" value={video.mimeType} />
        <MetadataField
          label="fileSize (bytes)"
          value={
            video.fileSize != null
              ? `${video.fileSize.toLocaleString()} (${formatFileSize(video.fileSize)})`
              : 'null'
          }
        />
        <MetadataField label="s3Bucket" value={video.s3Bucket} />
        <MetadataField label="s3Key" value={video.s3Key} />
        <MetadataField label="masterPlaylistKey" value={video.masterPlaylistKey} />
        <MetadataField label="queuedInRedis" value={String(Boolean(video.queuedInRedis))} />
        <MetadataField label="workerTaskId" value={video.workerTaskId} />
        <MetadataField label="uploadedAt" value={formatTimestamp(video.uploadedAt)} />
        <MetadataField
          label="processingStartedAt"
          value={formatTimestamp(video.processingStartedAt)}
        />
        <MetadataField label="processedAt" value={formatTimestamp(video.processedAt)} />
        <MetadataField label="createdAt" value={formatTimestamp(video.createdAt)} />
        <MetadataField label="updatedAt" value={formatTimestamp(video.updatedAt)} />
      </dl>
    </article>
  );
}

export default function StreamLibrary({
  videos,
  pagination,
  isLoading,
  error,
  onPageChange,
  onRefresh,
}) {
  const page = pagination?.page || 1;
  const limit = pagination?.limit || 20;
  const total = pagination?.total ?? videos.length;
  const totalPages = pagination?.totalPages || 1;
  const startItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(total, (page - 1) * limit + videos.length);

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
            Stream Database Records
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Live paginated records fetched from MongoDB ({limit} videos per page).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#12141A] px-3.5 py-1.5 font-mono text-xs text-zinc-300 tabular-nums">
            <Database className="h-3.5 w-3.5 text-sky-400" />
            {total} {total === 1 ? 'record' : 'records'}
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-[#12141A] px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.2] hover:bg-[#181B23] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div
          role="status"
          aria-busy="true"
          className="space-y-4"
        >
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-2xl border border-white/[0.06] bg-[#12141A]"
            />
          ))}
        </div>
      )}

      {/* Error State */}
      {!isLoading && error && (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-2xl border border-rose-500/30 bg-[#140D10] px-6 py-12 text-center"
        >
          <Server className="h-10 w-10 text-rose-400" />
          <h2 className="mt-3 text-base font-semibold text-zinc-100">
            Failed to load videos from MongoDB
          </h2>
          <p className="mt-1 max-w-md text-xs text-rose-200/80">{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#181B23] px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-[#202430]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && videos.length === 0 && (
        <div
          role="status"
          className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#12141A] py-16 text-center"
        >
          <Film className="h-10 w-10 text-zinc-600" />
          <h2 className="mt-3 text-base font-medium text-zinc-200">
            No videos found in database
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Switch to Upload Studio to upload videos to S3 and MongoDB.
          </p>
        </div>
      )}

      {/* Video Records List */}
      {!isLoading && !error && videos.length > 0 && (
        <>
          <div className="space-y-4">
            {videos.map((video) => (
              <VideoRecordCard key={video.videoId || video._id} video={video} />
            ))}
          </div>

          {/* Pagination Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#12141A] px-5 py-3.5">
            <p className="font-mono text-xs text-zinc-400 tabular-nums">
              Showing <span className="text-zinc-200">{startItem}</span>–
              <span className="text-zinc-200">{endItem}</span> of{' '}
              <span className="text-zinc-200">{total}</span> videos
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!pagination?.hasPrevPage}
                onClick={() => onPageChange(page - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#181B23] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.2] hover:bg-[#202430] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>

              <span className="px-2 font-mono text-xs text-zinc-300 tabular-nums">
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                disabled={!pagination?.hasNextPage}
                onClick={() => onPageChange(page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#181B23] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.2] hover:bg-[#202430] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
