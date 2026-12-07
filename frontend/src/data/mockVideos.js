export const ABR_LADDER = ['144p', '240p', '360p', '480p', '720p', '1080p'];

export const QUALITY_BITRATES = {
  Auto: 'Adaptive',
  '1080p': '5.2 Mbps',
  '720p': '2.8 Mbps',
  '480p': '1.4 Mbps',
  '360p': '800 kbps',
  '240p': '450 kbps',
  '144p': '220 kbps',
};

export const PIPELINE_STAGES = [
  {
    id: 'ingestion',
    title: 'Chunked Ingestion',
    description:
      'Splitting the raw video file into resumable binary chunks for fault-tolerant multipart upload.',
    customNote: 'POST /uploads/chunks → Local Disk / S3 Staging',
    thirdPartyNote: 'Tus / Direct Presigned Multipart Upload',
  },
  {
    id: 'queuing',
    title: 'Job Queuing',
    description:
      'Returning 202 Accepted immediately and pushing video metadata to a background worker queue.',
    customNote: 'BullMQ / Redis Job Dispatch',
    thirdPartyNote: 'Managed Webhook & Queue Trigger',
  },
  {
    id: 'transcoding',
    title: 'Multi-Quality Transcoding (ABR Ladder)',
    description:
      'Splitting into GOP-aligned segments across 144p, 240p, 360p, 480p, 720p, and 1080p.',
    customNote: 'FFmpeg libx264 + AAC Parallel Workers',
    thirdPartyNote: 'Mux / AWS MediaConvert Cloud Farm',
  },
  {
    id: 'packaging',
    title: 'HLS Packaging',
    description:
      'Generating .ts media segments and a master.m3u8 manifest for seamless adaptive switching.',
    customNote: 'FFmpeg HLS Muxer + Master Playlist',
    thirdPartyNote: 'Automated Origin Packager + Manifest',
  },
  {
    id: 'ready',
    title: 'Ready for Adaptive Streaming',
    description:
      'Serving edge-cached segments over HTTP with zero-buffering bitrate adaptation.',
    customNote: 'Nginx / Object Storage CDN Edge',
    thirdPartyNote: 'Global Multi-CDN Edge Delivery',
  },
];

export const INITIAL_MOCK_VIDEOS = [
  {
    id: 'vid-01',
    title: 'Alpine Dawn: 4K Drone Cinematography & Color Grade',
    description:
      'Aerial timelapse capturing first light across jagged granite ridges. Encoded with keyframe-aligned 4-second HLS segments for instant bitrate switching.',
    duration: '04:18',
    durationSeconds: 258,
    thumbnail:
      'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=960&q=80',
    fallbackGradient: 'from-slate-800 via-sky-950 to-zinc-950',
    resolutions: ['144p', '240p', '360p', '480p', '720p', '1080p'],
    maxResolution: '1080p HLS',
    uploadedAt: '2 hours ago',
    views: '14.2K',
    codec: 'H.264 / AAC',
    fileSize: '412 MB',
  },
  {
    id: 'vid-02',
    title: 'Neon Rain — Tokyo Midnight Walk (60fps Test)',
    description:
      'High-motion wet asphalt reflections in Shinjuku. Ideal stress test for macroblocking resistance across 480p, 720p, and 1080p ABR rungs.',
    duration: '06:45',
    durationSeconds: 405,
    thumbnail:
      'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=960&q=80',
    fallbackGradient: 'from-rose-950 via-slate-900 to-zinc-950',
    resolutions: ['144p', '240p', '360p', '480p', '720p', '1080p'],
    maxResolution: '1080p HLS',
    uploadedAt: 'Yesterday',
    views: '31.8K',
    codec: 'H.264 / AAC',
    fileSize: '684 MB',
  },
  {
    id: 'vid-03',
    title: 'Inside the Distributed Transcoding Pipeline',
    description:
      'Engineering walkthrough covering chunked ingestion, 202 Accepted job queues, and parallel FFmpeg worker orchestration.',
    duration: '11:24',
    durationSeconds: 684,
    thumbnail:
      'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=960&q=80',
    fallbackGradient: 'from-cyan-950 via-zinc-900 to-neutral-950',
    resolutions: ['144p', '240p', '360p', '480p', '720p', '1080p'],
    maxResolution: '1080p HLS',
    uploadedAt: '3 days ago',
    views: '8.9K',
    codec: 'H.264 / AAC',
    fileSize: '890 MB',
  },
  {
    id: 'vid-04',
    title: 'Pacific Coast Swell — Slow-Motion Surf Session',
    description:
      '120fps ocean spray conformed to 24fps. Demonstrates smooth buffer lookahead and ABR bandwidth estimation on variable connections.',
    duration: '03:52',
    durationSeconds: 232,
    thumbnail:
      'https://images.unsplash.com/photo-1505118380757-91f5f5632de0?auto=format&fit=crop&w=960&q=80',
    fallbackGradient: 'from-teal-950 via-slate-900 to-zinc-950',
    resolutions: ['144p', '240p', '360p', '480p', '720p', '1080p'],
    maxResolution: '1080p HLS',
    uploadedAt: '5 days ago',
    views: '22.4K',
    codec: 'H.264 / AAC',
    fileSize: '348 MB',
  },
  {
    id: 'vid-05',
    title: 'Analog Modular Synth: Live Studio Session #09',
    description:
      'Warm tape saturation paired with crisp stereo AAC 192kbps audio tracks multiplexed into HLS transport stream segments.',
    duration: '08:10',
    durationSeconds: 490,
    thumbnail:
      'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=960&q=80',
    fallbackGradient: 'from-amber-950 via-stone-900 to-zinc-950',
    resolutions: ['144p', '240p', '360p', '480p', '720p', '1080p'],
    maxResolution: '1080p HLS',
    uploadedAt: '1 week ago',
    views: '19.1K',
    codec: 'H.264 / AAC',
    fileSize: '520 MB',
  },
  {
    id: 'vid-06',
    title: 'Orbital Telemetry: Low-Earth Orbit Horizon',
    description:
      'High-contrast starfield and atmospheric limb sequence showcasing clean dark-frame compression without banding artifacts.',
    duration: '05:06',
    durationSeconds: 306,
    thumbnail:
      'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=960&q=80',
    fallbackGradient: 'from-blue-950 via-slate-950 to-black',
    resolutions: ['144p', '240p', '360p', '480p', '720p', '1080p'],
    maxResolution: '1080p HLS',
    uploadedAt: '2 weeks ago',
    views: '46.7K',
    codec: 'H.264 / AAC',
    fileSize: '475 MB',
  },
];
