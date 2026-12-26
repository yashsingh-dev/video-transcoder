import { useCallback, useEffect, useState } from 'react';

export function parseRoute(pathname) {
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

export function useRouter() {
  const initialRoute = parseRoute(window.location.pathname);
  const [activeTab, setActiveTab] = useState(initialRoute.tab);
  const [selectedVideoId, setSelectedVideoId] = useState(initialRoute.videoId);
  const [selectedVideoPreview, setSelectedVideoPreview] = useState(null);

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

  return {
    activeTab,
    selectedVideoId,
    selectedVideoPreview,
    navigateTo,
  };
}
