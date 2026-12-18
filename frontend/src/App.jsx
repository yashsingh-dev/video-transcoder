import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Navbar from './components/Navbar';
import StreamLibrary from './components/StreamLibrary';
import UploadStudio from './components/UploadStudio';
import VideoWatchPage from './components/VideoWatchPage';
import { fetchBatchVideoStatuses, fetchVideos } from './services/videoApi';

const PAGE_LIMIT = 20;

function parseRoute(pathname) {
  const playMatch = pathname.match(/^\/play\/([^/]+)\/?$/);
  if (playMatch) {
    return {
      tab: 'play',
      videoId: decodeURIComponent(playMatch[1]),
    };
  }
  if (pathname === '/upload' || pathname === '/upload/') {
    return { tab: 'upload', videoId: null };
  }
  return { tab: 'stream', videoId: null };
}

export default function App() {
  const initialRoute = parseRoute(window.location.pathname);
  const [activeTab, setActiveTab] = useState(initialRoute.tab);
  const [selectedVideoId, setSelectedVideoId] = useState(initialRoute.videoId);
  const [selectedVideoPreview, setSelectedVideoPreview] = useState(null);
  const [uploadPhase, setUploadPhase] = useState('idle');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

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
  const [progressByVideoId, setProgressByVideoId] = useState({});
  const [statusCounts, setStatusCounts] = useState({
    all: 0,
    processed: 0,
    processing: 0,
    uploaded: 0,
    uploading: 0,
    failed: 0,
  });

  const loadVideos = useCallback(
    async (targetPage = 1, targetStatus = statusFilter, targetSearch = searchQuery) => {
      setIsLoadingVideos(true);
      setVideosError('');
      try {
        const data = await fetchVideos({
          page: targetPage,
          limit: PAGE_LIMIT,
          status: targetStatus,
          search: targetSearch,
        });
        setVideos(data?.videos || []);
        if (data?.statusCounts) {
          setStatusCounts(data.statusCounts);
        }
        if (data?.pagination) {
          setPagination(data.pagination);
        }
      } catch (err) {
        setVideosError(err?.message || 'Unable to fetch videos from the server.');
      } finally {
        setIsLoadingVideos(false);
      }
    },
    [statusFilter, searchQuery]
  );

  useEffect(() => {
    const controller = new AbortController();

    fetchVideos({ page: 1, limit: PAGE_LIMIT, signal: controller.signal })
      .then((data) => {
        setVideos(data?.videos || []);
        if (data?.statusCounts) {
          setStatusCounts(data.statusCounts);
        }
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

  const processingVideoIds = useMemo(
    () =>
      videos
        .filter((v) => v.status === 'processing')
        .map((v) => v.videoId)
        .filter(Boolean),
    [videos]
  );

  const processingIdsKey = processingVideoIds.join(',');

  useEffect(() => {
    if (activeTab !== 'stream' || !processingIdsKey) {
      return undefined;
    }

    const ids = processingIdsKey.split(',');
    let activeController = null;

    const pollProgress = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        const data = await fetchBatchVideoStatuses(ids, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        let shouldRefreshList = false;
        const nextUpdates = {};

        for (const item of data?.statuses || []) {
          if (!item?.videoId) continue;
          nextUpdates[item.videoId] = {
            status: item.status,
            percent: item.percent ?? 0,
            updatedAt: item.updatedAt ?? null,
          };
          if (item.status === 'processed' || item.status === 'failed') {
            shouldRefreshList = true;
          }
        }

        if (Object.keys(nextUpdates).length > 0) {
          setProgressByVideoId((prev) => ({ ...prev, ...nextUpdates }));
        }

        if (shouldRefreshList) {
          loadVideos(pagination.page);
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          // Ignore transient polling errors; next 2s tick will retry
        }
      }
    };

    pollProgress();
    const intervalId = setInterval(pollProgress, 2000);

    return () => {
      clearInterval(intervalId);
      activeController?.abort();
    };
  }, [activeTab, processingIdsKey, pagination.page, loadVideos]);

  const searchDebounceRef = useRef(null);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const next = parseRoute(window.location.pathname);
      setActiveTab(next.tab);
      setSelectedVideoId(next.videoId);
      setSelectedVideoPreview(null);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const navigateTo = useCallback((path, previewVideo = null) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    const next = parseRoute(path);
    setActiveTab(next.tab);
    setSelectedVideoId(next.videoId);
    setSelectedVideoPreview(previewVideo);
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
