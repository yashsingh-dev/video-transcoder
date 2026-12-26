import { describe, it, expect } from 'vitest';
import {
  buildFfmpegArgs,
  buildMasterPlaylist,
  buildMp4FfmpegArgs,
  buildShakaPackagerArgs,
  buildThumbnailArgs,
  computeOutputDimensions,
  generateClearKeyPair,
  parseProbeMetadata,
  selectAudioBitrate,
  selectDownwardLadder,
} from '../src/transcodePlan.js';

describe('transcodePlan', () => {
  it('caps 4K and 2K landscape videos at 1080p downward ladder', () => {
    const meta4k = parseProbeMetadata({
      streams: [
        { codec_type: 'video', width: 3840, height: 2160 },
        { codec_type: 'audio', codec_name: 'aac' },
      ],
      format: { duration: '125.4' },
    });

    expect(meta4k.shortSide).toBe(2160);
    expect(meta4k.isPortrait).toBe(false);
    expect(meta4k.hasAudio).toBe(true);
    expect(selectDownwardLadder(meta4k.shortSide).map((r) => r.label)).toEqual([
      '1080p',
      '720p',
      '480p',
      '360p',
      '240p',
      '144p',
    ]);
  });

  it('excludes 1080p when source video is 720p', () => {
    expect(selectDownwardLadder(720).map((r) => r.label)).toEqual([
      '720p',
      '480p',
      '360p',
      '240p',
      '144p',
    ]);
  });

  it('scales audio bitrate per ladder tier (128k / 96k / 64k)', () => {
    expect(selectAudioBitrate(selectDownwardLadder(1080))).toBe('128k');
    expect(selectAudioBitrate(selectDownwardLadder(720))).toBe('128k');
    expect(selectAudioBitrate(selectDownwardLadder(480))).toBe('96k');
    expect(selectAudioBitrate(selectDownwardLadder(360))).toBe('96k');
    expect(selectAudioBitrate(selectDownwardLadder(240))).toBe('64k');
    expect(selectAudioBitrate(selectDownwardLadder(144))).toBe('64k');
  });

  it('computes exact output dimensions for ultrawide and portrait videos', () => {
    expect(computeOutputDimensions(1080, 2560, 1080, false)).toEqual({ width: 2560, height: 1080 });
    expect(computeOutputDimensions(720, 2560, 1080, false)).toEqual({ width: 1706, height: 720 });
    expect(computeOutputDimensions(1080, 1080, 1920, true)).toEqual({ width: 1080, height: 1920 });
    expect(computeOutputDimensions(720, 1080, 1920, true)).toEqual({ width: 720, height: 1280 });
  });

  it('builds fMP4 video-only rungs + single loudness-normalized 48kHz separate audio rendition', () => {
    const ladder = selectDownwardLadder(1080);
    const args = buildFfmpegArgs({
      inputPath: '/tmp/in.mp4',
      outputDir: '/tmp/hls',
      ladder,
      hasAudio: true,
      isPortrait: false,
    });
    const joined = args.join(' ');

    // Video uses fMP4 init.mp4 + .m4s + per-rung H.264 levels
    expect(joined).toContain('-hls_segment_type fmp4');
    expect(joined).toContain('-hls_fmp4_init_filename init.mp4');
    expect(joined).toContain('/tmp/hls/1080p/seg_%03d.m4s');
    expect(joined).toContain('-level:v 4.0');
    expect(joined).toContain('-level:v 3.1');
    expect(joined).toContain('-level:v 3.0');

    // Audio is encoded ONCE (separate output) with -ar 48000 and loudnorm
    expect(joined.match(/0:a:0/g)).toHaveLength(1);
    expect(joined).toContain('-ar 48000');
    expect(joined).toContain('loudnorm=I=-16:TP=-1.5:LRA=11');
    expect(joined).toContain('-b:a 128k');
    expect(joined).toContain('/tmp/hls/audio/index.m3u8');

    const master = buildMasterPlaylist(ladder, false, true, 2560, 1080);
    expect(master).toContain('#EXT-X-VERSION:7');
    expect(master).toContain('#EXT-X-INDEPENDENT-SEGMENTS');
    expect(master).toContain('#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Default",DEFAULT=YES,AUTOSELECT=YES,URI="audio/index.m3u8"');
    expect(master).toContain('RESOLUTION=2560x1080,CODECS="avc1.4d4028,mp4a.40.2",AUDIO="audio"');
    expect(master).toContain('RESOLUTION=1706x720,CODECS="avc1.4d401f,mp4a.40.2",AUDIO="audio"');
  });

  it('handles portrait 1080x1920 silent videos without upscaling, distortion, or audio track', () => {
    const metaPortrait = parseProbeMetadata({
      streams: [{ codec_type: 'video', width: 1080, height: 1920 }],
      format: { duration: '30' },
    });

    expect(metaPortrait.isPortrait).toBe(true);
    expect(metaPortrait.hasAudio).toBe(false);
    expect(metaPortrait.shortSide).toBe(1080);

    const ladder = selectDownwardLadder(metaPortrait.shortSide);
    const args = buildFfmpegArgs({
      inputPath: '/tmp/in.mp4',
      outputDir: '/tmp/hls',
      ladder,
      hasAudio: metaPortrait.hasAudio,
      isPortrait: metaPortrait.isPortrait,
    });

    expect(args.join(' ')).toContain('scale=1080:-2');
    expect(args.join(' ')).not.toContain('0:a:0');

    const master = buildMasterPlaylist(ladder, true, false, 1080, 1920);
    expect(master).toContain('#EXT-X-VERSION:7');
    expect(master).not.toContain('#EXT-X-MEDIA:TYPE=AUDIO');
    expect(master).not.toContain('AUDIO="audio"');
    expect(master).toContain('RESOLUTION=1080x1920,CODECS="avc1.4d4028"');
    expect(master).toContain('1080p/index.m3u8');
  });

  it('rejects missing video streams or excessive duration bombs', () => {
    expect(() =>
      parseProbeMetadata({ streams: [{ codec_type: 'audio' }], format: { duration: '10' } })
    ).toThrow();

    expect(() =>
      parseProbeMetadata(
        { streams: [{ codec_type: 'video', width: 1920, height: 1080 }], format: { duration: '99999' } },
        3600
      )
    ).toThrow();
  });

  it('extracts thumbnail at 00:00:02 when duration > 2s, or 00:00:00 when <= 2s', () => {
    const longArgs = buildThumbnailArgs({
      inputPath: '/tmp/in.mp4',
      outputPath: '/tmp/out/thumbnail.jpg',
      durationSeconds: 31,
      isPortrait: false,
    });
    expect(longArgs).toContain('00:00:02');
    expect(longArgs).toContain('scale=640:-2');
    expect(longArgs).toContain('-vframes');

    const shortArgs = buildThumbnailArgs({
      inputPath: '/tmp/in.mp4',
      outputPath: '/tmp/out/thumbnail.jpg',
      durationSeconds: 2,
      isPortrait: true,
    });
    expect(shortArgs).toContain('00:00:00');
    expect(shortArgs).toContain('scale=-2:640');
  });

  it('generates valid 128-bit hex ClearKey pairs', () => {
    const pair = generateClearKeyPair();
    expect(pair.keyId).toMatch(/^[0-9a-f]{32}$/);
    expect(pair.key).toMatch(/^[0-9a-f]{32}$/);
    expect(pair.keyId).not.toBe(pair.key);
  });

  it('builds intermediate MP4 FFmpeg args and Shaka Packager CENC ClearKey args', () => {
    const ladder = selectDownwardLadder(720);
    const mp4Args = buildMp4FfmpegArgs({
      inputPath: '/tmp/in.mp4',
      intermediateDir: '/tmp/mp4',
      ladder,
      hasAudio: true,
      isPortrait: false,
    });
    expect(mp4Args).toContain('/tmp/mp4/720p.mp4');
    expect(mp4Args).toContain('/tmp/mp4/144p.mp4');
    expect(mp4Args).toContain('/tmp/mp4/audio.mp4');

    const { keyId, key } = generateClearKeyPair();
    const packArgs = buildShakaPackagerArgs({
      intermediateDir: '/tmp/mp4',
      outputDir: '/tmp/hls',
      ladder,
      hasAudio: true,
      keyId,
      key,
    });
    const joined = packArgs.join(' ');
    expect(joined).toContain('stream=video');
    expect(joined).toContain('stream=audio');
    expect(joined).toContain('--enable_raw_key_encryption');
    expect(joined).toContain(`--keys label=:key_id=${keyId}:key=${key}`);
    expect(joined).toContain('--protection_scheme cenc');
    expect(joined).toContain('--clear_lead 0');
    expect(joined).toContain('--generate_static_live_mpd');
    expect(joined).toContain('--mpd_output /tmp/hls/manifest.mpd');
    expect(joined).toContain('--hls_master_playlist_output /tmp/hls/master.m3u8');
  });
});
