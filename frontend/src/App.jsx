import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Navbar from './components/Navbar';
import StreamLibrary from './components/StreamLibrary';
import UploadStudio from './components/UploadStudio';
import { fetchVideos } from './services/videoApi';

const PAGE_LIMIT = 20;

export default function App() {
  const [activeTab, setActiveTab] = useState('stream');
  const [uploadPhase, setUploadPhase] = useState('idle');
  const [searchQuery, setSearchQuery] = useState('');

  const [videos, setVideos] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [isLoadingVideos, setIsLoadingVideos] = useState(true);
  const [videosError, setVideosError] = useState('');

  const loadVideos = useCallback(async (targetPage = 1) => {
    setIsLoadingVideos(true);
    setVideosError('');
    try {
      const data = await fetchVideos({ page: targetPage, limit: PAGE_LIMIT });
      setVideos(data?.videos || []);
      if (data?.pagination) {
        setPagination(data.pagination);
      }
    } catch (err) {
      setVideosError(err?.message || 'Unable to fetch videos from the server.');
    } finally {
      setIsLoadingVideos(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchVideos({ page: 1, limit: PAGE_LIMIT, signal: controller.signal })
      .then((data) => {
        setVideos(data?.videos || []);
        if (data?.pagination) {
          setPagination(data.pagination);
        }
        setVideosError('');
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setVideosError(err?.message || 'Unable to fetch videos from the server.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingVideos(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'stream') {
      loadVideos(1);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F0F0F] text-[#F1F1F1]">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        videoCount={pagination.total}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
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
                pagination={pagination}
                isLoading={isLoadingVideos}
                error={videosError}
                searchQuery={searchQuery}
                onPageChange={(nextPage) => loadVideos(nextPage)}
                onRefresh={() => loadVideos(pagination.page)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
