import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { API_BASE_URL } from '../../config/constants';
import { fetchVideoById } from '../../api';
import ShakaVideoPlayer from './ShakaVideoPlayer';

const STATUS_BADGES = {
  uploading: {
    label: 'Uploading',
    pill: 'border-amber-400/40 bg-amber-500/20 text-amber-200',
    icon: UploadCloud,
    spin: false,
  },
  uploaded: {
    label: 'Uploaded',
    pill: 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200',
    icon: Clock,
    spin: false,
  },
  processing: {
    label: 'Processing',
    pill: 'border-sky-400/40 bg-sky-500/20 text-sky-200',
    icon: Loader2,
    spin: true,
  },
  processed: {
    label: 'Processed',
    pill: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200',
    icon: CheckCircle2,
    spin: false,
  },
  failed: {
    label: 'Failed',
    pill: 'border-rose-400/45 bg-rose-500/25 text-rose-200',
    icon: XCircle,
    spin: false,
  },
};

function formatDuration(seconds) {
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

function formatDate(isoString) {
  if (!isoString) return 'Pending';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Pending';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getFormatTag(mimeType) {
  if (mimeType && mimeType.includes('/')) {
    return mimeType
      .split('/')[1]
      .replace('x-matroska', 'MKV')
      .replace('quicktime', 'MOV')
      .toUpperCase()
      .slice(0, 4);
  }
  return 'VID';
}

export default function VideoWatchPage({
  videoId,
  initialVideo = null,
  relatedVideos = [],
  onBack,
  onSelectVideo,
}) {
  const [video, setVideo] = useState(initialVideo);
  const [isLoading, setIsLoading] = useState(!initialVideo);
  const [error, setError] = useState('');
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetchVideoById(videoId, { signal: controller.signal })
      .then((payload) => {
        if (payload?.video) {
          setVideo(payload.video);
          setImgError(false);
          setError('');
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err?.message || 'Unable to load video details.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [videoId]);

  const statusKey = String(video?.status || 'unknown').toLowerCase();
  const statusInfo = STATUS_BADGES[statusKey] || {
    label: video?.status || 'Unknown',
    pill: 'border-white/20 bg-white/5 text-zinc-200',
    icon: Film,
    spin: false,
  };
  const StatusIcon = statusInfo.icon;

  const thumbnailSrc = video?.thumbnailUrl || null;
  const showThumbnail = Boolean(thumbnailSrc) && !imgError;
  const manifestUrl = video?.drmEnabled && video?.dashUrl ? video.dashUrl : video?.streamUrl;
  const isPlayable = statusKey === 'processed' && Boolean(manifestUrl);
  const licenseUrl =
    video?.drmEnabled && video?.licensePath
      ? `${API_BASE_URL}${video.licensePath}`
      : null;
  const resolutions = Array.isArray(video?.resolutions) ? video.resolutions : [];
  const upNext = relatedVideos.filter((v) => v.videoId !== videoId).slice(0, 10);

  return (
    <section className="space-y-4">
      {/* Back Navigation */}
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-full bg-[#272727] px-3.5 py-1.5 text-sm font-medium text-[#F1F1F1] transition-colors hover:bg-[#3F3F3F]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Feed</span>
        </button>
      </div>

      {error && !video ? (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-4 text-sm text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold text-rose-100">Could not load video</p>
            <p className="mt-0.5 text-xs text-rose-300/90">{error}</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Primary Column: 16:9 Stage + Title + Description */}
          <div className="space-y-4 lg:col-span-8">
            {/* 16:9 Shaka Player (ClearKey DRM DASH + legacy HLS) or Status Placeholder */}
            {isPlayable ? (
              <ShakaVideoPlayer
                key={manifestUrl}
                manifestUrl={manifestUrl}
                posterUrl={video.thumbnailUrl}
                title={video.title}
                drmEnabled={Boolean(video.drmEnabled)}
                drmSystem={video.drmSystem || 'org.w3.clearkey'}
                licenseUrl={licenseUrl}
                fallbackDuration={video.durationSeconds}
              />
            ) : (
              <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black ring-1 ring-white/10">
                {isLoading && !video ? (
                  <div className="flex h-full w-full animate-pulse items-center justify-center bg-[#181818]">
                    <Loader2 className="h-8 w-8 animate-spin text-[#717171]" />
                  </div>
                ) : showThumbnail ? (
                  <>
                    <img
                      src={thumbnailSrc}
                      alt={video?.title || 'Video thumbnail'}
                      onError={() => setImgError(true)}
                      className="h-full w-full object-cover opacity-80"
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45">
                      <StatusIcon
                        className={`h-9 w-9 text-white ${statusInfo.spin ? 'animate-spin' : ''}`}
                      />
                      <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-medium text-[#F1F1F1] backdrop-blur-sm">
                        {statusKey === 'processed'
                          ? 'Loading stream...'
                          : `Video is ${statusInfo.label.toLowerCase()}`}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#161616] px-4 text-center">
                    <StatusIcon
                      className={`h-10 w-10 text-[#888888] ${statusInfo.spin ? 'animate-spin' : ''}`}
                    />
                    <p className="text-sm font-medium text-[#CCCCCC]">
                      {statusInfo.label}
                    </p>
                    <p className="text-xs text-[#888888]">
                      Playback will be available once transcoding finishes
                    </p>
                  </div>
                )}

                {video && (
                  <div className="absolute bottom-3 right-3 rounded bg-black/85 px-2 py-0.5 font-mono text-xs font-semibold text-white tabular-nums">
                    {formatDuration(video.durationSeconds)}
                  </div>
                )}
              </div>
            )}

            {/* Title & Metadata */}
            {video && (
              <>
                <h1 className="text-xl font-bold tracking-tight text-[#F1F1F1] sm:text-2xl">
                  {video.title?.trim() || 'Untitled Video'}
                </h1>

                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#272727] font-mono text-xs font-bold text-[#F1F1F1] ring-1 ring-white/10">
                      {getFormatTag(video.mimeType)}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#F1F1F1]">
                        StreamForge Video
                      </p>
                      <p className="text-xs text-[#AAAAAA]">
                        {formatFileSize(video.fileSize)} • Uploaded{' '}
                        {formatDate(video.uploadedAt || video.createdAt)}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusInfo.pill}`}
                  >
                    <StatusIcon
                      className={`h-3.5 w-3.5 ${statusInfo.spin ? 'animate-spin' : ''}`}
                    />
                    {statusInfo.label}
                  </span>
                </div>

                {/* YouTube-style Description Box */}
                <div className="space-y-3 rounded-xl bg-[#272727]/70 p-4 text-sm text-[#F1F1F1]">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#CCCCCC]">
                    <span>Video ID:</span>
                    <code className="rounded bg-black/40 px-2 py-0.5 font-mono text-[11px] text-[#F1F1F1]">
                      {video.videoId}
                    </code>
                    {video.processedAt && (
                      <span className="text-[#AAAAAA]">
                        • Processed {formatDate(video.processedAt)}
                      </span>
                    )}
                  </div>

                  <p className="whitespace-pre-wrap leading-relaxed text-[#E5E5E5]">
                    {video.description?.trim() || 'No description provided.'}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
                    <span className="text-xs font-medium text-[#AAAAAA]">
                      Resolutions:
                    </span>
                    {resolutions.length > 0 ? (
                      resolutions.map((res) => (
                        <span
                          key={res}
                          className="rounded-md bg-[#181818] px-2 py-0.5 font-mono text-xs font-medium text-[#F1F1F1]"
                        >
                          {res}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs italic text-[#888888]">
                        {isLoading ? 'Loading...' : 'Pending transcoding'}
                      </span>
                    )}
                  </div>

                  {(statusKey === 'failed' || video.failureReason) && (
                    <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <div>
                        <span className="font-semibold text-rose-300">
                          Failure reason:{' '}
                        </span>
                        <span>
                          {video.failureReason || 'No failure reason recorded.'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Right Sidebar: Up Next */}
          <aside className="space-y-3 lg:col-span-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#AAAAAA]">
              Up Next
            </h2>
            {upNext.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#181818] p-4 text-xs text-[#888888]">
                No other videos loaded in the feed.
              </div>
            ) : (
              <div className="space-y-3">
                {upNext.map((item) => (
                  <button
                    key={item.videoId}
                    type="button"
                    onClick={() => onSelectVideo?.(item)}
                    className="group flex w-full gap-2.5 rounded-xl p-1.5 text-left transition-colors hover:bg-[#272727]/60"
                  >
                    <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg bg-[#1C1C1C]">
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title || 'Video'}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-[#181818] text-[#717171]">
                          <Film className="h-5 w-5" />
                        </div>
                      )}
                      <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                        {formatDuration(item.durationSeconds)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium text-[#F1F1F1] group-hover:text-white">
                        {item.title?.trim() || 'Untitled Video'}
                      </p>
                      <p className="mt-1 text-xs text-[#AAAAAA]">
                        {item.status} • {formatFileSize(item.fileSize)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
