import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Film,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { ABR_LADDER } from '../data/mockVideos';

const TOTAL_CHUNKS = 20;

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${(bytes / 1024).toFixed(1)} KB`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function stripExtension(filename) {
  return filename.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
}

export default function UploadStudio({
  uploadPhase,
  onPhaseChange,
  onStageIndexChange,
  onChunkProgress,
  onResolutionsChange,
  completedResolutions,
  onUploadComplete,
  onWatchVideo,
  lastUploadedVideo,
}) {
  const fileInputRef = useRef(null);
  const timersRef = useRef([]);

  const [selectedFile, setSelectedFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [currentChunk, setCurrentChunk] = useState(0);

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => {
      clearTimeout(id);
      clearInterval(id);
    });
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  const handleFileSelection = (fileList) => {
    setFileError('');
    if (!fileList || fileList.length === 0) return;

    if (fileList.length > 1) {
      setFileError(
        'Strict single-file mode: only one video can be uploaded at a time. Please drop a single file.'
      );
      return;
    }

    const file = fileList[0];
    if (file.type && !file.type.startsWith('video/')) {
      setFileError('Unsupported file type. Please select a valid video file (MP4, MOV, WebM).');
      return;
    }

    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(stripExtension(file.name));
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploadPhase !== 'idle') return;
    handleFileSelection(e.dataTransfer.files);
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setFileError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleReset = () => {
    clearAllTimers();
    setSelectedFile(null);
    setTitle('');
    setDescription('');
    setFileError('');
    setUploadPercent(0);
    setCurrentChunk(0);
    onResolutionsChange([]);
    onChunkProgress(null);
    onStageIndexChange(-1);
    onPhaseChange('idle');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const startSimulatedUpload = (e) => {
    e.preventDefault();
    if (!selectedFile || !title.trim() || uploadPhase !== 'idle') return;

    clearAllTimers();
    setFileError('');
    setUploadPercent(0);
    setCurrentChunk(1);
    onResolutionsChange([]);
    onPhaseChange('uploading');
    onStageIndexChange(0);
    onChunkProgress({ current: 1, total: TOTAL_CHUNKS });

    // Stage 1: Chunked Upload (0 -> 100% over ~2.2s)
    let chunk = 1;
    const uploadInterval = setInterval(() => {
      chunk += 1;
      const pct = Math.min(100, Math.round((chunk / TOTAL_CHUNKS) * 100));
      setCurrentChunk(Math.min(chunk, TOTAL_CHUNKS));
      setUploadPercent(pct);
      onChunkProgress({ current: Math.min(chunk, TOTAL_CHUNKS), total: TOTAL_CHUNKS });

      if (chunk >= TOTAL_CHUNKS) {
        clearInterval(uploadInterval);

        // Stage 2: Job Queuing (202 Accepted)
        onPhaseChange('queuing');
        onStageIndexChange(1);
        onChunkProgress(null);

        const queueTimer = setTimeout(() => {
          // Stage 3: Multi-Quality ABR Transcoding
          onPhaseChange('transcoding');
          onStageIndexChange(2);

          let resIdx = 0;
          const resInterval = setInterval(() => {
            resIdx += 1;
            const nextResolutions = ABR_LADDER.slice(0, resIdx);
            onResolutionsChange(nextResolutions);

            if (resIdx >= ABR_LADDER.length) {
              clearInterval(resInterval);

              // Stage 4: HLS Packaging
              onPhaseChange('packaging');
              onStageIndexChange(3);

              const packTimer = setTimeout(() => {
                // Stage 5: Ready for Adaptive Streaming
                onStageIndexChange(4);

                const newVideo = {
                  id: `vid-${Date.now()}`,
                  title: title.trim(),
                  description:
                    description.trim() ||
                    'Uploaded via StreamForge Studio. Packaged into multi-bitrate HLS segments with master.m3u8 manifest.',
                  duration: '02:45',
                  durationSeconds: 165,
                  thumbnail:
                    'https://images.unsplash.com/photo-1536240478700-b869070f9279?auto=format&fit=crop&w=960&q=80',
                  fallbackGradient: 'from-sky-950 via-slate-900 to-zinc-950',
                  resolutions: [...ABR_LADDER],
                  maxResolution: '1080p HLS',
                  uploadedAt: 'Just now',
                  views: '1',
                  codec: 'H.264 / AAC',
                  fileSize: formatFileSize(selectedFile.size),
                  isNew: true,
                };

                const doneTimer = setTimeout(() => {
                  onPhaseChange('done');
                  onStageIndexChange(5);
                  onUploadComplete(newVideo);
                }, 550);
                timersRef.current.push(doneTimer);
              }, 750);
              timersRef.current.push(packTimer);
            }
          }, 340);
          timersRef.current.push(resInterval);
        }, 650);
        timersRef.current.push(queueTimer);
      }
    }, 105);

    timersRef.current.push(uploadInterval);
  };

  const canSubmit = Boolean(selectedFile && title.trim() && uploadPhase === 'idle');

  return (
    <section className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#12141A] p-5 sm:p-7">
      {/* Studio Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
            Upload Studio
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Ingest a single source video to generate an adaptive{' '}
            <span className="font-mono text-xs text-zinc-300">master.m3u8</span> HLS ladder. Only{' '}
            <strong className="font-medium text-zinc-200">one video</strong> can be uploaded at a
            time.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#181B23] px-3 py-1 font-mono text-[11px] text-zinc-300">
          <Film className="h-3.5 w-3.5 text-sky-400" />
          Single-File Queue
        </span>
      </div>

      {/* Main Interactive Area */}
      <div className="mt-6 flex-1">
        <AnimatePresence mode="wait">
          {/* IDLE STATE: Dropzone + Metadata Form */}
          {uploadPhase === 'idle' && (
            <motion.form
              key="idle-form"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              onSubmit={startSimulatedUpload}
              className="space-y-5"
            >
              {/* Dropzone */}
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
                className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center transition-all duration-200 ${
                  isDragging
                    ? 'scale-[1.01] border-sky-400 bg-sky-500/10'
                    : selectedFile
                      ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
                      : 'border-white/[0.12] bg-[#161922]/60 hover:border-white/[0.24] hover:bg-[#161922]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  onChange={(e) => handleFileSelection(e.target.files)}
                  className="sr-only"
                  id="video-file-input"
                />

                {!selectedFile ? (
                  <>
                    <motion.div
                      animate={isDragging ? { y: -4, scale: 1.06 } : { y: 0, scale: 1 }}
                      className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#1D212C] text-sky-400 shadow-sm"
                    >
                      <UploadCloud className="h-6 w-6" />
                    </motion.div>

                    <p className="mt-4 text-sm font-medium text-zinc-100">
                      Drag &amp; drop your video file here
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      MP4, MOV, MKV, or WebM &middot; Strict 1-file limit per upload
                    </p>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#202430] px-4 py-2 text-xs font-medium text-zinc-100 transition-colors hover:border-sky-400/50 hover:bg-sky-500/15 hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                    >
                      Select Video
                    </button>
                  </>
                ) : (
                  <div className="flex w-full max-w-md flex-col items-center">
                    <div className="flex w-full items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-[#0F1218] px-4 py-3 text-left">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                          <Film className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-100">
                            {selectedFile.name}
                          </p>
                          <p className="font-mono text-xs text-zinc-400 tabular-nums">
                            {formatFileSize(selectedFile.size)} &middot; Ready for chunking
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleRemoveFile}
                        aria-label="Remove selected video"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-3 text-xs font-medium text-zinc-400 underline underline-offset-4 transition-colors hover:text-sky-300"
                    >
                      Replace with a different video
                    </button>
                  </div>
                )}
              </div>

              {/* Single-file constraint warning */}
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

              {/* Metadata Form */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="video-title"
                    className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
                  >
                    Video Title
                  </label>
                  <input
                    id="video-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Alpine Dawn 4K Color Grade"
                    className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-sky-400/70 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="video-description"
                    className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
                  >
                    Description
                  </label>
                  <textarea
                    id="video-description"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the footage, frame rate, or encoding notes..."
                    className="mt-1.5 w-full resize-none rounded-xl border border-white/[0.1] bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 transition-colors focus:border-sky-400/70 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                  />
                </div>
              </div>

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
                  <span>Upload &amp; Transcode Video</span>
                </button>
              </div>
            </motion.form>
          )}

          {/* UPLOADING & QUEUING STATE */}
          {(uploadPhase === 'uploading' || uploadPhase === 'queuing') && (
            <motion.div
              key="uploading-state"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.25 }}
              className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-sky-400/25 bg-[#0D1017] p-6 text-center"
            >
              {/* Pulsing Upload Wave Icon */}
              <div className="relative flex h-20 w-20 items-center justify-center">
                <motion.span
                  animate={{ scale: [1, 1.45, 1], opacity: [0.45, 0, 0.45] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute inset-0 rounded-full bg-sky-400/25"
                />
                <motion.span
                  animate={{ scale: [1, 1.25, 1], opacity: [0.65, 0.1, 0.65] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
                  className="absolute inset-2 rounded-full bg-sky-400/20"
                />
                <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-sky-400/40 bg-sky-500/15 text-sky-300">
                  <UploadCloud className="h-6 w-6" />
                </div>
              </div>

              <h3 className="mt-5 text-base font-semibold text-zinc-100">
                {uploadPhase === 'queuing'
                  ? '202 Accepted — Enqueuing Transcode Job...'
                  : title || selectedFile?.name}
              </h3>

              <p className="mt-1 font-mono text-xs text-sky-300 tabular-nums">
                {uploadPhase === 'queuing'
                  ? 'Dispatching metadata to worker pool'
                  : `Uploading chunk ${currentChunk}/${TOTAL_CHUNKS}...`}
              </p>

              {/* Progress Bar */}
              <div className="mt-6 w-full max-w-md">
                <div className="mb-2 flex items-center justify-between font-mono text-xs tabular-nums">
                  <span className="text-zinc-400">Multipart Binary Stream</span>
                  <span className="font-semibold text-zinc-100">{uploadPercent}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300"
                    initial={{ width: '0%' }}
                    animate={{ width: `${uploadPercent}%` }}
                    transition={{ ease: 'easeOut', duration: 0.15 }}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* TRANSCODING & PACKAGING STATE */}
          {(uploadPhase === 'transcoding' || uploadPhase === 'packaging') && (
            <motion.div
              key="transcoding-state"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.25 }}
              className="flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-amber-400/25 bg-[#0D1017] p-6 text-center"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15 text-amber-300">
                <Sparkles className="h-6 w-6 animate-pulse" />
              </div>

              <h3 className="mt-4 text-base font-semibold text-zinc-100">
                {uploadPhase === 'packaging'
                  ? 'Generating HLS Manifest (master.m3u8)...'
                  : 'Transcoding Adaptive Bitrate Ladder'}
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                Encoding GOP-aligned <span className="font-mono text-zinc-300">.ts</span> segments
                across 6 resolutions
              </p>

              {/* Sequential Resolution Badges */}
              <div className="mt-6 grid w-full max-w-md grid-cols-3 gap-2.5 sm:grid-cols-6">
                {ABR_LADDER.map((res) => {
                  const isReady = completedResolutions.includes(res);
                  return (
                    <motion.div
                      key={res}
                      initial={false}
                      animate={{
                        scale: isReady ? [1, 1.08, 1] : 1,
                      }}
                      transition={{ duration: 0.3 }}
                      className={`flex flex-col items-center justify-center rounded-xl border px-2 py-3 font-mono text-xs transition-colors ${
                        isReady
                          ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/[0.08] bg-[#161922] text-zinc-500'
                      }`}
                    >
                      <span className="font-semibold">{res}</span>
                      <span className="mt-1 text-[10px]">
                        {isReady ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          'wait'
                        )}
                      </span>
                    </motion.div>
                  );
                })}
              </div>

              {uploadPhase === 'packaging' && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-5 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3.5 py-1.5 font-mono text-xs text-sky-300"
                >
                  <span className="h-1.5 w-1.5 animate-ping rounded-full bg-sky-400" />
                  Writing master.m3u8 &amp; edge cache headers...
                </motion.div>
              )}
            </motion.div>
          )}

          {/* DONE / SUCCESS STATE */}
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
                Video Ready to Stream!
              </h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-400">
                <span className="font-medium text-zinc-200">
                  {lastUploadedVideo?.title || title}
                </span>{' '}
                has been packaged into 6 HLS quality levels and published to your Stream library.
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                {ABR_LADDER.map((res) => (
                  <span
                    key={res}
                    className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300"
                  >
                    {res}
                  </span>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => lastUploadedVideo && onWatchVideo(lastUploadedVideo)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition-colors hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Watch in Stream</span>
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#181B23] px-4 py-2.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/[0.22] hover:bg-[#202430] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Upload Another Video</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
