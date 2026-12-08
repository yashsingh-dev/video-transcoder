import { motion } from 'framer-motion';
import { Check, Cpu, FileCode2, Layers, Radio, Server, Upload } from 'lucide-react';
import { PIPELINE_STAGES } from '../data/mockVideos';

const STAGE_ICONS = {
  ingestion: Upload,
  queuing: Server,
  transcoding: Cpu,
  packaging: FileCode2,
  ready: Radio,
};

export default function ArchitectureExplainer({
  uploadPhase, // 'idle' | 'uploading' | 'queuing' | 'transcoding' | 'packaging' | 'done'
  activeStageIndex, // -1 when idle, 0..4 during pipeline, 5 when all done
  engineMode,
  chunkInfo,
  completedResolutions,
}) {
  const isCustom = engineMode === 'custom';

  const getStageStatus = (index) => {
    if (uploadPhase === 'idle' || uploadPhase === 'failed') return 'idle';
    if (activeStageIndex > index) return 'completed';
    if (activeStageIndex === index && uploadPhase !== 'done') return 'active';
    return 'pending';
  };

  return (
    <aside className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#12141A] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-100">
            What&apos;s Happening Under the Hood
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Live backend pipeline simulation synced to your upload &amp; ABR transcode state.
          </p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium ${
            isCustom
              ? 'border-sky-400/25 bg-sky-500/10 text-sky-300'
              : 'border-amber-400/25 bg-amber-500/10 text-amber-300'
          }`}
        >
          <Layers className="h-3 w-3" />
          {isCustom ? 'FFmpeg + Redis' : 'Managed Cloud'}
        </span>
      </div>

      {/* Vertical Pipeline */}
      <div className="relative mt-5 space-y-3">
        {PIPELINE_STAGES.map((stage, index) => {
          const status = getStageStatus(index);
          const Icon = STAGE_ICONS[stage.id] || Cpu;
          const isLast = index === PIPELINE_STAGES.length - 1;

          return (
            <div key={stage.id} className="relative flex gap-3.5">
              {/* Connector line */}
              {!isLast && (
                <div
                  aria-hidden="true"
                  className={`absolute left-[15px] top-8 bottom-[-12px] w-px transition-colors duration-300 ${
                    status === 'completed'
                      ? 'bg-emerald-500/50'
                      : status === 'active'
                        ? 'bg-sky-400/50'
                        : 'bg-white/[0.08]'
                  }`}
                />
              )}

              {/* Step Node */}
              <div className="relative z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
                {status === 'active' && (
                  <motion.span
                    initial={{ scale: 0.85, opacity: 0.7 }}
                    animate={{ scale: [1, 1.35, 1], opacity: [0.6, 0, 0.6] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-0 rounded-full bg-sky-400/30"
                  />
                )}

                <div
                  className={`relative flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-300 ${
                    status === 'completed'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                      : status === 'active'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-300 shadow-sm shadow-sky-500/20'
                        : 'border-white/[0.1] bg-[#181B23] text-zinc-500'
                  }`}
                >
                  {status === 'completed' ? (
                    <motion.div
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                    >
                      <Check className="h-4 w-4 stroke-[2.5]" />
                    </motion.div>
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </div>
              </div>

              {/* Stage Card Content */}
              <div
                className={`flex-1 rounded-xl border p-3.5 transition-all duration-300 ${
                  status === 'active'
                    ? 'border-sky-400/40 bg-sky-500/[0.07]'
                    : status === 'completed'
                      ? 'border-emerald-500/25 bg-emerald-500/[0.04]'
                      : 'border-white/[0.06] bg-[#161922]/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={`text-sm font-medium transition-colors ${
                      status === 'active'
                        ? 'text-sky-100'
                        : status === 'completed'
                          ? 'text-emerald-100'
                          : 'text-zinc-200'
                    }`}
                  >
                    {stage.title}
                  </h3>

                  {status === 'active' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" />
                      ACTIVE
                    </span>
                  )}

                  {status === 'completed' && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                      DONE
                    </span>
                  )}
                </div>

                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{stage.description}</p>

                {/* Contextual live telemetry when active */}
                {status === 'active' && stage.id === 'ingestion' && chunkInfo && (
                  <div className="mt-2.5 flex items-center justify-between rounded-lg bg-[#0A0B0E]/80 px-2.5 py-1.5 font-mono text-[11px] text-sky-300 tabular-nums">
                    <span>{chunkInfo.label || 'Direct S3 upload'}</span>
                    <span>
                      {typeof chunkInfo.percent === 'number'
                        ? `${chunkInfo.percent}%`
                        : `${chunkInfo.current}/${chunkInfo.total}`}
                    </span>
                  </div>
                )}

                {status === 'active' && stage.id === 'transcoding' && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {completedResolutions.length > 0 ? (
                      completedResolutions.map((res) => (
                        <span
                          key={res}
                          className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] text-sky-200"
                        >
                          {res} ✓
                        </span>
                      ))
                    ) : (
                      <span className="font-mono text-[11px] text-sky-300">
                        Initializing ABR ladder...
                      </span>
                    )}
                  </div>
                )}

                <div className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-zinc-500">
                  <span className="text-zinc-600">→</span>
                  <span>{isCustom ? stage.customNote : stage.thirdPartyNote}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
