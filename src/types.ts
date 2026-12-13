export interface AuthStatus {
  configured: boolean;
  envPasscodeActive: boolean;
  studioName: string;
}

export interface AdminSession {
  token: string;
  studioName: string;
  adminEmail: string;
}

export interface DashboardStats {
  totalEvents: number;
  totalPhotos: number;
  totalPeople: number;
  totalLinks: number;
  activeLinks: number;
  totalDownloads: number;
}

export interface RecentUploadItem {
  id: string;
  eventId: string;
  eventTitle: string;
  originalName: string;
  sizeBytes: number;
  createdAt: string;
  assignedCount: number;
  url: string;
}

export interface EventSummary {
  id: string;
  title: string;
  eventType: string;
  eventDate: string;
  location: string;
  description: string;
  createdAt: string;
  photoCount: number;
  peopleCount: number;
  activeLinkCount: number;
  coverUrl: string | null;
}

export interface DashboardData {
  stats: DashboardStats;
  recentUploads: RecentUploadItem[];
  events: EventSummary[];
}

export interface PhotoItem {
  id: string;
  eventId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  assignedPersonIds: string[];
  url: string;
  downloadUrl: string;
}

export interface ShareLinkMeta {
  id: string;
  token: string;
  active: boolean;
  viewsCount: number;
  downloadsCount: number;
  createdAt: string;
  revokedAt: string | null;
}

export interface PersonItem {
  id: string;
  eventId: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  createdAt: string;
  assignedPhotoIds: string[];
  shareLink: ShareLinkMeta | null;
}

export interface EventDetailData {
  event: {
    id: string;
    title: string;
    eventType: string;
    eventDate: string;
    location: string;
    description: string;
    createdAt: string;
  };
  photos: PhotoItem[];
  people: PersonItem[];
}

export interface ShareLinkRow {
  id: string;
  personId: string;
  eventId: string;
  personName: string;
  personPhone: string;
  personEmail: string;
  eventTitle: string;
  eventDate: string;
  eventType: string;
  photoCount: number;
  token: string;
  active: boolean;
  viewsCount: number;
  downloadsCount: number;
  createdAt: string;
  revokedAt: string | null;
}

export interface SearchResults {
  people: Array<{
    id: string;
    eventId: string;
    eventTitle: string;
    name: string;
    phone: string;
    email: string;
    photoCount: number;
    activeToken: string | null;
  }>;
  photos: Array<{
    id: string;
    eventId: string;
    eventTitle: string;
    originalName: string;
    sizeBytes: number;
    url: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    eventType: string;
    eventDate: string;
    location: string;
  }>;
}

export interface PersonalGalleryPhoto {
  id: string;
  originalName: string;
  sizeBytes: number;
  createdAt: string;
  url: string;
  downloadUrl: string;
}

export interface PersonalGalleryData {
  personName: string;
  eventTitle: string;
  eventDate: string;
  eventLocation: string;
  eventType: string;
  studioName: string;
  photoCount: number;
  photos: PersonalGalleryPhoto[];
  downloadAllUrl: string;
}
