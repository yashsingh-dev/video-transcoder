import { motion } from 'framer-motion';
import { Clapperboard, Cpu, Layers, Play, UploadCloud } from 'lucide-react';

const NAV_TABS = [
  { id: 'upload', label: 'Upload', icon: UploadCloud },
  { id: 'stream', label: 'Stream', icon: Play },
];

export default function Navbar({ activeTab, onTabChange, engineMode, onEngineModeChange, videoCount }) {
  const isCustomEngine = engineMode === 'custom';

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0A0B0E]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Top-Left: Brand + Segmented View Switcher */}
        <div className="flex items-center gap-5 sm:gap-7">
          <button
            type="button"
            onClick={() => onTabChange('upload')}
            className="group flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded-lg"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-400/25 bg-sky-500/10 text-sky-400 transition-colors group-hover:bg-sky-500/20">
              <Clapperboard className="h-4.5 w-4.5" />
            </div>
            <div className="hidden sm:block">
              <span className="block text-sm font-semibold tracking-tight text-zinc-100">
                StreamForge
              </span>
              <span className="block text-[11px] font-medium text-zinc-400">
                HLS Transcoder &amp; Player
              </span>
            </div>
          </button>

          <nav
            aria-label="Primary views"
            className="flex items-center rounded-full border border-white/[0.08] bg-[#12141A] p-1"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 sm:px-4 sm:text-sm ${
                    isActive ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-zinc-100 shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    {tab.id === 'stream' && typeof videoCount === 'number' && (
                      <span
                        className={`ml-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                          isActive
                            ? 'bg-zinc-900/15 text-zinc-900'
                            : 'bg-white/[0.07] text-zinc-300'
                        }`}
                      >
                        {videoCount}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Top-Right: Engine Mode Toggle */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onEngineModeChange(isCustomEngine ? 'third-party' : 'custom')}
            title="Toggle simulated backend engine mode"
            className="group flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#12141A] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/[0.16] hover:bg-[#181B23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <span
              className={`h-2 w-2 rounded-full transition-colors ${
                isCustomEngine ? 'bg-sky-400' : 'bg-amber-400'
              }`}
            />
            {isCustomEngine ? (
              <Cpu className="h-3.5 w-3.5 text-sky-400" />
            ) : (
              <Layers className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span className="hidden md:inline text-zinc-400">Engine:</span>
            <span className="font-mono text-[11px] text-zinc-100">
              {isCustomEngine ? 'Custom Scratch' : '3rd-Party'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
