export const ABR_RUNGS = [
  { height: 1080, label: '1080p', videoBitrate: '5000k', maxrate: '5350k', bufsize: '7500k', bandwidth: 5500000 },
  { height: 720,  label: '720p',  videoBitrate: '2800k', maxrate: '2996k', bufsize: '4200k', bandwidth: 3100000 },
  { height: 480,  label: '480p',  videoBitrate: '1400k', maxrate: '1498k', bufsize: '2100k', bandwidth: 1600000 },
  { height: 360,  label: '360p',  videoBitrate: '800k',  maxrate: '856k',  bufsize: '1200k', bandwidth: 950000  },
  { height: 240,  label: '240p',  videoBitrate: '450k',  maxrate: '482k',  bufsize: '675k',  bandwidth: 550000  },
  { height: 144,  label: '144p',  videoBitrate: '220k',  maxrate: '235k',  bufsize: '330k',  bandwidth: 300000  },
];

const DEFAULT_MAX_DURATION_SEC = 4 * 60 * 60; // 4 hours max guard against corrupt/bomb files

export function parseProbeMetadata(probeJson, maxDurationSec = DEFAULT_MAX_DURATION_SEC) {
  const streams = Array.isArray(probeJson?.streams) ? probeJson.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');

  if (!videoStream) {
    throw new Error('No valid video stream found in uploaded file.');
  }

  const width = Number(videoStream.width);
  const height = Number(videoStream.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Invalid video dimensions reported by ffprobe.');
  }

  const rawDuration = Number(probeJson?.format?.duration ?? videoStream.duration ?? 0);
  if (!Number.isFinite(rawDuration) || rawDuration <= 0 || rawDuration > maxDurationSec) {
    throw new Error(`Invalid or unsupported video duration (${rawDuration}s).`);
  }

  const hasAudio = streams.some((s) => s.codec_type === 'audio');
  const shortSide = Math.min(width, height);
  const isPortrait = height > width;

  return {
    width,
    height,
    shortSide,
    isPortrait,
    durationSeconds: Math.round(rawDuration),
    hasAudio,
  };
}

/**
 * Selects all ABR rungs at or below the source video's short-side resolution,
 * capped at 1080p (so 4K/2K downscale to 1080p..144p, 720p -> 720p..144p, etc.).
 */
export function selectDownwardLadder(shortSide) {
  const maxTarget = Math.min(1080, shortSide);
  const rungs = ABR_RUNGS.filter((r) => r.height <= maxTarget);
  if (rungs.length === 0) {
    return [ABR_RUNGS[ABR_RUNGS.length - 1]];
  }
  return rungs;
}

export function buildFfmpegArgs({ inputPath, outputDir, ladder, hasAudio, isPortrait }) {
  const splitLabels = ladder.map((_, i) => `[v${i}]`).join('');
  const scaleFilters = ladder
    .map((rung, i) => {
      const scaleExpr = isPortrait ? `scale=${rung.height}:-2` : `scale=-2:${rung.height}`;
      return `[v${i}]${scaleExpr}[v${i}out]`;
    })
    .join(';');

  const filterComplex = `[0:v]split=${ladder.length}${splitLabels};${scaleFilters}`;

  const args = ['-y', '-progress', 'pipe:1', '-nostats', '-i', inputPath, '-filter_complex', filterComplex];

  ladder.forEach((rung, i) => {
    args.push(
      '-map', `[v${i}out]`,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-profile:v', 'main',
      '-pix_fmt', 'yuv420p',
      '-b:v', rung.videoBitrate,
      '-maxrate', rung.maxrate,
      '-bufsize', rung.bufsize,
      '-force_key_frames', 'expr:gte(t,n_forced*2)',
      '-sc_threshold', '0'
    );

    if (hasAudio) {
      args.push('-map', '0:a:0', '-c:a', 'aac', '-b:a', '128k', '-ac', '2');
    }

    args.push(
      '-f', 'hls',
      '-hls_time', '4',
      '-hls_playlist_type', 'vod',
      '-hls_flags', 'independent_segments',
      '-hls_segment_filename', `${outputDir}/${rung.label}/seg_%03d.ts`,
      `${outputDir}/${rung.label}/index.m3u8`
    );
  });

  return args;
}

export function buildMasterPlaylist(ladder, isPortrait, hasAudio = true) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3'];
  const codecs = hasAudio ? 'avc1.4d401f,mp4a.40.2' : 'avc1.4d401f';

  for (const rung of ladder) {
    const approxLongSide = Math.round((rung.height * 16) / 9 / 2) * 2;
    const resolution = isPortrait
      ? `${rung.height}x${approxLongSide}`
      : `${approxLongSide}x${rung.height}`;

    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${rung.bandwidth},RESOLUTION=${resolution},CODECS="${codecs}"`
    );
    lines.push(`${rung.label}/index.m3u8`);
  }

  return `${lines.join('\n')}\n`;
}

export function buildThumbnailArgs({ inputPath, outputPath, durationSeconds, isPortrait = false }) {
  const seekTime = Number(durationSeconds) > 2 ? '00:00:02' : '00:00:00';
  const scaleFilter = isPortrait ? 'scale=-2:640' : 'scale=640:-2';

  return [
    '-y',
    '-ss',
    seekTime,
    '-i',
    inputPath,
    '-vframes',
    '1',
    '-vf',
    scaleFilter,
    '-q:v',
    '3',
    outputPath,
  ];
}
