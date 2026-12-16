import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Navbar from './components/Navbar';
import StreamLibrary from './components/StreamLibrary';
import UploadStudio from './components/UploadStudio';
import VideoPlayerModal from './components/VideoPlayerModal';
import { INITIAL_MOCK_VIDEOS } from './data/mockVideos';

export default function App() {
  const [activeTab, setActiveTab] = useState('upload');
  const [videos] = useState(INITIAL_MOCK_VIDEOS);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [uploadPhase, setUploadPhase] = useState('idle');

  // Placeholder handler for real HLS/ABR quality switching
  const handleQualityChange = () => {
    // Future hook: hlsInstance.currentLevel = levelIndex
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    if (tab === 'upload') {
      setSelectedVideo(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-zinc-100">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        videoCount={videos.length}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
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
              {selectedVideo ? (
                <VideoPlayerModal
                  key={selectedVideo.id}
                  video={selectedVideo}
                  allVideos={videos}
                  onClose={() => setSelectedVideo(null)}
                  onSelectVideo={setSelectedVideo}
                  onQualityChange={handleQualityChange}
                />
              ) : (
                <StreamLibrary videos={videos} onSelectVideo={setSelectedVideo} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
