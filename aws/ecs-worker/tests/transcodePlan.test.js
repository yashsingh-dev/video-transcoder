import { describe, it, expect } from 'vitest';
import {
  buildFfmpegArgs,
  buildMasterPlaylist,
  buildThumbnailArgs,
  parseProbeMetadata,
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

  it('handles portrait 1080x1920 videos without upscaling or distortion', () => {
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

    const master = buildMasterPlaylist(ladder, true);
    expect(master).toContain('RESOLUTION=1080x1920');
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
});
