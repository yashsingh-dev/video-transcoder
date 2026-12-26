import crypto from 'node:crypto';

export const ABR_RUNGS = [
  {
    height: 1080,
    label: '1080p',
    videoBitrate: '5000k',
    maxrate: '5350k',
    bufsize: '7500k',
    audioBitrate: '128k',
    level: '4.0',
    videoCodec: 'avc1.4d4028',
    bandwidth: 5500000,
  },
  {
    height: 720,
    label: '720p',
    videoBitrate: '2800k',
    maxrate: '2996k',
    bufsize: '4200k',
    audioBitrate: '128k',
    level: '3.1',
    videoCodec: 'avc1.4d401f',
    bandwidth: 3100000,
  },
  {
    height: 480,
    label: '480p',
    videoBitrate: '1400k',
    maxrate: '1498k',
    bufsize: '2100k',
    audioBitrate: '96k',
    level: '3.1',
    videoCodec: 'avc1.4d401f',
    bandwidth: 1600000,
  },
  {
    height: 360,
    label: '360p',
    videoBitrate: '800k',
    maxrate: '856k',
    bufsize: '1200k',
    audioBitrate: '96k',
    level: '3.0',
    videoCodec: 'avc1.4d401e',
    bandwidth: 950000,
  },
  {
    height: 240,
    label: '240p',
    videoBitrate: '450k',
    maxrate: '482k',
    bufsize: '675k',
    audioBitrate: '64k',
    level: '2.1',
    videoCodec: 'avc1.4d4015',
    bandwidth: 550000,
  },
  {
    height: 144,
    label: '144p',
    videoBitrate: '220k',
    maxrate: '235k',
    bufsize: '330k',
    audioBitrate: '64k',
    level: '2.0',
    videoCodec: 'avc1.4d4014',
    bandwidth: 300000,
  },
];

const DEFAULT_MAX_DURATION_SEC = 4 * 60 * 60; // 4 hours max guard against corrupt/bomb files
const AUDIO_SAMPLE_RATE = '48000';
const LOUDNORM_FILTER = 'loudnorm=I=-16:TP=-1.5:LRA=11';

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

/**
 * Selects the scaled audio bitrate matching the highest video rung in the ladder.
 * Used for the single separate audio rendition (128k for 720p/1080p, 96k for 360p/480p, 64k for <=240p).
 */
export function selectAudioBitrate(ladder) {
  return ladder[0]?.audioBitrate || '128k';
}

/**
 * Computes exact even-aligned output dimensions preserving the source video's aspect ratio.
 */
export function computeOutputDimensions(rungHeight, sourceWidth, sourceHeight, isPortrait) {
  if (
    !Number.isFinite(sourceWidth) ||
    !Number.isFinite(sourceHeight) ||
    sourceWidth <= 0 ||
    sourceHeight <= 0
  ) {
    const approxLongSide = Math.round((rungHeight * 16) / 9 / 2) * 2;
    return isPortrait
      ? { width: rungHeight, height: approxLongSide }
      : { width: approxLongSide, height: rungHeight };
  }

  if (isPortrait) {
    const outHeight = Math.round((rungHeight * sourceHeight) / sourceWidth / 2) * 2;
    return { width: rungHeight, height: outHeight };
  }

  const outWidth = Math.round((rungHeight * sourceWidth) / sourceHeight / 2) * 2;
  return { width: outWidth, height: rungHeight };
}

function bitrateToBps(bitrateStr) {
  const match = /^(\d+(?:\.\d+)?)([kKmM]?)$/.exec(String(bitrateStr));
  if (!match) return 0;
  const val = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === 'm') return Math.round(val * 1_000_000);
  if (unit === 'k') return Math.round(val * 1_000);
  return Math.round(val);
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

  // Video-only fMP4 HLS renditions with exact H.264 level and frame-rate-independent 2s keyframes
  ladder.forEach((rung, i) => {
    args.push(
      '-map', `[v${i}out]`,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-profile:v', 'main',
      '-level:v', rung.level,
      '-pix_fmt', 'yuv420p',
      '-b:v', rung.videoBitrate,
      '-maxrate', rung.maxrate,
      '-bufsize', rung.bufsize,
      '-force_key_frames', 'expr:gte(t,n_forced*2)',
      '-sc_threshold', '0',
      '-f', 'hls',
      '-hls_time', '4',
      '-hls_playlist_type', 'vod',
      '-hls_flags', 'independent_segments',
      '-hls_segment_type', 'fmp4',
      '-hls_fmp4_init_filename', 'init.mp4',
      '-hls_segment_filename', `${outputDir}/${rung.label}/seg_%03d.m4s`,
      `${outputDir}/${rung.label}/index.m3u8`
    );
  });

  // Single separate loudness-normalized fMP4 audio rendition (encoded once, shared across all video rungs)
  if (hasAudio) {
    const audioBitrate = selectAudioBitrate(ladder);
    args.push(
      '-map', '0:a:0',
      '-vn',
      '-c:a', 'aac',
      '-b:a', audioBitrate,
      '-ac', '2',
      '-af', LOUDNORM_FILTER,
      '-ar', AUDIO_SAMPLE_RATE,
      '-f', 'hls',
      '-hls_time', '4',
      '-hls_playlist_type', 'vod',
      '-hls_flags', 'independent_segments',
      '-hls_segment_type', 'fmp4',
      '-hls_fmp4_init_filename', 'init.mp4',
      '-hls_segment_filename', `${outputDir}/audio/seg_%03d.m4s`,
      `${outputDir}/audio/index.m3u8`
    );
  }

  return args;
}

export function buildMasterPlaylist(
  ladder,
  isPortrait,
  hasAudio = true,
  sourceWidth = null,
  sourceHeight = null
) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];

  const audioBitrateBps = hasAudio ? bitrateToBps(selectAudioBitrate(ladder)) : 0;

  if (hasAudio) {
    lines.push(
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Default",DEFAULT=YES,AUTOSELECT=YES,URI="audio/index.m3u8"'
    );
  }

  for (const rung of ladder) {
    const { width, height } = computeOutputDimensions(
      rung.height,
      sourceWidth,
      sourceHeight,
      isPortrait
    );
    const codecs = hasAudio ? `${rung.videoCodec},mp4a.40.2` : rung.videoCodec;
    const peakBandwidth = bitrateToBps(rung.maxrate) + audioBitrateBps;
    const audioAttr = hasAudio ? ',AUDIO="audio"' : '';

    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${peakBandwidth},RESOLUTION=${width}x${height},CODECS="${codecs}"${audioAttr}`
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

/**
 * Generates a unique 128-bit ClearKey content key pair (32-char lowercase hex each).
 */
export function generateClearKeyPair() {
  return {
    keyId: crypto.randomBytes(16).toString('hex'),
    key: crypto.randomBytes(16).toString('hex'),
  };
}

/**
 * Encodes each ABR video rung (and optional loudness-normalized audio track) to
 * intermediate MP4 files ready for Shaka Packager CENC encryption & packaging.
 */
export function buildMp4FfmpegArgs({ inputPath, intermediateDir, ladder, hasAudio, isPortrait }) {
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
      '-an',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-profile:v', 'main',
      '-level:v', rung.level,
      '-pix_fmt', 'yuv420p',
      '-b:v', rung.videoBitrate,
      '-maxrate', rung.maxrate,
      '-bufsize', rung.bufsize,
      '-force_key_frames', 'expr:gte(t,n_forced*2)',
      '-sc_threshold', '0',
      '-movflags', '+faststart',
      `${intermediateDir}/${rung.label}.mp4`
    );
  });

  if (hasAudio) {
    const audioBitrate = selectAudioBitrate(ladder);
    args.push(
      '-map', '0:a:0',
      '-vn',
      '-c:a', 'aac',
      '-b:a', audioBitrate,
      '-ac', '2',
      '-af', LOUDNORM_FILTER,
      '-ar', AUDIO_SAMPLE_RATE,
      '-movflags', '+faststart',
      `${intermediateDir}/audio.mp4`
    );
  }

  return args;
}

/**
 * Builds Shaka Packager CLI arguments to encrypt and segment intermediate MP4s into
 * CENC ClearKey-encrypted fMP4 chunks with both DASH (manifest.mpd) and HLS (master.m3u8).
 */
export function buildShakaPackagerArgs({
  intermediateDir,
  outputDir,
  ladder,
  hasAudio,
  keyId,
  key,
  segmentDurationSec = 4,
}) {
  const args = [];

  for (const rung of ladder) {
    args.push(
      `in=${intermediateDir}/${rung.label}.mp4,stream=video,init_segment=${outputDir}/${rung.label}/init.mp4,segment_template=${outputDir}/${rung.label}/seg_$Number%03d$.m4s,playlist_name=${rung.label}/index.m3u8`
    );
  }

  if (hasAudio) {
    args.push(
      `in=${intermediateDir}/audio.mp4,stream=audio,init_segment=${outputDir}/audio/init.mp4,segment_template=${outputDir}/audio/seg_$Number%03d$.m4s,playlist_name=audio/index.m3u8,hls_group_id=audio,hls_name=Default`
    );
  }

  args.push(
    '--segment_duration',
    String(segmentDurationSec),
    '--enable_raw_key_encryption',
    '--keys',
    `label=:key_id=${keyId}:key=${key}`,
    '--protection_scheme',
    'cenc',
    '--clear_lead',
    '0',
    '--generate_static_live_mpd',
    '--mpd_output',
    `${outputDir}/manifest.mpd`,
    '--hls_master_playlist_output',
    `${outputDir}/master.m3u8`
  );

  return args;
}
