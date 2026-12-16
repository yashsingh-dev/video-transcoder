import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Film,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import {
  ACCEPT_VIDEO_ATTR,
  MAX_BATCH_UPLOAD_FILES,
  MAX_VIDEO_SIZE_BYTES,
  MAX_VIDEO_SIZE_MB,
  MIN_VIDEO_SIZE_BYTES,
  SUPPORTED_FORMAT_LABELS,
  resolveAllowedMimeType,
} from '../config/constants';
import { generateVideoId } from '../utils/videoId';
import {
  failVideoUpload,
  requestBatchPresignedUploads,
  uploadFileToS3,
} from '../services/videoApi';

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function stripExtension(filename) {
  return filename.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
}

function captureVideoThumbnail(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;

    const cleanup = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timeoutId = setTimeout(() => cleanup(null), 3000);

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    video.onloadeddata = () => {
      try {
        const targetTime =
          Number.isFinite(video.duration) && video.duration > 1 ? 0.5 : 0;
        video.currentTime = targetTime;
      } catch {
        cleanup(null);
      }
    };

    video.onseeked = () => {
      try {
        const width = video.videoWidth || 320;
        const height = video.videoHeight || 180;
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = Math.round((320 * height) / width) || 180;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          cleanup(canvas.toDataURL('image/jpeg', 0.75));
          return;
        }
      } catch {
        // Ignore tainted/unsupported canvas error
      }
      cleanup(null);
    };

    video.onerror = () => cleanup(null);
    video.src = objectUrl;
  });
}

export default function UploadStudio({ uploadPhase, onPhaseChange }) {
  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);

  const [queuedFiles, setQueuedFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadedResults, setUploadedResults] = useState([]);

  const isUploadActive =
    uploadPhase === 'preparing' || uploadPhase === 'uploading';

  // Trigger browser confirmation dialog if user tries to close or reload mid-upload
  useEffect(() => {
    if (!isUploadActive) return undefined;

    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isUploadActive]);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleFileSelection = (fileList) => {
    if (uploadPhase !== 'idle') return;
    setFileError('');
    setUploadError('');

    if (!fileList || fileList.length === 0) return;

    const incoming = Array.from(fileList);
    const remainingSlots = MAX_BATCH_UPLOAD_FILES - queuedFiles.length;

    if (remainingSlots <= 0) {
      setFileError(
        `Maximum batch limit reached: you can upload up to ${MAX_BATCH_UPLOAD_FILES} videos at one time.`
      );
      return;
    }

    const errors = [];
    const accepted = [];

    for (const file of incoming) {
      if (accepted.length >= remainingSlots) {
        errors.push(
          `Limit exceeded: you can upload up to ${MAX_BATCH_UPLOAD_FILES} videos at one time. Extra files were skipped.`
        );
        break;
      }

      const mimeType = resolveAllowedMimeType(file);
      if (!mimeType) {
        errors.push(
          `"${file.name}" has an unsupported format (allowed: ${SUPPORTED_FORMAT_LABELS}).`
        );
        continue;
      }

      if (file.size < MIN_VIDEO_SIZE_BYTES) {
        errors.push(
          `"${file.name}" is too small (minimum ${formatFileSize(MIN_VIDEO_SIZE_BYTES)}).`
        );
        continue;
      }

      if (file.size > MAX_VIDEO_SIZE_BYTES) {
        errors.push(
          `"${file.name}" (${formatFileSize(file.size)}) exceeds the ${MAX_VIDEO_SIZE_MB} MB max limit per video.`
        );
        continue;
      }

      accepted.push({
        localId: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        mimeType,
        thumbnailUrl: null,
        title: stripExtension(file.name).slice(0, 120) || 'Untitled Video',
        description: '',
        videoId: '',
        progress: 0,
        loadedBytes: 0,
        status: 'queued',
        error: '',
      });
    }

    if (errors.length > 0) {
      setFileError(errors.join(' '));
    }

    if (accepted.length > 0) {
      setQueuedFiles((prev) => [...prev, ...accepted]);

      // Generate video thumbnails asynchronously in the background
      accepted.forEach((item) => {
        captureVideoThumbnail(item.file).then((thumb) => {
          if (!thumb) return;
          setQueuedFiles((prev) =>
            prev.map((q) =>
              q.localId === item.localId ? { ...q, thumbnailUrl: thumb } : q
            )
          );
        });
      });
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploadPhase !== 'idle') return;
    handleFileSelection(e.dataTransfer.files);
  };

  const handleUpdateItemField = (localId, field, value) => {
    setQueuedFiles((prev) =>
      prev.map((item) =>
        item.localId === localId ? { ...item, [field]: value } : item
      )
    );
  };

  const handleRemoveFile = (localId) => {
    if (uploadPhase !== 'idle') return;
    setFileError('');
    setQueuedFiles((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleClearAll = () => {
    if (uploadPhase !== 'idle') return;
    setFileError('');
    setQueuedFiles([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleReset = () => {
    if (isUploadActive) return;
    setQueuedFiles([]);
    setFileError('');
    setUploadError('');
    setUploadedResults([]);
    onPhaseChange('idle');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCancelUpload = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const startBatchUpload = async (e) => {
    e.preventDefault();
    if (
      uploadPhase !== 'idle' ||
      queuedFiles.length === 0 ||
      queuedFiles.length > MAX_BATCH_UPLOAD_FILES ||
      queuedFiles.some((item) => !item.title.trim())
    ) {
      return;
    }

    setFileError('');
    setUploadError('');

    const itemsWithIds = queuedFiles.map((item) => ({
      ...item,
      videoId: generateVideoId(),
      progress: 0,
      loadedBytes: 0,
      status: 'queued',
      error: '',
    }));
    setQueuedFiles(itemsWithIds);

    try {
      onPhaseChange('preparing');

      const batchPayload = await requestBatchPresignedUploads(
        itemsWithIds.map((item) => ({
          videoId: item.videoId,
          title: item.title.trim(),
          description: item.description.trim(),
          originalFileName: item.file.name,
          mimeType: item.mimeType,
          fileSize: item.file.size,
        }))
      );

      const batchUploads = batchPayload?.uploads || [];
      if (batchUploads.length !== itemsWithIds.length) {
        throw new Error('Batch presigned URL count mismatch from backend.');
      }

      onPhaseChange('uploading');
      const controller = new AbortController();
      abortControllerRef.current = controller;

      // Upload all videos in parallel directly to their S3 pre-signed URLs
      const completedList = await Promise.all(
        itemsWithIds.map(async (item, index) => {
          const presign = batchUploads[index];

          setQueuedFiles((prev) =>
            prev.map((q) =>
              q.localId === item.localId ? { ...q, status: 'uploading' } : q
            )
          );

          try {
            await uploadFileToS3({
              uploadUrl: presign.uploadUrl,
              file: item.file,
              requiredHeaders: presign.requiredHeaders,
              signal: controller.signal,
              onProgress: ({ loaded, percent }) => {
                setQueuedFiles((prev) =>
                  prev.map((q) =>
                    q.localId === item.localId
                      ? { ...q, progress: percent, loadedBytes: loaded }
                      : q
                  )
                );
              },
            });

            setQueuedFiles((prev) =>
              prev.map((q) =>
                q.localId === item.localId
                  ? {
                      ...q,
                      progress: 100,
                      loadedBytes: item.file.size,
                      status: 'uploaded',
                    }
                  : q
              )
            );

            return {
              id: presign.video?.videoId || item.videoId,
              videoId: presign.video?.videoId || item.videoId,
              title: presign.video?.title || item.title.trim(),
              description: presign.video?.description || item.description.trim(),
              s3Key: presign.video?.s3Key,
              status: 'uploaded',
              fileSize: formatFileSize(item.file.size),
              mimeType: item.mimeType,
              uploadedAt: 'Just now',
            };
          } catch (fileErr) {
            const reason = fileErr?.message || 'S3 upload failed.';
            setQueuedFiles((prev) =>
              prev.map((q) =>
                q.localId === item.localId
                  ? { ...q, status: 'failed', error: reason }
                  : q
              )
            );

            try {
              await failVideoUpload(presign.video?.videoId || item.videoId, reason);
            } catch {
              // Best-effort status sync
            }

            throw fileErr;
          }
        })
      );

      abortControllerRef.current = null;
      setUploadedResults(completedList);
      onPhaseChange('done');
    } catch (err) {
      abortControllerRef.current = null;
      const reason = err?.message || 'Batch video upload failed.';
      setUploadError(reason);
      onPhaseChange('failed');
    }
  };

  const totalSize = queuedFiles.reduce((sum, item) => sum + item.file.size, 0);
  const totalLoaded = queuedFiles.reduce((sum, item) => sum + item.loadedBytes, 0);
  const overallPercent =
    totalSize > 0 ? Math.min(100, Math.round((totalLoaded / totalSize) * 100)) : 0;
  const uploadedCount = queuedFiles.filter((item) => item.status === 'uploaded').length;

  const canSubmit =
    queuedFiles.length > 0 &&
    queuedFiles.length <= MAX_BATCH_UPLOAD_FILES &&
    queuedFiles.every((item) => item.title.trim().length > 0) &&
    uploadPhase === 'idle';

  return (
    <section className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#12141A] p-5 sm:p-7">
      {/* Studio Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
            Upload Studio
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Select and upload{' '}
            <strong className="font-medium text-zinc-200">
              up to {MAX_BATCH_UPLOAD_FILES} videos at one time
            </strong>{' '}
            directly to S3 via signed{' '}
            <span className="font-mono text-xs text-zinc-300">PUT</span> URLs (max{' '}
            <strong className="font-medium text-zinc-200">{MAX_VIDEO_SIZE_MB} MB</strong> per
            video).
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 font-mono text-[11px] text-sky-300">
          <Film className="h-3.5 w-3.5" />
          Batch Upload &middot; Max {MAX_BATCH_UPLOAD_FILES}
        </span>
      </div>

      {/* Main Interactive Area */}
      <div className="mt-6 flex-1">
        <AnimatePresence mode="wait">
          {/* IDLE STATE: Multi-File Dropzone + Per-Video Thumbnail & Metadata Cards */}
          {uploadPhase === 'idle' && (
            <motion.form
              key="idle-form"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              onSubmit={startBatchUpload}
              className="space-y-6"
            >
              {/* Multi-File Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={handleDrop}
                className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all duration-200 ${
                  isDragging
                    ? 'scale-[1.01] border-sky-400 bg-sky-500/10'
                    : queuedFiles.length > 0
                      ? 'border-emerald-500/35 bg-emerald-500/[0.03]'
                      : 'border-white/[0.12] bg-[#161922]/60 hover:border-white/[0.24] hover:bg-[#161922]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPT_VIDEO_ATTR}
                  onChange={(e) => handleFileSelection(e.target.files)}
                  className="sr-only"
                  id="video-file-input"
                />

                <motion.div
                  animate={isDragging ? { y: -4, scale: 1.06 } : { y: 0, scale: 1 }}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#1D212C] text-sky-400 shadow-sm"
                >
                  <UploadCloud className="h-5 w-5" />
                </motion.div>

                <p className="mt-3.5 text-sm font-medium text-zinc-100">
                  Drag &amp; drop multiple video files here
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  {SUPPORTED_FORMAT_LABELS} &middot; Max {MAX_VIDEO_SIZE_MB} MB per video &middot; Up
                  to {MAX_BATCH_UPLOAD_FILES} videos at once
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={queuedFiles.length >= MAX_BATCH_UPLOAD_FILES}
                    onClick={() => fileInputRef.current?.click()}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                      queuedFiles.length >= MAX_BATCH_UPLOAD_FILES
                        ? 'cursor-not-allowed border-white/[0.06] bg-white/[0.03] text-zinc-500'
                        : 'border-white/[0.12] bg-[#202430] text-zinc-100 hover:border-sky-400/50 hover:bg-sky-500/15 hover:text-sky-200'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{queuedFiles.length > 0 ? 'Add More Videos' : 'Select Videos'}</span>
                  </button>

                  {queuedFiles.length > 0 && (
                    <span className="rounded-lg border border-white/[0.08] bg-[#0F1218] px-3 py-2 font-mono text-xs text-zinc-300 tabular-nums">
                      {queuedFiles.length}/{MAX_BATCH_UPLOAD_FILES} selected &middot;{' '}
                      {formatFileSize(totalSize)}
                    </span>
                  )}
                </div>
              </div>

              {/* Validation Error */}
              {fileError && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{fileError}</span>
                </motion.div>
              )}

              {/* Selected Videos List with Thumbnails, Title & Description */}
              {queuedFiles.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                      Selected Videos ({queuedFiles.length}/{MAX_BATCH_UPLOAD_FILES})
                    </span>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="text-xs font-medium text-zinc-400 transition-colors hover:text-rose-300"
                    >
                      Clear all
                    </button>
                  </div>

                  <div className="space-y-3">
                    {queuedFiles.map((item, idx) => (
                      <div
                        key={item.localId}
                        className="flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 sm:flex-row"
                      >
                        {/* Video Thumbnail Preview */}
                        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-lg border border-white/[0.08] bg-[#161922] sm:w-44">
                          {item.thumbnailUrl ? (
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title || item.file.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-600">
                              <Film className="h-7 w-7" />
                            </div>
                          )}

                          <span className="absolute top-2 left-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-200 tabular-nums backdrop-blur-sm">
                            #{idx + 1}
                          </span>
                          <span className="absolute right-2 bottom-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 tabular-nums backdrop-blur-sm">
                            {formatFileSize(item.file.size)}
                          </span>
                        </div>

                        {/* Per-Video Title & Description Fields */}
                        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate font-mono text-[11px] text-zinc-400">
                              {item.file.name} &middot; {item.mimeType}
                            </p>
                            <button
                              type="button"
                              onClick={() => handleRemoveFile(item.localId)}
                              aria-label={`Remove ${item.file.name}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>

                          <div>
                            <label
                              htmlFor={`title-${item.localId}`}
                              className="sr-only"
                            >
                              Title for {item.file.name}
                            </label>
                            <input
                              id={`title-${item.localId}`}
                              type="text"
                              maxLength={120}
                              value={item.title}
                              onChange={(e) =>
                                handleUpdateItemField(item.localId, 'title', e.target.value)
                              }
                              placeholder="Video title (required)"
                              className="w-full rounded-lg border border-white/[0.1] bg-[#141821] px-3 py-2 text-sm font-medium text-zinc-100 placeholder:text-zinc-600 focus:border-sky-400/70 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`desc-${item.localId}`}
                              className="sr-only"
                            >
                              Description for {item.file.name}
                            </label>
                            <textarea
                              id={`desc-${item.localId}`}
                              rows={2}
                              maxLength={1000}
                              value={item.description}
                              onChange={(e) =>
                                handleUpdateItemField(
                                  item.localId,
                                  'description',
                                  e.target.value
                                )
                              }
                              placeholder="Optional description for this video..."
                              className="w-full resize-none rounded-lg border border-white/[0.1] bg-[#141821] px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-sky-400/70 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Primary CTA */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80 ${
                    canSubmit
                      ? 'bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400 active:scale-[0.99]'
                      : 'cursor-not-allowed border border-white/[0.06] bg-white/[0.04] text-zinc-500'
                  }`}
                >
                  <UploadCloud className="h-4 w-4" />
                  <span>
                    {queuedFiles.length > 1
                      ? `Upload ${queuedFiles.length} Videos to S3`
                      : 'Upload to S3'}
                  </span>
                </button>
              </div>
            </motion.form>
          )}

          {/* ACTIVE UPLOAD STATES: preparing | uploading */}
          {isUploadActive && (
            <motion.div
              key="uploading-state"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.25 }}
              className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-sky-400/25 bg-[#0D1017] p-6"
            >
              {/* Do Not Close Tab Warning */}
              <div
                role="status"
                className="mb-5 flex w-full items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-left text-xs text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  <strong className="font-semibold text-amber-100">
                    Please do not close or refresh this tab while uploading.
                  </strong>{' '}
                  Uploading {queuedFiles.length} video{queuedFiles.length > 1 ? 's' : ''} in
                  parallel directly to AWS S3.
                </span>
              </div>

              {/* Overall Progress */}
              <div className="w-full">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-medium text-zinc-200">
                    {uploadPhase === 'preparing' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                        <span>Requesting {queuedFiles.length} signed S3 URLs...</span>
                      </>
                    ) : (
                      <>
                        <UploadCloud className="h-4 w-4 text-sky-400" />
                        <span>
                          Uploaded {uploadedCount} of {queuedFiles.length} videos
                        </span>
                      </>
                    )}
                  </span>
                  <span className="font-mono font-semibold text-zinc-100 tabular-nums">
                    {overallPercent}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300"
                    initial={{ width: '0%' }}
                    animate={{ width: `${overallPercent}%` }}
                    transition={{ ease: 'easeOut', duration: 0.15 }}
                  />
                </div>
              </div>

              {/* Per-Video Progress List */}
              <div className="mt-5 max-h-64 w-full space-y-2.5 overflow-y-auto pr-1">
                {queuedFiles.map((item) => (
                  <div
                    key={item.localId}
                    className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#121620] p-3"
                  >
                    <div className="h-10 w-16 shrink-0 overflow-hidden rounded bg-[#181C28]">
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-600">
                          <Film className="h-4 w-4" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-zinc-100">{item.title}</span>
                        <span className="shrink-0 font-mono text-[11px] text-zinc-400 tabular-nums">
                          {item.status === 'uploaded' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <Check className="h-3.5 w-3.5" /> 100%
                            </span>
                          ) : (
                            `${item.progress}%`
                          )}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          style={{ width: `${item.progress}%` }}
                          className={`h-full rounded-full transition-all duration-150 ${
                            item.status === 'uploaded' ? 'bg-emerald-400' : 'bg-sky-400'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {uploadPhase === 'uploading' && (
                <button
                  type="button"
                  onClick={handleCancelUpload}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancel Batch Upload
                </button>
              )}
            </motion.div>
          )}

          {/* UPLOADED / SUCCESS STATE */}
          {uploadPhase === 'done' && (
            <motion.div
              key="done-state"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-emerald-500/30 bg-[#0D1311] p-6 text-center"
            >
              <motion.div
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 360, damping: 20 }}
                className="flex h-16 w-16 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/20 text-emerald-400"
              >
                <CheckCircle2 className="h-8 w-8" />
              </motion.div>

              <h3 className="mt-5 text-lg font-semibold text-zinc-100">
                {uploadedResults.length}{' '}
                {uploadedResults.length === 1 ? 'Video' : 'Videos'} Uploaded to S3!
              </h3>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-400">
                All files passed the {MAX_VIDEO_SIZE_MB} MB per-video &amp;{' '}
                {MAX_BATCH_UPLOAD_FILES}-file batch checks and uploaded directly to AWS S3.
              </p>

              <div className="mt-5 max-h-48 w-full max-w-md space-y-2 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0A0E0C] p-3.5 text-left font-mono text-[11px]">
                {uploadedResults.map((res) => (
                  <div
                    key={res.videoId}
                    className="flex items-center justify-between gap-2 border-b border-white/[0.05] pb-1.5 last:border-0 last:pb-0"
                  >
                    <span className="truncate text-zinc-200">{res.title}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {res.fileSize}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#181B23] px-4 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/[0.22] hover:bg-[#202430] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Upload More Videos</span>
                </button>
              </div>
            </motion.div>
          )}

          {/* FAILED STATE */}
          {uploadPhase === 'failed' && (
            <motion.div
              key="failed-state"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-[#140D10] p-6 text-center"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/15 text-rose-400">
                <XCircle className="h-8 w-8" />
              </div>

              <h3 className="mt-5 text-lg font-semibold text-zinc-100">Batch Upload Failed</h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-rose-200/90">
                {uploadError || 'An unexpected error occurred during upload.'}
              </p>

              <button
                type="button"
                onClick={handleReset}
                className="mt-6 inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#181B23] px-4 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/[0.22] hover:bg-[#202430]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Try Again</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
