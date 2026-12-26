import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import shaka from 'shaka-player/dist/shaka-player.compiled';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Subtitles,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { toProxiedCdnUrl } from '../../config/constants';

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

let polyfillsInstalled = false;
function ensurePolyfills() {
  if (!polyfillsInstalled) {
    shaka.polyfill.installAll();
    polyfillsInstalled = true;
  }
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function ShakaVideoPlayer({
  manifestUrl,
  posterUrl,
  title,
  drmEnabled = false,
  drmSystem = 'org.w3.clearkey',
  licenseUrl = null,
  fallbackDuration = null,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const playerRef = useRef(null);
  const progressBarRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const feedbackTimerRef = useRef(null);

  const playableUrl = useMemo(() => toProxiedCdnUrl(manifestUrl), [manifestUrl]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverPercent, setHoverPercent] = useState(null);
  const [hoverTime, setHoverTime] = useState(0);

  // Settings menu: null | 'main' | 'quality' | 'speed' | 'subtitles'
  const [settingsPanel, setSettingsPanel] = useState(null);
  const [qualityLevels, setQualityLevels] = useState([]);
  const [selectedTrackId, setSelectedTrackId] = useState(null); // null = Auto ABR
  const [activeHeight, setActiveHeight] = useState(null);
  const [textTracks, setTextTracks] = useState([]);
  const [activeTextTrackId, setActiveTextTrackId] = useState(null);

  const [playerError, setPlayerError] = useState('');
  const [retryToken, setRetryToken] = useState(0);
  const [feedbackBadge, setFeedbackBadge] = useState(null);

  const triggerFeedback = useCallback((label) => {
    setFeedbackBadge({ id: Date.now(), label });
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackBadge(null);
    }, 650);
  }, []);

  const scheduleHideControls = useCallback(() => {
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
    }
    setShowControls(true);
    hideControlsTimerRef.current = setTimeout(() => {
      const video = videoRef.current;
      if (video && !video.paused && !settingsPanel) {
        setShowControls(false);
      }
    }, 2500);
  }, [settingsPanel]);

  const syncTracksFromPlayer = useCallback((player) => {
    const variants = player.getVariantTracks() || [];
    const byHeight = new Map();
    let currentActiveHeight = null;

    for (const track of variants) {
      if (track.active && track.height) {
        currentActiveHeight = track.height;
      }
      if (!track.height) continue;
      const existing = byHeight.get(track.height);
      if (!existing || (track.bandwidth || 0) > (existing.bandwidth || 0)) {
        byHeight.set(track.height, track);
      }
    }

    const sortedLevels = Array.from(byHeight.values())
      .map((track) => ({
        id: track.id,
        height: track.height,
        bandwidth: track.bandwidth || 0,
        label: `${track.height}p`,
        track,
      }))
      .sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth);

    setQualityLevels(sortedLevels);
    setActiveHeight(currentActiveHeight);

    const texts = (player.getTextTracks() || []).map((t) => ({
      id: t.id,
      language: t.language || 'und',
      label: t.label || t.language || 'Subtitles',
      active: Boolean(t.active),
    }));
    setTextTracks(texts);
    const activeText = texts.find((t) => t.active);
    setActiveTextTrackId(activeText ? activeText.id : null);
  }, []);

  // Initialize Shaka Player (supports ClearKey DRM DASH + legacy unencrypted HLS)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playableUrl) return undefined;

    ensurePolyfills();

    if (!shaka.Player.isBrowserSupported()) {
      queueMicrotask(() => {
        setPlayerError('Shaka Player / MSE is not supported in this browser.');
      });
      return undefined;
    }

    let cancelled = false;
    const player = new shaka.Player();
    playerRef.current = player;

    const onErrorEvent = (event) => {
      const err = event?.detail;
      if (!err) return;
      if (err.severity === shaka.util.Error.Severity.CRITICAL) {
        setPlayerError(
          `Playback error (${err.code}). Check DRM license or stream availability.`
        );
      }
    };

    const onAdaptation = () => {
      if (!cancelled) syncTracksFromPlayer(player);
    };

    const onBuffering = (event) => {
      if (!cancelled) setIsBuffering(Boolean(event?.buffering));
    };

    player.addEventListener('error', onErrorEvent);
    player.addEventListener('adaptation', onAdaptation);
    player.addEventListener('trackschanged', onAdaptation);
    player.addEventListener('buffering', onBuffering);

    const init = async () => {
      try {
        await player.attach(video);
        if (cancelled) return;

        // Forward cookies (CloudFront Signed Cookies + license credentials)
        const netEngine = player.getNetworkingEngine();
        netEngine.registerRequestFilter((type, request) => {
          if (
            type === shaka.net.NetworkingEngine.RequestType.MANIFEST ||
            type === shaka.net.NetworkingEngine.RequestType.SEGMENT ||
            type === shaka.net.NetworkingEngine.RequestType.LICENSE
          ) {
            request.allowCrossSiteCredentials = true;
          }
          if (type === shaka.net.NetworkingEngine.RequestType.LICENSE) {
            request.headers['Content-Type'] = 'application/json';
          }
        });

        // Workaround for MPDs previously packaged without --generate_static_live_mpd:
        // convert type="dynamic" (live) to type="static" (VOD) so Shaka starts at 0:00
        // and stops polling manifest.mpd repeatedly.
        netEngine.registerResponseFilter((type, response) => {
          if (type !== shaka.net.NetworkingEngine.RequestType.MANIFEST) return;
          if (!response?.uri?.toLowerCase().includes('.mpd')) return;

          const decoder = new TextDecoder('utf-8');
          const xml = decoder.decode(response.data);
          if (!/type\s*=\s*"dynamic"/i.test(xml)) return;

          let patched = xml
            .replace(/type\s*=\s*"dynamic"/i, 'type="static"')
            .replace(/\s+(minimumUpdatePeriod|availabilityStartTime|timeShiftBufferDepth|suggestedPresentationDelay|publishTime)\s*=\s*"[^"]*"/gi, '');

          if (
            !/mediaPresentationDuration\s*=/i.test(patched) &&
            Number.isFinite(Number(fallbackDuration)) &&
            Number(fallbackDuration) > 0
          ) {
            patched = patched.replace(
              /<MPD\b/i,
              `<MPD mediaPresentationDuration="PT${Math.round(Number(fallbackDuration))}S"`
            );
          }

          response.data = new TextEncoder().encode(patched).buffer;
        });

        const config = {
          abr: {
            enabled: true,
          },
          streaming: {
            bufferingGoal: 30,
            bufferBehind: 30,
            rebufferingGoal: 2,
          },
        };

        if (drmEnabled && licenseUrl) {
          config.drm = {
            servers: {
              [drmSystem || 'org.w3.clearkey']: licenseUrl,
            },
          };
        }

        player.configure(config);
        setPlayerError('');
        setSelectedTrackId(null);

        await player.load(playableUrl, 0);
        if (cancelled) return;
        syncTracksFromPlayer(player);
      } catch (err) {
        if (cancelled || err?.code === shaka.util.Error.Code.LOAD_INTERRUPTED) {
          return;
        }
        setPlayerError(
          err?.message ||
            'Failed to load stream. Ensure the manifest and DRM license are reachable.'
        );
      }
    };

    init();

    return () => {
      cancelled = true;
      player.removeEventListener('error', onErrorEvent);
      player.removeEventListener('adaptation', onAdaptation);
      player.removeEventListener('trackschanged', onAdaptation);
      player.removeEventListener('buffering', onBuffering);
      player.destroy().catch(() => {});
      playerRef.current = null;
    };
  }, [playableUrl, drmEnabled, drmSystem, licenseUrl, fallbackDuration, retryToken, syncTracksFromPlayer]);

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const updateBuffered = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.buffered || video.buffered.length === 0) {
      setBufferedEnd(0);
      return;
    }
    const ct = video.currentTime;
    for (let i = 0; i < video.buffered.length; i += 1) {
      const start = video.buffered.start(i);
      const end = video.buffered.end(i);
      if (ct >= start - 0.5 && ct <= end) {
        setBufferedEnd(end);
        return;
      }
    }
    setBufferedEnd(video.buffered.end(video.buffered.length - 1));
  }, []);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      video.play().catch(() => {});
      triggerFeedback('Play');
    } else {
      video.pause();
      triggerFeedback('Pause');
    }
    scheduleHideControls();
  }, [scheduleHideControls, triggerFeedback]);

  const seekBy = useCallback(
    (deltaSeconds) => {
      const video = videoRef.current;
      if (!video) return;
      const maxDur = Number.isFinite(video.duration) ? video.duration : duration;
      const nextTime = Math.max(
        0,
        Math.min(maxDur || 0, video.currentTime + deltaSeconds)
      );
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      triggerFeedback(deltaSeconds > 0 ? `+${deltaSeconds}s` : `${deltaSeconds}s`);
      scheduleHideControls();
    },
    [duration, scheduleHideControls, triggerFeedback]
  );

  const seekToClientX = useCallback(
    (clientX) => {
      const bar = progressBarRef.current;
      const video = videoRef.current;
      if (!bar || !video || !duration) return;
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetTime = ratio * duration;
      video.currentTime = targetTime;
      setCurrentTime(targetTime);
    },
    [duration]
  );

  const handleBarPointerDown = (e) => {
    e.stopPropagation();
    setIsScrubbing(true);
    seekToClientX(e.clientX);
    scheduleHideControls();
  };

  useEffect(() => {
    if (!isScrubbing) return undefined;

    const handlePointerMove = (e) => seekToClientX(e.clientX);
    const handlePointerUp = () => setIsScrubbing(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isScrubbing, seekToClientX]);

  const handleBarMouseMove = (e) => {
    const bar = progressBarRef.current;
    if (!bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverPercent(ratio * 100);
    setHoverTime(ratio * duration);
  };

  const handleVolumeChange = useCallback((nextVol) => {
    const video = videoRef.current;
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    setIsMuted(clamped === 0);
    if (video) {
      video.volume = clamped;
      video.muted = clamped === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      const restored = volume > 0 ? volume : 0.7;
      video.muted = false;
      video.volume = restored;
      setVolume(restored);
      setIsMuted(false);
      triggerFeedback(`${Math.round(restored * 100)}%`);
    } else {
      video.muted = true;
      setIsMuted(true);
      triggerFeedback('Muted');
    }
  }, [volume, triggerFeedback]);

  const handleSelectQuality = (levelObj) => {
    const player = playerRef.current;
    if (!player) return;

    if (!levelObj) {
      player.configure({ abr: { enabled: true } });
      setSelectedTrackId(null);
    } else {
      player.configure({ abr: { enabled: false } });
      player.selectVariantTrack(levelObj.track, true);
      setSelectedTrackId(levelObj.id);
      setActiveHeight(levelObj.height);
    }
    setSettingsPanel(null);
  };

  const handleSelectTextTrack = (trackId) => {
    const player = playerRef.current;
    if (!player) return;

    if (!trackId) {
      player.setTextTrackVisibility(false);
      setActiveTextTrackId(null);
    } else {
      const target = (player.getTextTracks() || []).find((t) => t.id === trackId);
      if (target) {
        player.selectTextTrack(target);
        player.setTextTrackVisibility(true);
        setActiveTextTrackId(target.id);
      }
    }
    setSettingsPanel(null);
  };

  const handleSelectPlaybackRate = (rate) => {
    const video = videoRef.current;
    if (video) {
      video.playbackRate = rate;
    }
    setPlaybackRate(rate);
    setSettingsPanel(null);
  };

  const togglePictureInPicture = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP rejection
    }
  };

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) {
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'arrowleft':
        case 'j':
          e.preventDefault();
          seekBy(-10);
          break;
        case 'arrowright':
        case 'l':
          e.preventDefault();
          seekBy(10);
          break;
        case 'arrowup':
          e.preventDefault();
          handleVolumeChange(volume + 0.1);
          break;
        case 'arrowdown':
          e.preventDefault();
          handleVolumeChange(volume - 0.1);
          break;
        case 'm':
          e.preventDefault();
          toggleMute();
          break;
        case 'f':
          e.preventDefault();
          toggleFullscreen();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    togglePlayPause,
    seekBy,
    handleVolumeChange,
    volume,
    toggleMute,
    toggleFullscreen,
  ]);

  const playedPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPercent =
    duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  const selectedLevelObj = qualityLevels.find((l) => l.id === selectedTrackId);
  const activeQualityLabel =
    selectedTrackId === null
      ? activeHeight
        ? `Auto (${activeHeight}p)`
        : 'Auto'
      : selectedLevelObj?.label || 'Auto';

  const activeTextTrackObj = textTracks.find((t) => t.id === activeTextTrackId);

  const VolumeIcon =
    isMuted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHideControls}
      onMouseLeave={() => {
        if (isPlaying && !settingsPanel) setShowControls(false);
      }}
      className="group relative aspect-video w-full select-none overflow-hidden rounded-xl bg-black ring-1 ring-white/10"
    >
      <video
        ref={videoRef}
        poster={posterUrl || undefined}
        playsInline
        preload="auto"
        onClick={() => {
          if (settingsPanel) {
            setSettingsPanel(null);
            return;
          }
          togglePlayPause();
        }}
        onDoubleClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const clickedRight = e.clientX - rect.left > rect.width / 2;
          seekBy(clickedRight ? 10 : -10);
        }}
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
          scheduleHideControls();
        }}
        onPause={() => {
          setIsPlaying(false);
          setShowControls(true);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setShowControls(true);
        }}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
        onTimeUpdate={(e) => {
          if (!isScrubbing) {
            setCurrentTime(e.currentTarget.currentTime);
          }
          updateBuffered();
        }}
        onProgress={updateBuffered}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          updateBuffered();
        }}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        aria-label={title || 'Video player'}
        className="h-full w-full cursor-pointer object-contain"
      />

      {drmEnabled && (
        <div
          title="Encrypted with CENC ClearKey DRM"
          className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-black/65 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300 backdrop-blur-sm"
        >
          <Lock className="h-3 w-3" />
          <span>DRM</span>
        </div>
      )}

      {isBuffering && !playerError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <Loader2 className="h-12 w-12 animate-spin text-white drop-shadow" />
        </div>
      )}

      {!isPlaying && !isBuffering && !playerError && currentTime === 0 && (
        <button
          type="button"
          onClick={togglePlayPause}
          aria-label="Play video"
          className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FF0000]/90 text-white shadow-xl transition-transform hover:scale-105"
        >
          <Play className="ml-1 h-7 w-7 fill-current" />
        </button>
      )}

      {feedbackBadge && (
        <div
          key={feedbackBadge.id}
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/75 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm"
        >
          {feedbackBadge.label}
        </div>
      )}

      {playerError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center">
          <AlertCircle className="h-10 w-10 text-rose-400" />
          <p className="max-w-md text-sm font-medium text-zinc-100">
            {playerError}
          </p>
          <button
            type="button"
            onClick={() => {
              setPlayerError('');
              setRetryToken((n) => n + 1);
            }}
            className="rounded-full bg-[#FF0000] px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
          >
            Retry Playback
          </button>
        </div>
      )}

      {settingsPanel && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-16 right-3 z-30 w-60 overflow-hidden rounded-xl border border-white/15 bg-[#181818]/95 text-xs text-[#F1F1F1] shadow-2xl backdrop-blur-md"
        >
          {settingsPanel === 'main' && (
            <div className="py-1.5">
              <button
                type="button"
                onClick={() => setSettingsPanel('speed')}
                className="flex w-full items-center justify-between px-3.5 py-2.5 hover:bg-white/10"
              >
                <span className="font-medium">Playback speed</span>
                <span className="flex items-center gap-1 text-[#AAAAAA]">
                  {playbackRate === 1 ? 'Normal' : `${playbackRate}x`}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsPanel('quality')}
                className="flex w-full items-center justify-between px-3.5 py-2.5 hover:bg-white/10"
              >
                <span className="font-medium">Quality</span>
                <span className="flex items-center gap-1 text-[#AAAAAA]">
                  {activeQualityLabel}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
              {textTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSettingsPanel('subtitles')}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 hover:bg-white/10"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Subtitles className="h-3.5 w-3.5" />
                    Subtitles
                  </span>
                  <span className="flex items-center gap-1 text-[#AAAAAA]">
                    {activeTextTrackObj?.label || 'Off'}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              )}
              <div className="flex items-center justify-between border-t border-white/10 px-3.5 py-2 text-[11px] text-[#AAAAAA]">
                <span>Protection</span>
                <span className={drmEnabled ? 'text-emerald-300' : 'text-zinc-400'}>
                  {drmEnabled ? 'ClearKey DRM' : 'Signed Cookies'}
                </span>
              </div>
            </div>
          )}

          {settingsPanel === 'speed' && (
            <div className="py-1.5">
              <button
                type="button"
                onClick={() => setSettingsPanel('main')}
                className="flex w-full items-center gap-1.5 border-b border-white/10 px-3 py-2 font-semibold text-[#F1F1F1] hover:bg-white/10"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Playback speed</span>
              </button>
              <div className="max-h-56 overflow-y-auto py-1">
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => handleSelectPlaybackRate(rate)}
                    className="flex w-full items-center justify-between px-3.5 py-2 hover:bg-white/10"
                  >
                    <span>{rate === 1 ? 'Normal' : `${rate}x`}</span>
                    {playbackRate === rate && (
                      <Check className="h-3.5 w-3.5 text-[#FF0000]" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {settingsPanel === 'quality' && (
            <div className="py-1.5">
              <button
                type="button"
                onClick={() => setSettingsPanel('main')}
                className="flex w-full items-center gap-1.5 border-b border-white/10 px-3 py-2 font-semibold text-[#F1F1F1] hover:bg-white/10"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Quality</span>
              </button>
              <div className="max-h-56 overflow-y-auto py-1">
                <button
                  type="button"
                  onClick={() => handleSelectQuality(null)}
                  className="flex w-full items-center justify-between px-3.5 py-2 hover:bg-white/10"
                >
                  <span>
                    Auto
                    {activeHeight && selectedTrackId === null ? ` (${activeHeight}p)` : ''}
                  </span>
                  {selectedTrackId === null && (
                    <Check className="h-3.5 w-3.5 text-[#FF0000]" />
                  )}
                </button>
                {qualityLevels.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => handleSelectQuality(lvl)}
                    className="flex w-full items-center justify-between px-3.5 py-2 hover:bg-white/10"
                  >
                    <span>{lvl.label}</span>
                    {selectedTrackId === lvl.id && (
                      <Check className="h-3.5 w-3.5 text-[#FF0000]" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {settingsPanel === 'subtitles' && (
            <div className="py-1.5">
              <button
                type="button"
                onClick={() => setSettingsPanel('main')}
                className="flex w-full items-center gap-1.5 border-b border-white/10 px-3 py-2 font-semibold text-[#F1F1F1] hover:bg-white/10"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Subtitles</span>
              </button>
              <div className="max-h-56 overflow-y-auto py-1">
                <button
                  type="button"
                  onClick={() => handleSelectTextTrack(null)}
                  className="flex w-full items-center justify-between px-3.5 py-2 hover:bg-white/10"
                >
                  <span>Off</span>
                  {activeTextTrackId === null && (
                    <Check className="h-3.5 w-3.5 text-[#FF0000]" />
                  )}
                </button>
                {textTracks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTextTrack(t.id)}
                    className="flex w-full items-center justify-between px-3.5 py-2 hover:bg-white/10"
                  >
                    <span>{t.label}</span>
                    {activeTextTrackId === t.id && (
                      <Check className="h-3.5 w-3.5 text-[#FF0000]" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-2.5 pt-10 transition-opacity duration-200 ${
          showControls || !isPlaying || settingsPanel
            ? 'opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
      >
        <div
          ref={progressBarRef}
          onPointerDown={handleBarPointerDown}
          onMouseMove={handleBarMouseMove}
          onMouseLeave={() => setHoverPercent(null)}
          role="slider"
          aria-label="Seek video"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={Math.floor(currentTime)}
          tabIndex={0}
          className="group/bar relative mb-2 flex h-4 cursor-pointer items-center"
        >
          {hoverPercent !== null && duration > 0 && (
            <div
              style={{ left: `${hoverPercent}%` }}
              className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded bg-black/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white tabular-nums"
            >
              {formatTime(hoverTime)}
            </div>
          )}

          <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/bar:h-1.5">
            <div
              style={{ width: `${bufferedPercent}%` }}
              className="absolute inset-y-0 left-0 bg-white/45 transition-[width] duration-150"
            />
            <div
              style={{ width: `${playedPercent}%` }}
              className="absolute inset-y-0 left-0 bg-[#FF0000]"
            />
          </div>

          <div
            style={{ left: `${playedPercent}%` }}
            className={`pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#FF0000] shadow transition-transform ${
              isScrubbing ? 'scale-110' : 'scale-0 group-hover/bar:scale-100'
            }`}
          />
        </div>

        <div className="flex items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="rounded-lg p-1.5 hover:bg-white/15"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              title="Rewind 10s (J / Left)"
              className="flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-xs font-semibold hover:bg-white/15"
            >
              <RotateCcw className="h-4 w-4" />
              <span>10</span>
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              title="Forward 10s (L / Right)"
              className="flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-xs font-semibold hover:bg-white/15"
            >
              <span>10</span>
              <RotateCw className="h-4 w-4" />
            </button>

            <div className="group/vol flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                title="Mute (M)"
                className="rounded-lg p-1.5 hover:bg-white/15"
              >
                <VolumeIcon className="h-5 w-5" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="hidden h-1 w-16 cursor-pointer accent-white sm:block"
              />
            </div>

            <span className="ml-1 font-mono text-xs text-zinc-200 tabular-nums">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSettingsPanel((prev) => (prev ? null : 'main'))}
              aria-label="Player settings"
              title="Settings (Quality, Speed & Subtitles)"
              className={`rounded-lg p-1.5 transition-transform hover:bg-white/15 ${
                settingsPanel ? 'rotate-45 text-white' : ''
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>

            {typeof document !== 'undefined' &&
              document.pictureInPictureEnabled && (
                <button
                  type="button"
                  onClick={togglePictureInPicture}
                  aria-label="Picture in Picture"
                  title="Picture-in-Picture"
                  className="hidden rounded-lg p-1.5 hover:bg-white/15 sm:inline-flex"
                >
                  <PictureInPicture2 className="h-5 w-5" />
                </button>
              )}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              title="Fullscreen (F)"
              className="rounded-lg p-1.5 hover:bg-white/15"
            >
              {isFullscreen ? (
                <Minimize className="h-5 w-5" />
              ) : (
                <Maximize className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
