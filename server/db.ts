import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'photolink.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS studio_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    studio_name TEXT NOT NULL DEFAULT 'PHOTO LINK Studio',
    admin_email TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    event_type TEXT NOT NULL DEFAULT 'Wedding',
    event_date TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS photo_assignments (
    photo_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    assigned_at TEXT NOT NULL,
    PRIMARY KEY (photo_id, person_id),
    FOREIGN KEY (photo_id) REFERENCES photos(id) ON DELETE CASCADE,
    FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS share_links (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    active INTEGER NOT NULL DEFAULT 1,
    views_count INTEGER NOT NULL DEFAULT 0,
    downloads_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    revoked_at TEXT,
    FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_photos_event ON photos(event_id);
  CREATE INDEX IF NOT EXISTS idx_people_event ON people(event_id);
  CREATE INDEX IF NOT EXISTS idx_assignments_person ON photo_assignments(person_id);
  CREATE INDEX IF NOT EXISTS idx_links_token ON share_links(token);
  CREATE INDEX IF NOT EXISTS idx_links_person ON share_links(person_id);
`);

export interface StudioSettingsRow {
  id: number;
  studio_name: string;
  admin_email: string;
  password_hash: string;
  created_at: string;
}

export interface EventRow {
  id: string;
  title: string;
  event_type: string;
  event_date: string;
  location: string;
  description: string;
  created_at: string;
}

export interface PhotoRow {
  id: string;
  event_id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface PersonRow {
  id: string;
  event_id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  created_at: string;
}

export interface ShareLinkRow {
  id: string;
  person_id: string;
  event_id: string;
  token: string;
  active: number;
  views_count: number;
  downloads_count: number;
  created_at: string;
  revoked_at: string | null;
}

export function getStudioSettings(): StudioSettingsRow | undefined {
  const row = db.prepare('SELECT * FROM studio_settings WHERE id = 1').get();
  return row as StudioSettingsRow | undefined;
}

export function queryAll<T>(sql: string, ...params: Array<string | number | null>): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}

export function queryGet<T>(sql: string, ...params: Array<string | number | null>): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}

