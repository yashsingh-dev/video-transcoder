import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import ArchitectureExplainer from './components/ArchitectureExplainer';
import Navbar from './components/Navbar';
import StreamLibrary from './components/StreamLibrary';
import UploadStudio from './components/UploadStudio';
import VideoPlayerModal from './components/VideoPlayerModal';
import { INITIAL_MOCK_VIDEOS } from './data/mockVideos';

export default function App() {
  const [activeTab, setActiveTab] = useState('upload');
  const [engineMode, setEngineMode] = useState('custom');
  const [videos, setVideos] = useState(INITIAL_MOCK_VIDEOS);
  const [selectedVideo, setSelectedVideo] = useState(null);

  // Shared upload & pipeline simulation state (syncs UploadStudio <-> ArchitectureExplainer)
  const [uploadPhase, setUploadPhase] = useState('idle');
  const [activeStageIndex, setActiveStageIndex] = useState(-1);
  const [chunkInfo, setChunkInfo] = useState(null);
  const [completedResolutions, setCompletedResolutions] = useState([]);
  const [lastUploadedVideo, setLastUploadedVideo] = useState(null);

  // Placeholder handler for real backend upload completion
  const handleUploadComplete = (newVideo) => {
    setLastUploadedVideo(newVideo);
    setVideos((prev) => [newVideo, ...prev]);
  };

  // Placeholder handler for real HLS/ABR quality switching
  const handleQualityChange = () => {
    // Future hook: hlsInstance.currentLevel = levelIndex
  };

  const handleWatchUploadedVideo = (video) => {
    setSelectedVideo(video);
    setActiveTab('stream');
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
        engineMode={engineMode}
        onEngineModeChange={setEngineMode}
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
              className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8"
            >
              {/* Left 60% (~7/12 cols): Upload Studio */}
              <div className="lg:col-span-7">
                <UploadStudio
                  uploadPhase={uploadPhase}
                  onPhaseChange={setUploadPhase}
                  onStageIndexChange={setActiveStageIndex}
                  onChunkProgress={setChunkInfo}
                  onResolutionsChange={setCompletedResolutions}
                  completedResolutions={completedResolutions}
                  onUploadComplete={handleUploadComplete}
                  onWatchVideo={handleWatchUploadedVideo}
                  lastUploadedVideo={lastUploadedVideo}
                />
              </div>

              {/* Right 40% (~5/12 cols): Under the Hood Live Explainer */}
              <div className="lg:col-span-5">
                <ArchitectureExplainer
                  uploadPhase={uploadPhase}
                  activeStageIndex={activeStageIndex}
                  engineMode={engineMode}
                  chunkInfo={chunkInfo}
                  completedResolutions={completedResolutions}
                />
              </div>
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
