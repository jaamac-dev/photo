import type {
  AuthStatus,
  AdminSession,
  DashboardData,
  EventSummary,
  EventDetailData,
  PhotoItem,
  PersonItem,
  ShareLinkMeta,
  ShareLinkRow,
  SearchResults,
  PersonalGalleryData,
} from './types';

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

function authHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch('/api/auth/status');
  return parseJson<AuthStatus>(res);
}

export async function setupStudioAdmin(payload: {
  studioName: string;
  adminEmail: string;
  password: string;
}): Promise<AdminSession> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJson<AdminSession>(res);
}

export async function loginAdmin(password: string): Promise<AdminSession> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJson<AdminSession>(res);
}

export async function fetchDashboard(token: string): Promise<DashboardData> {
  const res = await fetch('/api/admin/dashboard', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<DashboardData>(res);
}

export async function createEvent(
  token: string,
  payload: {
    title: string;
    eventType: string;
    eventDate: string;
    location: string;
    description: string;
  },
): Promise<EventSummary> {
  const res = await fetch('/api/admin/events', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJson<EventSummary>(res);
}

export async function deleteEvent(token: string, eventId: string): Promise<void> {
  const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJson<{ deleted: boolean }>(res);
}

export async function fetchEventDetail(token: string, eventId: string): Promise<EventDetailData> {
  const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<EventDetailData>(res);
}

export function uploadEventPhotos(
  token: string,
  eventId: string,
  files: File[],
  onProgress?: (percent: number) => void,
): Promise<{ photos: PhotoItem[] }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('photos', file);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/admin/events/${encodeURIComponent(eventId)}/photos`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as { photos: PhotoItem[] });
        } else {
          reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error('Unexpected response from upload server.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading photos.'));
    xhr.send(formData);
  });
}

export async function deletePhoto(token: string, photoId: string): Promise<void> {
  const res = await fetch(`/api/admin/photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJson<{ deleted: boolean }>(res);
}

export async function createPerson(
  token: string,
  eventId: string,
  payload: { name: string; phone: string; email: string; notes: string; photoIds?: string[] },
): Promise<PersonItem> {
  const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/people`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJson<PersonItem>(res);
}

export async function deletePerson(token: string, personId: string): Promise<void> {
  const res = await fetch(`/api/admin/people/${encodeURIComponent(personId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJson<{ deleted: boolean }>(res);
}

export async function setPersonPhotos(
  token: string,
  personId: string,
  photoIds: string[],
): Promise<{ personId: string; assignedPhotoIds: string[] }> {
  const res = await fetch(`/api/admin/people/${encodeURIComponent(personId)}/photos`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({ photoIds }),
  });
  return parseJson<{ personId: string; assignedPhotoIds: string[] }>(res);
}

export async function bulkAssignPhotos(
  token: string,
  eventId: string,
  photoIds: string[],
  personIds: string[],
  mode: 'add' | 'remove' = 'add',
): Promise<void> {
  const res = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/assign`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ photoIds, personIds, mode }),
  });
  await parseJson<{ updated: boolean }>(res);
}

export async function fetchAllLinks(token: string, q = ''): Promise<ShareLinkRow[]> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  const res = await fetch(`/api/admin/links${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJson<{ links: ShareLinkRow[] }>(res);
  return data.links;
}

export async function regeneratePersonLink(token: string, personId: string): Promise<ShareLinkMeta> {
  const res = await fetch(`/api/admin/people/${encodeURIComponent(personId)}/link`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<ShareLinkMeta>(res);
}

export async function toggleShareLink(
  token: string,
  linkId: string,
  active: boolean,
): Promise<{ id: string; active: boolean }> {
  const res = await fetch(`/api/admin/links/${encodeURIComponent(linkId)}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ active }),
  });
  return parseJson<{ id: string; active: boolean }>(res);
}

export async function deleteShareLink(token: string, linkId: string): Promise<void> {
  const res = await fetch(`/api/admin/links/${encodeURIComponent(linkId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJson<{ deleted: boolean }>(res);
}

export async function searchStudio(token: string, q: string): Promise<SearchResults> {
  const res = await fetch(`/api/admin/search?q=${encodeURIComponent(q)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<SearchResults>(res);
}

export async function seedSampleEvent(token: string): Promise<{ eventId: string }> {
  const res = await fetch('/api/admin/seed-sample', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<{ eventId: string }>(res);
}

export async function fetchPersonalGallery(shareToken: string): Promise<PersonalGalleryData> {
  const res = await fetch(`/api/share/${encodeURIComponent(shareToken)}`);
  return parseJson<PersonalGalleryData>(res);
}

export function buildPersonalShareUrl(shareToken: string): string {
  return `${window.location.origin}/s/${encodeURIComponent(shareToken)}`;
}

export function buildWhatsAppUrl(params: {
  personName: string;
  eventTitle: string;
  shareUrl: string;
  phone?: string;
}): string {
  const cleanPhone = (params.phone || '').replace(/[^\d]/g, '');
  const message = `Hello ${params.personName}, your personal photo gallery from ${params.eventTitle} is ready to view and download:\n${params.shareUrl}`;
  const base = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateShort(iso: string): string {
  if (!iso) return '';
  const parsed = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
