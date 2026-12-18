import { Play, Plus, Search, X } from 'lucide-react';

export default function Navbar({
  activeTab,
  onTabChange,
  videoCount,
  searchQuery = '',
  onSearchChange,
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0F0F0F]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: YouTube-style Brand */}
        <button
          type="button"
          onClick={() => onTabChange('stream')}
          className="flex shrink-0 items-center gap-2 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <span className="flex h-7 w-10 items-center justify-center rounded-lg bg-[#FF0000] text-white shadow-sm">
            <Play className="h-4 w-4 fill-current" />
          </span>
          <span className="text-lg font-bold tracking-tight text-[#F1F1F1]">
            StreamForge
          </span>
          <span className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#AAAAAA] sm:inline-block">
            HLS
          </span>
        </button>

        {/* Center: YouTube-style Search Bar */}
        <div className="flex max-w-xl flex-1 items-center justify-center px-2">
          <div className="flex w-full items-center">
            <div className="relative flex flex-1 items-center">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange?.(e.target.value);
                  if (activeTab !== 'stream') {
                    onTabChange('stream');
                  }
                }}
                placeholder="Search videos by title, description, or ID"
                aria-label="Search videos"
                className="h-10 w-full rounded-l-full border border-[#303030] bg-[#121212] pl-4 pr-9 text-sm text-[#F1F1F1] placeholder-[#888888] focus:border-[#1C62B9] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange?.('')}
                  aria-label="Clear search"
                  className="absolute right-2 rounded-full p-1 text-[#AAAAAA] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onTabChange('stream')}
              aria-label="Search"
              className="flex h-10 w-14 shrink-0 items-center justify-center rounded-r-full border border-l-0 border-[#303030] bg-[#222222] text-[#F1F1F1] transition-colors hover:bg-[#2F2F2F]"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right: Feed & Create/Upload Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onTabChange('stream')}
            className={`hidden items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors sm:inline-flex ${
              activeTab === 'stream'
                ? 'bg-[#272727] text-white'
                : 'text-[#AAAAAA] hover:bg-[#272727] hover:text-white'
            }`}
          >
            <span>Library</span>
            {typeof videoCount === 'number' && (
              <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#F1F1F1]">
                {videoCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange(activeTab === 'upload' ? 'stream' : 'upload')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
              activeTab === 'upload'
                ? 'bg-[#F1F1F1] text-[#0F0F0F]'
                : 'bg-[#272727] text-[#F1F1F1] hover:bg-[#3F3F3F]'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>{activeTab === 'upload' ? 'Back to Feed' : 'Create'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
