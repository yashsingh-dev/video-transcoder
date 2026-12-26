import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Navbar from './components/layout/Navbar';
import StreamLibrary from './features/library/StreamLibrary';
import UploadStudio from './features/upload/UploadStudio';
import VideoWatchPage from './features/player/VideoWatchPage';
import { useRouter } from './hooks/useRouter';
import { useVideos } from './hooks/useVideos';

export default function App() {
  const { activeTab, selectedVideoId, selectedVideoPreview, navigateTo } = useRouter();
  const [uploadPhase, setUploadPhase] = useState('idle');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const {
    videos,
    pagination,
    statusCounts,
    progressByVideoId,
    isLoadingVideos,
    videosError,
    loadVideos,
  } = useVideos({ activeTab, statusFilter, searchQuery });

  const searchDebounceRef = useRef(null);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  const handleSearchChange = (nextSearch) => {
    setSearchQuery(nextSearch);
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    searchDebounceRef.current = setTimeout(() => {
      navigateTo('/');
      loadVideos(1, statusFilter, nextSearch);
    }, 500);
  };

  const handleStatusChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadVideos(1, nextStatus, searchQuery);
  };

  const handleTabChange = (nextTab) => {
    if (nextTab === 'upload') {
      navigateTo('/upload');
      return;
    }
    navigateTo('/');
    loadVideos(1, statusFilter, searchQuery);
  };

  const handleSelectVideo = (video) => {
    if (!video?.videoId) return;
    navigateTo(`/play/${encodeURIComponent(video.videoId)}`, video);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#0F0F0F] text-[#F1F1F1]">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        videoCount={pagination.total}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
      />

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
        <AnimatePresence mode="wait">
          {activeTab === 'upload' ? (
            <motion.div
              key="upload-view"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="mx-auto max-w-4xl"
            >
              <UploadStudio
                uploadPhase={uploadPhase}
                onPhaseChange={setUploadPhase}
              />
            </motion.div>
          ) : activeTab === 'play' && selectedVideoId ? (
            <motion.div
              key={`play-${selectedVideoId}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <VideoWatchPage
                key={selectedVideoId}
                videoId={selectedVideoId}
                initialVideo={
                  selectedVideoPreview ||
                  videos.find((v) => v.videoId === selectedVideoId) ||
                  null
                }
                relatedVideos={videos}
                onBack={() => handleTabChange('stream')}
                onSelectVideo={handleSelectVideo}
              />
            </motion.div>
          ) : (
            <motion.div
              key="stream-view"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <StreamLibrary
                videos={videos}
                statusCounts={statusCounts}
                statusFilter={statusFilter}
                onStatusChange={handleStatusChange}
                progressByVideoId={progressByVideoId}
                pagination={pagination}
                isLoading={isLoadingVideos}
                error={videosError}
                onPageChange={(nextPage) => loadVideos(nextPage, statusFilter, searchQuery)}
                onRefresh={() => loadVideos(pagination.page, statusFilter, searchQuery)}
                onSelectVideo={handleSelectVideo}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
