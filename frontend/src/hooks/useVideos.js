import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchBatchVideoStatuses, fetchVideos } from '../api';

export const PAGE_LIMIT = 20;

const INITIAL_STATUS_COUNTS = {
  all: 0,
  processed: 0,
  processing: 0,
  uploaded: 0,
  uploading: 0,
  failed: 0,
};

export function useVideos({ activeTab, statusFilter, searchQuery }) {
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
  const [statusCounts, setStatusCounts] = useState(INITIAL_STATUS_COUNTS);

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

  // Initial load on mount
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

  // Poll live transcode progress from Redis (via backend batch MGET) for processing videos
  const processingIdsKey = useMemo(
    () =>
      videos
        .filter((v) => v.status === 'processing')
        .map((v) => v.videoId)
        .filter(Boolean)
        .join(','),
    [videos]
  );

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

  return {
    videos,
    pagination,
    statusCounts,
    progressByVideoId,
    isLoadingVideos,
    videosError,
    loadVideos,
  };
}
