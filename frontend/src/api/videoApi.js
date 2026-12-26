import { API_BASE_URL } from '../config/constants';
import { parseJsonResponse } from './httpClient';

export async function fetchVideos({ page = 1, limit = 20, status, search, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status && status !== 'all') {
    params.set('status', status);
  }
  const trimmedSearch = typeof search === 'string' ? search.trim() : '';
  if (trimmedSearch) {
    params.set('search', trimmedSearch);
  }
  const res = await fetch(`${API_BASE_URL}/videos?${params.toString()}`, { signal });
  return parseJsonResponse(res);
}

export async function fetchVideoById(videoId, { signal } = {}) {
  const res = await fetch(
    `${API_BASE_URL}/videos/${encodeURIComponent(videoId)}`,
    { credentials: 'include', signal }
  );
  return parseJsonResponse(res);
}

export async function fetchBatchVideoStatuses(videoIds, { signal } = {}) {
  const res = await fetch(`${API_BASE_URL}/videos/status/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoIds }),
    signal,
  });
  return parseJsonResponse(res);
}

export async function requestBatchPresignedUploads(videos) {
  const res = await fetch(`${API_BASE_URL}/videos/presigned-urls/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videos }),
  });

  return parseJsonResponse(res);
}

export async function failVideoUpload(videoId, reason) {
  const res = await fetch(`${API_BASE_URL}/videos/${encodeURIComponent(videoId)}/fail`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });

  return parseJsonResponse(res);
}
