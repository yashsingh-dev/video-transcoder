import { API_BASE_URL } from '../config/constants';

async function parseJsonResponse(res) {
  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message = data?.message || `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return data?.payload;
}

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

export function uploadFileToS3({
  uploadUrl,
  file,
  requiredHeaders,
  onProgress,
  signal,
}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);

    Object.entries(requiredHeaders || {}).forEach(([header, value]) => {
      xhr.setRequestHeader(header, value);
    });

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress({
          loaded: event.loaded,
          total: event.total,
          percent,
        });
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ status: xhr.status, etag: xhr.getResponseHeader('ETag') });
      } else {
        reject(
          new Error(
            `Direct S3 upload rejected (HTTP ${xhr.status}). Check file integrity or CORS settings.`
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading to S3. Please check your connection and S3 CORS configuration.'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Upload was cancelled.'));
    };

    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }

    xhr.send(file);
  });
}

export async function failVideoUpload(videoId, reason) {
  const res = await fetch(`${API_BASE_URL}/videos/${encodeURIComponent(videoId)}/fail`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });

  return parseJsonResponse(res);
}
