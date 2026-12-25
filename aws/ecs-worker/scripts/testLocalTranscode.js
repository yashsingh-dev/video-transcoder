import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  buildFfmpegArgs,
  buildMasterPlaylist,
  parseProbeMetadata,
  selectDownwardLadder,
} from '../src/transcodePlan.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_INPUT = '/Users/apple/Pictures/sample videos/sample-3.mp4';
const inputPath = process.argv[2] || DEFAULT_INPUT;
const outputDir = path.resolve(__dirname, '../tmp-test-output');

function runCommand(bin, args, timeoutMs = 10 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`${bin} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${bin} exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

async function main() {
  const startedAt = Date.now();
  await fs.access(inputPath);
  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(outputDir, { recursive: true });

  console.log(`1. Probing input: ${inputPath}`);
  const { stdout: probeOut } = await runCommand(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_streams', '-show_format', inputPath],
    30_000
  );

  const meta = parseProbeMetadata(JSON.parse(probeOut));
  const ladder = selectDownwardLadder(meta.shortSide);
  console.log('   Metadata:', meta);
  console.log('   Selected ABR ladder:', ladder.map((r) => r.label));

  for (const rung of ladder) {
    await fs.mkdir(path.join(outputDir, rung.label), { recursive: true });
  }
  if (meta.hasAudio) {
    await fs.mkdir(path.join(outputDir, 'audio'), { recursive: true });
  }

  console.log('2. Running ffmpeg HLS transcode...');
  const ffmpegArgs = buildFfmpegArgs({
    inputPath,
    outputDir,
    ladder,
    hasAudio: meta.hasAudio,
    isPortrait: meta.isPortrait,
  });
  await runCommand('ffmpeg', ffmpegArgs);

  const masterContent = buildMasterPlaylist(
    ladder,
    meta.isPortrait,
    meta.hasAudio,
    meta.width,
    meta.height
  );
  const masterPath = path.join(outputDir, 'master.m3u8');
  await fs.writeFile(masterPath, masterContent, 'utf8');

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
  console.log(`3. Transcode completed in ${elapsedSec}s! Output written to: ${outputDir}`);
  console.log('\nGenerated master.m3u8:\n' + masterContent);
}

main().catch((err) => {
  console.error('FAIL:', err.message);
  process.exit(1);
});
