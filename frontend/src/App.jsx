import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Navbar from './components/Navbar';
import StreamLibrary from './components/StreamLibrary';
import UploadStudio from './components/UploadStudio';
import { fetchBatchVideoStatuses, fetchVideos } from './services/videoApi';

const PAGE_LIMIT = 20;

export default function App() {
  const [activeTab, setActiveTab] = useState('stream');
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

  const handleSearchChange = (nextSearch) => {
    setSearchQuery(nextSearch);
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    searchDebounceRef.current = setTimeout(() => {
      loadVideos(1, statusFilter, nextSearch);
    }, 500);
  };

  const handleStatusChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadVideos(1, nextStatus, searchQuery);
  };

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'stream') {
      loadVideos(1, statusFilter, searchQuery);
    }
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
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
