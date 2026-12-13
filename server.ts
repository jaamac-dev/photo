import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { ZipArchive, type ArchiverError } from 'archiver';
import {
  db,
  UPLOADS_DIR,
  getStudioSettings,
  queryAll,
  type EventRow,
  type PhotoRow,
  type PersonRow,
  type ShareLinkRow,
} from './server/db.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const MEDIA_EXPIRY_MS = 2 * 60 * 60 * 1000; // 2 hours
const SESSION_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

const ALLOWED_MIME_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
};

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]{4,128}$/;

function isValidId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_RE.test(value);
}

function sanitizeDownloadName(name: string, fallback = 'photo.jpg'): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^_+/, '');
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function verifyEnvPasscode(candidate: string, expected: string): boolean {
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

interface SessionPayload {
  role: 'admin';
  studioName: string;
  adminEmail: string;
  exp: number;
}

function createSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_EXPIRY_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (parsed.role !== 'admin' || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function signMediaUrl(photoId: string, download = false): string {
  const exp = Date.now() + MEDIA_EXPIRY_MS;
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`photo:${photoId}:${exp}`)
    .digest('base64url');
  return `/api/media/photo/${encodeURIComponent(photoId)}?exp=${exp}&sig=${sig}${download ? '&download=1' : ''}`;
}

function verifyMediaSignature(photoId: string, expStr: string, sig: string): boolean {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`photo:${photoId}:${exp}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
}

function resolveSafeUploadPath(eventId: string, filename: string): string | null {
  if (!isValidId(eventId) || !SAFE_FILENAME_RE.test(filename)) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, eventId, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function resolveSafeEventDir(eventId: string): string | null {
  if (!isValidId(eventId)) return null;
  const resolved = path.resolve(UPLOADS_DIR, eventId);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

interface AuthedRequest extends Request {
  adminSession?: SessionPayload;
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return;
  }
  req.adminSession = payload;
  next();
}

const uploadStorage = multer.diskStorage({
  destination(req, _file, cb) {
    const eventId = req.params.eventId;
    if (!isValidId(eventId)) {
      cb(new Error('Invalid event ID.'), '');
      return;
    }
    const eventExists = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
    if (!eventExists) {
      cb(new Error('Event not found.'), '');
      return;
    }
    const eventDir = resolveSafeEventDir(eventId);
    if (!eventDir) {
      cb(new Error('Invalid upload path.'), '');
      return;
    }
    fs.mkdirSync(eventDir, { recursive: true });
    cb(null, eventDir);
  },
  filename(_req, file, cb) {
    const ext = ALLOWED_MIME_MAP[file.mimetype.toLowerCase()];
    if (!ext) {
      cb(new Error('Unsupported image format.'), '');
      return;
    }
    const uniqueName = `${Date.now()}_${crypto.randomBytes(12).toString('hex')}${ext}`;
    cb(null, uniqueName);
  },
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB per photo
    files: 50,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_MAP[file.mimetype.toLowerCase()]) {
      cb(new Error('Only JPG, PNG, WebP, and AVIF images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// --- Auth Routes ---

app.get('/api/auth/status', (_req, res) => {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
  const settings = getStudioSettings();
  const hasSavedHash = Boolean(settings?.password_hash);
  res.json({
    configured: Boolean(envPasscode) || hasSavedHash,
    envPasscodeActive: Boolean(envPasscode),
    studioName: settings?.studio_name || 'PHOTO LINK Studio',
  });
});

app.post('/api/auth/setup', (req, res) => {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
  if (envPasscode) {
    res.status(409).json({ error: 'Admin passcode is managed by environment configuration.' });
    return;
  }
  const existing = getStudioSettings();
  if (existing && existing.password_hash) {
    res.status(409).json({ error: 'Studio admin account is already configured.' });
    return;
  }

  const { studioName, adminEmail, password } = req.body ?? {};
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }
  const cleanStudio =
    typeof studioName === 'string' && studioName.trim().length > 0
      ? studioName.trim().slice(0, 80)
      : 'PHOTO LINK Studio';
  const cleanEmail =
    typeof adminEmail === 'string' ? adminEmail.trim().slice(0, 120) : '';

  const passwordHash = hashPassword(password);
  const now = new Date().toISOString();

  if (existing) {
    db.prepare(
      'UPDATE studio_settings SET studio_name = ?, admin_email = ?, password_hash = ? WHERE id = 1',
    ).run(cleanStudio, cleanEmail, passwordHash);
  } else {
    db.prepare(
      'INSERT INTO studio_settings (id, studio_name, admin_email, password_hash, created_at) VALUES (1, ?, ?, ?, ?)',
    ).run(cleanStudio, cleanEmail, passwordHash, now);
  }

  const token = createSessionToken({
    role: 'admin',
    studioName: cleanStudio,
    adminEmail: cleanEmail,
  });

  res.status(201).json({
    token,
    studioName: cleanStudio,
    adminEmail: cleanEmail,
  });
});

app.post('/api/auth/login', (req, res) => {
  const { password } = req.body ?? {};
  if (typeof password !== 'string' || password.length === 0) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
  const settings = getStudioSettings();
  const studioName = settings?.studio_name || 'PHOTO LINK Studio';
  const adminEmail = settings?.admin_email || '';

  if (envPasscode) {
    if (!verifyEnvPasscode(password, envPasscode)) {
      res.status(401).json({ error: 'Incorrect studio passcode.' });
      return;
    }
  } else if (settings && settings.password_hash) {
    if (!verifyPasswordHash(password, settings.password_hash)) {
      res.status(401).json({ error: 'Incorrect studio password.' });
      return;
    }
  } else {
    res.status(400).json({ error: 'Studio setup has not been completed yet.' });
    return;
  }

  const token = createSessionToken({
    role: 'admin',
    studioName,
    adminEmail,
  });

  res.json({
    token,
    studioName,
    adminEmail,
  });
});

app.get('/api/auth/me', requireAdmin, (req: AuthedRequest, res) => {
  res.json({
    authenticated: true,
    studioName: req.adminSession?.studioName || 'PHOTO LINK Studio',
    adminEmail: req.adminSession?.adminEmail || '',
  });
});

// --- Admin Dashboard & Events Routes ---

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  const totalEvents = (db.prepare('SELECT COUNT(*) AS count FROM events').get() as { count: number }).count;
  const totalPhotos = (db.prepare('SELECT COUNT(*) AS count FROM photos').get() as { count: number }).count;
  const totalPeople = (db.prepare('SELECT COUNT(*) AS count FROM people').get() as { count: number }).count;
  const totalLinks = (db.prepare('SELECT COUNT(*) AS count FROM share_links').get() as { count: number }).count;
  const activeLinks = (
    db.prepare('SELECT COUNT(*) AS count FROM share_links WHERE active = 1').get() as { count: number }
  ).count;
  const totalDownloads = (
    db.prepare('SELECT COALESCE(SUM(downloads_count), 0) AS total FROM share_links').get() as { total: number }
  ).total;

  const recentUploadsRaw = queryAll<PhotoRow & { event_title: string; assigned_count: number }>(
    `SELECT p.*, e.title AS event_title,
      (SELECT COUNT(*) FROM photo_assignments pa WHERE pa.photo_id = p.id) AS assigned_count
     FROM photos p
     JOIN events e ON e.id = p.event_id
     ORDER BY p.created_at DESC
     LIMIT 12`,
  );

  const recentUploads = recentUploadsRaw.map((p) => ({
    id: p.id,
    eventId: p.event_id,
    eventTitle: p.event_title,
    originalName: p.original_name,
    sizeBytes: p.size_bytes,
    createdAt: p.created_at,
    assignedCount: p.assigned_count,
    url: signMediaUrl(p.id),
  }));

  const eventsRaw = queryAll<
    EventRow & {
      photo_count: number;
      people_count: number;
      active_link_count: number;
      cover_photo_id: string | null;
    }
  >(
    `SELECT e.*,
      (SELECT COUNT(*) FROM photos p WHERE p.event_id = e.id) AS photo_count,
      (SELECT COUNT(*) FROM people pe WHERE pe.event_id = e.id) AS people_count,
      (SELECT COUNT(*) FROM share_links sl WHERE sl.event_id = e.id AND sl.active = 1) AS active_link_count,
      (SELECT p.id FROM photos p WHERE p.event_id = e.id ORDER BY p.created_at ASC LIMIT 1) AS cover_photo_id
     FROM events e
     ORDER BY e.event_date DESC, e.created_at DESC`,
  );

  const events = eventsRaw.map((e) => ({
    id: e.id,
    title: e.title,
    eventType: e.event_type,
    eventDate: e.event_date,
    location: e.location,
    description: e.description,
    createdAt: e.created_at,
    photoCount: e.photo_count,
    peopleCount: e.people_count,
    activeLinkCount: e.active_link_count,
    coverUrl: e.cover_photo_id ? signMediaUrl(e.cover_photo_id) : null,
  }));

  res.json({
    stats: {
      totalEvents,
      totalPhotos,
      totalPeople,
      totalLinks,
      activeLinks,
      totalDownloads,
    },
    recentUploads,
    events,
  });
});

app.post('/api/admin/events', requireAdmin, (req, res) => {
  const { title, eventType, eventDate, location, description } = req.body ?? {};
  if (typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 120) {
    res.status(400).json({ error: 'Event title must be between 2 and 120 characters.' });
    return;
  }

  const id = `evt_${crypto.randomBytes(8).toString('hex')}`;
  const cleanType =
    typeof eventType === 'string' && eventType.trim() ? eventType.trim().slice(0, 40) : 'Wedding';
  const cleanDate =
    typeof eventDate === 'string' && eventDate.trim()
      ? eventDate.trim().slice(0, 20)
      : new Date().toISOString().slice(0, 10);
  const cleanLocation = typeof location === 'string' ? location.trim().slice(0, 120) : '';
  const cleanDesc = typeof description === 'string' ? description.trim().slice(0, 500) : '';
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO events (id, title, event_type, event_date, location, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, title.trim(), cleanType, cleanDate, cleanLocation, cleanDesc, now);

  res.status(201).json({
    id,
    title: title.trim(),
    eventType: cleanType,
    eventDate: cleanDate,
    location: cleanLocation,
    description: cleanDesc,
    createdAt: now,
    photoCount: 0,
    peopleCount: 0,
    activeLinkCount: 0,
    coverUrl: null,
  });
});

app.get('/api/admin/events/:eventId', requireAdmin, (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) {
    res.status(400).json({ error: 'Invalid event ID.' });
    return;
  }

  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as EventRow | undefined;
  if (!event) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }

  const photosRaw = queryAll<PhotoRow>(
    'SELECT * FROM photos WHERE event_id = ? ORDER BY created_at DESC',
    eventId,
  );

  const assignmentsRaw = queryAll<{ photo_id: string; person_id: string }>(
    `SELECT pa.photo_id, pa.person_id
     FROM photo_assignments pa
     JOIN photos p ON p.id = pa.photo_id
     WHERE p.event_id = ?`,
    eventId,
  );

  const peopleByPhoto = new Map<string, string[]>();
  const photosByPerson = new Map<string, string[]>();
  for (const row of assignmentsRaw) {
    const pList = peopleByPhoto.get(row.photo_id) || [];
    pList.push(row.person_id);
    peopleByPhoto.set(row.photo_id, pList);

    const phList = photosByPerson.get(row.person_id) || [];
    phList.push(row.photo_id);
    photosByPerson.set(row.person_id, phList);
  }

  const peopleRaw = queryAll<PersonRow>(
    'SELECT * FROM people WHERE event_id = ? ORDER BY created_at DESC',
    eventId,
  );

  const linksRaw = queryAll<ShareLinkRow>(
    'SELECT * FROM share_links WHERE event_id = ? ORDER BY created_at DESC',
    eventId,
  );

  const latestLinkByPerson = new Map<string, ShareLinkRow>();
  for (const link of linksRaw) {
    if (!latestLinkByPerson.has(link.person_id)) {
      latestLinkByPerson.set(link.person_id, link);
    }
  }

  res.json({
    event: {
      id: event.id,
      title: event.title,
      eventType: event.event_type,
      eventDate: event.event_date,
      location: event.location,
      description: event.description,
      createdAt: event.created_at,
    },
    photos: photosRaw.map((p) => ({
      id: p.id,
      eventId: p.event_id,
      originalName: p.original_name,
      mimeType: p.mime_type,
      sizeBytes: p.size_bytes,
      createdAt: p.created_at,
      assignedPersonIds: peopleByPhoto.get(p.id) || [],
      url: signMediaUrl(p.id),
      downloadUrl: signMediaUrl(p.id, true),
    })),
    people: peopleRaw.map((person) => {
      const link = latestLinkByPerson.get(person.id);
      return {
        id: person.id,
        eventId: person.event_id,
        name: person.name,
        phone: person.phone,
        email: person.email,
        notes: person.notes,
        createdAt: person.created_at,
        assignedPhotoIds: photosByPerson.get(person.id) || [],
        shareLink: link
          ? {
              id: link.id,
              token: link.token,
              active: link.active === 1,
              viewsCount: link.views_count,
              downloadsCount: link.downloads_count,
              createdAt: link.created_at,
              revokedAt: link.revoked_at,
            }
          : null,
      };
    }),
  });
});

app.patch('/api/admin/events/:eventId', requireAdmin, (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) {
    res.status(400).json({ error: 'Invalid event ID.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as EventRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }

  const { title, eventType, eventDate, location, description } = req.body ?? {};
  const nextTitle =
    typeof title === 'string' && title.trim().length >= 2
      ? title.trim().slice(0, 120)
      : existing.title;
  const nextType =
    typeof eventType === 'string' && eventType.trim()
      ? eventType.trim().slice(0, 40)
      : existing.event_type;
  const nextDate =
    typeof eventDate === 'string' && eventDate.trim()
      ? eventDate.trim().slice(0, 20)
      : existing.event_date;
  const nextLocation =
    typeof location === 'string' ? location.trim().slice(0, 120) : existing.location;
  const nextDesc =
    typeof description === 'string' ? description.trim().slice(0, 500) : existing.description;

  db.prepare(
    'UPDATE events SET title = ?, event_type = ?, event_date = ?, location = ?, description = ? WHERE id = ?',
  ).run(nextTitle, nextType, nextDate, nextLocation, nextDesc, eventId);

  res.json({
    id: eventId,
    title: nextTitle,
    eventType: nextType,
    eventDate: nextDate,
    location: nextLocation,
    description: nextDesc,
    createdAt: existing.created_at,
  });
});

app.delete('/api/admin/events/:eventId', requireAdmin, (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) {
    res.status(400).json({ error: 'Invalid event ID.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
  if (!existing) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }

  db.prepare('DELETE FROM events WHERE id = ?').run(eventId);
  const eventDir = resolveSafeEventDir(eventId);
  if (eventDir && fs.existsSync(eventDir)) {
    fs.rmSync(eventDir, { recursive: true, force: true });
  }

  res.json({ deleted: true });
});

// --- Multi-Photo Upload & Photo Deletion ---

app.post('/api/admin/events/:eventId/photos', requireAdmin, (req, res) => {
  uploadMiddleware.array('photos', 50)(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message || 'Photo upload failed.' });
      return;
    }

    const { eventId } = req.params;
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Please select at least one photo to upload.' });
      return;
    }

    const insertPhoto = db.prepare(
      `INSERT INTO photos (id, event_id, filename, original_name, mime_type, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );

    const now = new Date().toISOString();
    const created: Array<{
      id: string;
      eventId: string;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      createdAt: string;
      assignedPersonIds: string[];
      url: string;
      downloadUrl: string;
    }> = [];

    for (const file of files) {
      const id = `pho_${crypto.randomBytes(8).toString('hex')}`;
      const originalName = sanitizeDownloadName(file.originalname, 'event-photo.jpg');
      insertPhoto.run(id, eventId, file.filename, originalName, file.mimetype, file.size, now);
      created.push({
        id,
        eventId,
        originalName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        createdAt: now,
        assignedPersonIds: [],
        url: signMediaUrl(id),
        downloadUrl: signMediaUrl(id, true),
      });
    }

    res.status(201).json({ photos: created });
  });
});

app.delete('/api/admin/photos/:photoId', requireAdmin, (req, res) => {
  const { photoId } = req.params;
  if (!isValidId(photoId)) {
    res.status(400).json({ error: 'Invalid photo ID.' });
    return;
  }

  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(photoId) as PhotoRow | undefined;
  if (!photo) {
    res.status(404).json({ error: 'Photo not found.' });
    return;
  }

  db.prepare('DELETE FROM photos WHERE id = ?').run(photoId);
  const filePath = resolveSafeUploadPath(photo.event_id, photo.filename);
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  res.json({ deleted: true });
});

// --- People & Photo Assignment Routes ---

app.post('/api/admin/events/:eventId/people', requireAdmin, (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) {
    res.status(400).json({ error: 'Invalid event ID.' });
    return;
  }
  const event = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
  if (!event) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }

  const { name, phone, email, notes, photoIds } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 100) {
    res.status(400).json({ error: 'Person name is required (max 100 characters).' });
    return;
  }

  const personId = `per_${crypto.randomBytes(8).toString('hex')}`;
  const cleanPhone = typeof phone === 'string' ? phone.trim().slice(0, 40) : '';
  const cleanEmail = typeof email === 'string' ? email.trim().slice(0, 120) : '';
  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 300) : '';
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO people (id, event_id, name, phone, email, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(personId, eventId, name.trim(), cleanPhone, cleanEmail, cleanNotes, now);

  const assignedIds: string[] = [];
  if (Array.isArray(photoIds)) {
    const checkPhoto = db.prepare('SELECT id FROM photos WHERE id = ? AND event_id = ?');
    const insertAssign = db.prepare(
      'INSERT OR IGNORE INTO photo_assignments (photo_id, person_id, assigned_at) VALUES (?, ?, ?)',
    );
    for (const pid of photoIds) {
      if (isValidId(pid) && checkPhoto.get(pid, eventId)) {
        insertAssign.run(pid, personId, now);
        assignedIds.push(pid);
      }
    }
  }

  // Automatically create an active unique personal share link
  const linkId = `lnk_${crypto.randomBytes(8).toString('hex')}`;
  const token = crypto.randomBytes(16).toString('base64url');
  db.prepare(
    `INSERT INTO share_links (id, person_id, event_id, token, active, views_count, downloads_count, created_at)
     VALUES (?, ?, ?, ?, 1, 0, 0, ?)`,
  ).run(linkId, personId, eventId, token, now);

  res.status(201).json({
    id: personId,
    eventId,
    name: name.trim(),
    phone: cleanPhone,
    email: cleanEmail,
    notes: cleanNotes,
    createdAt: now,
    assignedPhotoIds: assignedIds,
    shareLink: {
      id: linkId,
      token,
      active: true,
      viewsCount: 0,
      downloadsCount: 0,
      createdAt: now,
      revokedAt: null,
    },
  });
});

app.patch('/api/admin/people/:personId', requireAdmin, (req, res) => {
  const { personId } = req.params;
  if (!isValidId(personId)) {
    res.status(400).json({ error: 'Invalid person ID.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM people WHERE id = ?').get(personId) as PersonRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Person not found.' });
    return;
  }

  const { name, phone, email, notes } = req.body ?? {};
  const nextName =
    typeof name === 'string' && name.trim().length > 0 ? name.trim().slice(0, 100) : existing.name;
  const nextPhone = typeof phone === 'string' ? phone.trim().slice(0, 40) : existing.phone;
  const nextEmail = typeof email === 'string' ? email.trim().slice(0, 120) : existing.email;
  const nextNotes = typeof notes === 'string' ? notes.trim().slice(0, 300) : existing.notes;

  db.prepare('UPDATE people SET name = ?, phone = ?, email = ?, notes = ? WHERE id = ?').run(
    nextName,
    nextPhone,
    nextEmail,
    nextNotes,
    personId,
  );

  res.json({
    id: personId,
    eventId: existing.event_id,
    name: nextName,
    phone: nextPhone,
    email: nextEmail,
    notes: nextNotes,
    createdAt: existing.created_at,
  });
});

app.delete('/api/admin/people/:personId', requireAdmin, (req, res) => {
  const { personId } = req.params;
  if (!isValidId(personId)) {
    res.status(400).json({ error: 'Invalid person ID.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM people WHERE id = ?').get(personId);
  if (!existing) {
    res.status(404).json({ error: 'Person not found.' });
    return;
  }
  db.prepare('DELETE FROM people WHERE id = ?').run(personId);
  res.json({ deleted: true });
});

app.put('/api/admin/people/:personId/photos', requireAdmin, (req, res) => {
  const { personId } = req.params;
  if (!isValidId(personId)) {
    res.status(400).json({ error: 'Invalid person ID.' });
    return;
  }

  const person = db.prepare('SELECT * FROM people WHERE id = ?').get(personId) as PersonRow | undefined;
  if (!person) {
    res.status(404).json({ error: 'Person not found.' });
    return;
  }

  const { photoIds } = req.body ?? {};
  if (!Array.isArray(photoIds)) {
    res.status(400).json({ error: 'photoIds array is required.' });
    return;
  }

  const checkPhoto = db.prepare('SELECT id FROM photos WHERE id = ? AND event_id = ?');
  const validPhotoIds: string[] = [];
  for (const pid of photoIds) {
    if (isValidId(pid) && checkPhoto.get(pid, person.event_id)) {
      validPhotoIds.push(pid);
    }
  }

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM photo_assignments WHERE person_id = ?').run(personId);
    const insertAssign = db.prepare(
      'INSERT OR IGNORE INTO photo_assignments (photo_id, person_id, assigned_at) VALUES (?, ?, ?)',
    );
    for (const pid of validPhotoIds) {
      insertAssign.run(pid, personId, now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ personId, assignedPhotoIds: validPhotoIds });
});

app.post('/api/admin/events/:eventId/assign', requireAdmin, (req, res) => {
  const { eventId } = req.params;
  if (!isValidId(eventId)) {
    res.status(400).json({ error: 'Invalid event ID.' });
    return;
  }

  const { photoIds, personIds, mode } = req.body ?? {};
  if (!Array.isArray(photoIds) || !Array.isArray(personIds)) {
    res.status(400).json({ error: 'photoIds and personIds arrays are required.' });
    return;
  }

  const checkPhoto = db.prepare('SELECT id FROM photos WHERE id = ? AND event_id = ?');
  const checkPerson = db.prepare('SELECT id FROM people WHERE id = ? AND event_id = ?');

  const validPhotos = photoIds.filter((id) => isValidId(id) && Boolean(checkPhoto.get(id, eventId)));
  const validPeople = personIds.filter((id) => isValidId(id) && Boolean(checkPerson.get(id, eventId)));

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    if (mode === 'remove') {
      const del = db.prepare('DELETE FROM photo_assignments WHERE photo_id = ? AND person_id = ?');
      for (const pid of validPhotos) {
        for (const perId of validPeople) {
          del.run(pid, perId);
        }
      }
    } else {
      const ins = db.prepare(
        'INSERT OR IGNORE INTO photo_assignments (photo_id, person_id, assigned_at) VALUES (?, ?, ?)',
      );
      for (const pid of validPhotos) {
        for (const perId of validPeople) {
          ins.run(pid, perId, now);
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ updated: true, photoCount: validPhotos.length, peopleCount: validPeople.length });
});

// --- Share Links Management & Search ---

app.get('/api/admin/links', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const rows = queryAll<
    ShareLinkRow & {
      person_name: string;
      person_phone: string;
      person_email: string;
      event_title: string;
      event_date: string;
      event_type: string;
      photo_count: number;
    }
  >(
    `SELECT sl.*, pe.name AS person_name, pe.phone AS person_phone, pe.email AS person_email,
            e.title AS event_title, e.event_date AS event_date, e.event_type AS event_type,
            (SELECT COUNT(*) FROM photo_assignments pa WHERE pa.person_id = pe.id) AS photo_count
     FROM share_links sl
     JOIN people pe ON pe.id = sl.person_id
     JOIN events e ON e.id = sl.event_id
     ORDER BY sl.created_at DESC`,
  );

  const filtered = q
    ? rows.filter(
        (r) =>
          r.person_name.toLowerCase().includes(q) ||
          r.event_title.toLowerCase().includes(q) ||
          r.person_phone.toLowerCase().includes(q) ||
          r.token.toLowerCase().includes(q),
      )
    : rows;

  res.json({
    links: filtered.map((r) => ({
      id: r.id,
      personId: r.person_id,
      eventId: r.event_id,
      personName: r.person_name,
      personPhone: r.person_phone,
      personEmail: r.person_email,
      eventTitle: r.event_title,
      eventDate: r.event_date,
      eventType: r.event_type,
      photoCount: r.photo_count,
      token: r.token,
      active: r.active === 1,
      viewsCount: r.views_count,
      downloadsCount: r.downloads_count,
      createdAt: r.created_at,
      revokedAt: r.revoked_at,
    })),
  });
});

app.post('/api/admin/people/:personId/link', requireAdmin, (req, res) => {
  const { personId } = req.params;
  if (!isValidId(personId)) {
    res.status(400).json({ error: 'Invalid person ID.' });
    return;
  }

  const person = db.prepare('SELECT * FROM people WHERE id = ?').get(personId) as PersonRow | undefined;
  if (!person) {
    res.status(404).json({ error: 'Person not found.' });
    return;
  }

  const now = new Date().toISOString();
  // Disable any previous link for this person before issuing a fresh one
  db.prepare('UPDATE share_links SET active = 0, revoked_at = ? WHERE person_id = ? AND active = 1').run(
    now,
    personId,
  );

  const id = `lnk_${crypto.randomBytes(8).toString('hex')}`;
  const token = crypto.randomBytes(16).toString('base64url');
  db.prepare(
    `INSERT INTO share_links (id, person_id, event_id, token, active, views_count, downloads_count, created_at)
     VALUES (?, ?, ?, ?, 1, 0, 0, ?)`,
  ).run(id, personId, person.event_id, token, now);

  res.status(201).json({
    id,
    personId,
    eventId: person.event_id,
    token,
    active: true,
    viewsCount: 0,
    downloadsCount: 0,
    createdAt: now,
    revokedAt: null,
  });
});

app.patch('/api/admin/links/:linkId', requireAdmin, (req, res) => {
  const { linkId } = req.params;
  if (!isValidId(linkId)) {
    res.status(400).json({ error: 'Invalid link ID.' });
    return;
  }

  const link = db.prepare('SELECT * FROM share_links WHERE id = ?').get(linkId) as ShareLinkRow | undefined;
  if (!link) {
    res.status(404).json({ error: 'Share link not found.' });
    return;
  }

  const { active } = req.body ?? {};
  if (typeof active !== 'boolean') {
    res.status(400).json({ error: 'Boolean active state is required.' });
    return;
  }

  const revokedAt = active ? null : new Date().toISOString();
  db.prepare('UPDATE share_links SET active = ?, revoked_at = ? WHERE id = ?').run(
    active ? 1 : 0,
    revokedAt,
    linkId,
  );

  res.json({ id: linkId, active, revokedAt });
});

app.delete('/api/admin/links/:linkId', requireAdmin, (req, res) => {
  const { linkId } = req.params;
  if (!isValidId(linkId)) {
    res.status(400).json({ error: 'Invalid link ID.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM share_links WHERE id = ?').get(linkId);
  if (!existing) {
    res.status(404).json({ error: 'Share link not found.' });
    return;
  }
  db.prepare('DELETE FROM share_links WHERE id = ?').run(linkId);
  res.json({ deleted: true });
});

app.get('/api/admin/search', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  if (!q) {
    res.json({ people: [], photos: [], events: [] });
    return;
  }

  const peopleRaw = queryAll<
    PersonRow & { event_title: string; photo_count: number; active_token: string | null }
  >(
    `SELECT pe.*, e.title AS event_title,
      (SELECT COUNT(*) FROM photo_assignments pa WHERE pa.person_id = pe.id) AS photo_count,
      (SELECT sl.token FROM share_links sl WHERE sl.person_id = pe.id AND sl.active = 1 ORDER BY sl.created_at DESC LIMIT 1) AS active_token
     FROM people pe
     JOIN events e ON e.id = pe.event_id
     WHERE LOWER(pe.name) LIKE ? OR LOWER(pe.phone) LIKE ? OR LOWER(pe.email) LIKE ?
     LIMIT 20`,
    `%${q}%`,
    `%${q}%`,
    `%${q}%`,
  );

  const photosRaw = queryAll<PhotoRow & { event_title: string }>(
    `SELECT p.*, e.title AS event_title
     FROM photos p
     JOIN events e ON e.id = p.event_id
     WHERE LOWER(p.original_name) LIKE ? OR LOWER(e.title) LIKE ?
     LIMIT 24`,
    `%${q}%`,
    `%${q}%`,
  );

  const eventsRaw = queryAll<EventRow>(
    `SELECT * FROM events
     WHERE LOWER(title) LIKE ? OR LOWER(location) LIKE ? OR LOWER(event_type) LIKE ?
     LIMIT 12`,
    `%${q}%`,
    `%${q}%`,
    `%${q}%`,
  );

  res.json({
    people: peopleRaw.map((p) => ({
      id: p.id,
      eventId: p.event_id,
      eventTitle: p.event_title,
      name: p.name,
      phone: p.phone,
      email: p.email,
      photoCount: p.photo_count,
      activeToken: p.active_token,
    })),
    photos: photosRaw.map((ph) => ({
      id: ph.id,
      eventId: ph.event_id,
      eventTitle: ph.event_title,
      originalName: ph.original_name,
      sizeBytes: ph.size_bytes,
      url: signMediaUrl(ph.id),
    })),
    events: eventsRaw.map((e) => ({
      id: e.id,
      title: e.title,
      eventType: e.event_type,
      eventDate: e.event_date,
      location: e.location,
    })),
  });
});

// --- Optional Sample Event Seeder (User-triggered only) ---

app.post('/api/admin/seed-sample', requireAdmin, (_req, res) => {
  const existingEvents = (db.prepare('SELECT COUNT(*) AS count FROM events').get() as { count: number }).count;
  if (existingEvents > 0) {
    res.status(409).json({ error: 'Sample gallery is only available when your studio has no events yet.' });
    return;
  }

  const assets = [
    { src: 'hero_wedding_bw_1797153487602.jpg', title: 'Cloister_Walk_01.jpg' },
    { src: 'gallery_gala_portrait_1797153486793.jpg', title: 'Evening_Toast_02.jpg' },
    { src: 'gallery_graduation_moment_1797153488306.jpg', title: 'Courtyard_Honors_03.jpg' },
    { src: 'gallery_reception_dance_1797153487946.jpg', title: 'First_Dance_04.jpg' },
  ];

  const sourceDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
  const eventId = `evt_${crypto.randomBytes(8).toString('hex')}`;
  const eventDir = resolveSafeEventDir(eventId);
  if (!eventDir) {
    res.status(500).json({ error: 'Failed to prepare event directory.' });
    return;
  }
  fs.mkdirSync(eventDir, { recursive: true });

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO events (id, title, event_type, event_date, location, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    eventId,
    'Sterling & Mercer Celebration',
    'Wedding',
    now.slice(0, 10),
    'St. Jude Cloister, Edinburgh',
    'Black-and-white documentary wedding coverage and evening reception portraits.',
    now,
  );

  const insertedPhotoIds: string[] = [];
  for (const item of assets) {
    const srcPath = path.join(sourceDir, item.src);
    if (!fs.existsSync(srcPath)) continue;
    const filename = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}.jpg`;
    const destPath = resolveSafeUploadPath(eventId, filename);
    if (!destPath) continue;
    fs.copyFileSync(srcPath, destPath);
    const stat = fs.statSync(destPath);
    const photoId = `pho_${crypto.randomBytes(8).toString('hex')}`;
    db.prepare(
      `INSERT INTO photos (id, event_id, filename, original_name, mime_type, size_bytes, created_at)
       VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?)`,
    ).run(photoId, eventId, filename, item.title, stat.size, now);
    insertedPhotoIds.push(photoId);
  }

  const guests = [
    { name: 'Clara & Thomas Sterling', phone: '+44 7700 900123', email: 'clara@example.com', indices: [0, 1, 3] },
    { name: 'Elena Vance', phone: '+44 7700 900456', email: 'elena@example.com', indices: [1, 2] },
  ];

  for (const g of guests) {
    const personId = `per_${crypto.randomBytes(8).toString('hex')}`;
    db.prepare(
      `INSERT INTO people (id, event_id, name, phone, email, notes, created_at)
       VALUES (?, ?, ?, ?, ?, '', ?)`,
    ).run(personId, eventId, g.name, g.phone, g.email, now);

    for (const idx of g.indices) {
      const pid = insertedPhotoIds[idx];
      if (pid) {
        db.prepare(
          'INSERT OR IGNORE INTO photo_assignments (photo_id, person_id, assigned_at) VALUES (?, ?, ?)',
        ).run(pid, personId, now);
      }
    }

    const linkId = `lnk_${crypto.randomBytes(8).toString('hex')}`;
    const token = crypto.randomBytes(16).toString('base64url');
    db.prepare(
      `INSERT INTO share_links (id, person_id, event_id, token, active, views_count, downloads_count, created_at)
       VALUES (?, ?, ?, ?, 1, 0, 0, ?)`,
    ).run(linkId, personId, eventId, token, now);
  }

  res.status(201).json({ eventId });
});

// --- Media Serving (Signed Admin URL & Scoped Personal Share Link) ---

app.get('/api/media/photo/:photoId', (req, res) => {
  const { photoId } = req.params;
  const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

  if (!isValidId(photoId) || !verifyMediaSignature(photoId, exp, sig)) {
    res.status(403).json({ error: 'Invalid or expired media link.' });
    return;
  }

  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(photoId) as PhotoRow | undefined;
  if (!photo) {
    res.status(404).json({ error: 'Photo not found.' });
    return;
  }

  const filePath = resolveSafeUploadPath(photo.event_id, photo.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Image file not found on disk.' });
    return;
  }

  res.setHeader('Content-Type', photo.mime_type);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  if (req.query.download === '1') {
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadName(photo.original_name)}"`,
    );
  }
  res.sendFile(filePath);
});

// --- Public Personal Gallery Routes (No Login Required) ---

app.get('/api/share/:token', (req, res) => {
  const { token } = req.params;
  if (!isValidId(token)) {
    res.status(404).json({ error: 'Gallery link not found.' });
    return;
  }

  const linkRow = db
    .prepare(
      `SELECT sl.*, pe.name AS person_name, e.title AS event_title,
              e.event_date AS event_date, e.location AS event_location, e.event_type AS event_type
       FROM share_links sl
       JOIN people pe ON pe.id = sl.person_id
       JOIN events e ON e.id = sl.event_id
       WHERE sl.token = ?`,
    )
    .get(token) as
    | (ShareLinkRow & {
        person_name: string;
        event_title: string;
        event_date: string;
        event_location: string;
        event_type: string;
      })
    | undefined;

  if (!linkRow) {
    res.status(404).json({ error: 'This personal photo link does not exist or has been removed.' });
    return;
  }

  if (linkRow.active !== 1) {
    res.status(410).json({ error: 'This personal photo link has been disabled by the photographer.' });
    return;
  }

  db.prepare('UPDATE share_links SET views_count = views_count + 1 WHERE id = ?').run(linkRow.id);

  const photos = queryAll<PhotoRow>(
    `SELECT p.*
     FROM photos p
     JOIN photo_assignments pa ON pa.photo_id = p.id
     WHERE pa.person_id = ? AND p.event_id = ?
     ORDER BY p.created_at ASC`,
    linkRow.person_id,
    linkRow.event_id,
  );

  const settings = getStudioSettings();

  res.json({
    personName: linkRow.person_name,
    eventTitle: linkRow.event_title,
    eventDate: linkRow.event_date,
    eventLocation: linkRow.event_location,
    eventType: linkRow.event_type,
    studioName: settings?.studio_name || 'PHOTO LINK Studio',
    photoCount: photos.length,
    photos: photos.map((p) => ({
      id: p.id,
      originalName: p.original_name,
      sizeBytes: p.size_bytes,
      createdAt: p.created_at,
      url: `/api/media/share/${encodeURIComponent(token)}/${encodeURIComponent(p.id)}`,
      downloadUrl: `/api/media/share/${encodeURIComponent(token)}/${encodeURIComponent(p.id)}?download=1`,
    })),
    downloadAllUrl: `/api/share/${encodeURIComponent(token)}/download-all`,
  });
});

app.get('/api/media/share/:token/:photoId', (req, res) => {
  const { token, photoId } = req.params;
  if (!isValidId(token) || !isValidId(photoId)) {
    res.status(404).json({ error: 'Photo not found.' });
    return;
  }

  const linkRow = db
    .prepare('SELECT * FROM share_links WHERE token = ?')
    .get(token) as ShareLinkRow | undefined;

  if (!linkRow || linkRow.active !== 1) {
    res.status(403).json({ error: 'This gallery link is inactive or unavailable.' });
    return;
  }

  const photo = db
    .prepare(
      `SELECT p.*
       FROM photos p
       JOIN photo_assignments pa ON pa.photo_id = p.id
       WHERE p.id = ? AND pa.person_id = ? AND p.event_id = ?`,
    )
    .get(photoId, linkRow.person_id, linkRow.event_id) as PhotoRow | undefined;

  if (!photo) {
    res.status(403).json({ error: 'This photo is not assigned to this personal gallery.' });
    return;
  }

  const filePath = resolveSafeUploadPath(photo.event_id, photo.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Image file missing.' });
    return;
  }

  res.setHeader('Content-Type', photo.mime_type);
  res.setHeader('Cache-Control', 'private, max-age=600');
  if (req.query.download === '1') {
    db.prepare('UPDATE share_links SET downloads_count = downloads_count + 1 WHERE id = ?').run(linkRow.id);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadName(photo.original_name)}"`,
    );
  }
  res.sendFile(filePath);
});

app.get('/api/share/:token/download-all', (req, res) => {
  const { token } = req.params;
  if (!isValidId(token)) {
    res.status(404).json({ error: 'Gallery link not found.' });
    return;
  }

  const linkRow = db
    .prepare(
      `SELECT sl.*, pe.name AS person_name, e.title AS event_title
       FROM share_links sl
       JOIN people pe ON pe.id = sl.person_id
       JOIN events e ON e.id = sl.event_id
       WHERE sl.token = ?`,
    )
    .get(token) as (ShareLinkRow & { person_name: string; event_title: string }) | undefined;

  if (!linkRow || linkRow.active !== 1) {
    res.status(403).json({ error: 'This gallery link is inactive or unavailable.' });
    return;
  }

  const photos = queryAll<PhotoRow>(
    `SELECT p.*
     FROM photos p
     JOIN photo_assignments pa ON pa.photo_id = p.id
     WHERE pa.person_id = ? AND p.event_id = ?
     ORDER BY p.created_at ASC`,
    linkRow.person_id,
    linkRow.event_id,
  );

  if (photos.length === 0) {
    res.status(404).json({ error: 'No photos are assigned to this gallery yet.' });
    return;
  }

  db.prepare('UPDATE share_links SET downloads_count = downloads_count + 1 WHERE id = ?').run(linkRow.id);

  const zipName = sanitizeDownloadName(
    `${linkRow.person_name}_${linkRow.event_title}_Photos.zip`,
    'personal_photos.zip',
  );

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);

  const archive = new ZipArchive({ zlib: { level: 5 } });
  archive.on('error', (err: ArchiverError) => {
    console.error('ZIP archive error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to bundle photos.' });
    } else {
      res.end();
    }
  });

  archive.pipe(res);

  const usedNames = new Set<string>();
  photos.forEach((photo, index) => {
    const filePath = resolveSafeUploadPath(photo.event_id, photo.filename);
    if (!filePath || !fs.existsSync(filePath)) return;
    let entryName = sanitizeDownloadName(photo.original_name, `photo_${index + 1}.jpg`);
    if (usedNames.has(entryName)) {
      entryName = `${String(index + 1).padStart(2, '0')}_${entryName}`;
    }
    usedNames.add(entryName);
    archive.file(filePath, { name: entryName });
  });

  archive.finalize();
});

// --- Frontend Serving (Vite dev middleware or dist/ static) ---

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PHOTO LINK server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PHOTO LINK server:', err);
  process.exit(1);
});
