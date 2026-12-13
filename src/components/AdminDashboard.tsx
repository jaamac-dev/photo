import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderOpen,
  LayoutGrid,
  Link2,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildPersonalShareUrl,
  buildWhatsAppUrl,
  createEvent,
  deleteEvent,
  deleteShareLink,
  fetchAllLinks,
  fetchDashboard,
  formatBytes,
  formatDateShort,
  searchStudio,
  seedSampleEvent,
  toggleShareLink,
} from '../api';
import type {
  AdminSession,
  DashboardData,
  SearchResults,
  ShareLinkRow,
} from '../types';
import { EventWorkspace } from './EventWorkspace';

interface AdminDashboardProps {
  session: AdminSession;
  onLogout: () => void;
  onOpenSharePreview: (shareToken: string) => void;
  onGoHome: () => void;
}

type AdminTab = 'overview' | 'events' | 'links' | 'search';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  session,
  onLogout,
  onOpenSharePreview,
  onGoHome,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [links, setLinks] = useState<ShareLinkRow[]>([]);
  const [linksQuery, setLinksQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Create Event modal
  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtType, setEvtType] = useState('Wedding');
  const [evtDate, setEvtDate] = useState(new Date().toISOString().slice(0, 10));
  const [evtLocation, setEvtLocation] = useState('');
  const [evtDescription, setEvtDescription] = useState('');
  const [creatingEvent, setCreatingEvent] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [confirmDeleteLinkId, setConfirmDeleteLinkId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError('');
    try {
      const data = await fetchDashboard(session.token);
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [session.token]);

  const loadLinks = useCallback(
    async (q = '') => {
      try {
        const list = await fetchAllLinks(session.token, q);
        setLinks(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load links.');
      }
    },
    [session.token],
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (activeTab === 'links') {
      loadLinks(linksQuery);
    }
  }, [activeTab, linksQuery, loadLinks]);

  useEffect(() => {
    if (activeTab !== 'search') return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      searchStudio(session.token, trimmed)
        .then(setSearchResults)
        .catch((err) => setError(err instanceof Error ? err.message : 'Search failed.'));
    }, 200);
    return () => clearTimeout(timer);
  }, [activeTab, searchQuery, session.token]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evtTitle.trim()) return;
    setCreatingEvent(true);
    setError('');
    try {
      const created = await createEvent(session.token, {
        title: evtTitle.trim(),
        eventType: evtType,
        eventDate: evtDate,
        location: evtLocation.trim(),
        description: evtDescription.trim(),
      });
      setEvtTitle('');
      setEvtLocation('');
      setEvtDescription('');
      setShowCreateEvent(false);
      await loadDashboard();
      setSelectedEventId(created.id);
      setActiveTab('events');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create event.');
    } finally {
      setCreatingEvent(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    try {
      await deleteEvent(session.token, eventId);
      setConfirmDeleteEventId(null);
      if (selectedEventId === eventId) setSelectedEventId(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete event.');
    }
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    setError('');
    try {
      const { eventId } = await seedSampleEvent(session.token);
      await loadDashboard();
      setSelectedEventId(eventId);
      setActiveTab('events');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load sample gallery.');
    } finally {
      setSeeding(false);
    }
  };

  const handleCopyUrl = async (shareToken: string, id: string) => {
    try {
      await navigator.clipboard.writeText(buildPersonalShareUrl(shareToken));
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setError('Could not copy to clipboard.');
    }
  };

  const handleToggleLink = async (link: ShareLinkRow) => {
    try {
      await toggleShareLink(session.token, link.id, !link.active);
      await loadLinks(linksQuery);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update link.');
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    try {
      await deleteShareLink(session.token, linkId);
      setConfirmDeleteLinkId(null);
      await loadLinks(linksQuery);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete link.');
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Dashboard', icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'events', label: 'Events', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'links', label: 'Shared Links', icon: <Link2 className="w-4 h-4" /> },
    { id: 'search', label: 'Search', icon: <Search className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950 flex flex-col lg:flex-row">
      {/* Left Sidebar (Desktop) + Top Nav (Mobile) */}
      <aside className="lg:w-64 lg:shrink-0 bg-zinc-950 text-white flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-zinc-800">
        <div>
          <div className="px-6 py-5 border-b border-zinc-800 flex items-center justify-between">
            <button
              type="button"
              onClick={onGoHome}
              className="font-display text-2xl font-semibold tracking-tight text-white whitespace-nowrap cursor-pointer"
            >
              PHOTO LINK
            </button>
          </div>

          <div className="px-6 py-4 border-b border-zinc-900">
            <p className="text-xs text-zinc-400 truncate">{session.studioName}</p>
            {session.adminEmail && (
              <p className="text-[11px] text-zinc-500 truncate mt-0.5">{session.adminEmail}</p>
            )}
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id !== 'events') setSelectedEventId(null);
                    if (item.id === 'overview') loadDashboard();
                  }}
                  className={`flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block p-4 border-t border-zinc-800">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-zinc-200 px-6 lg:px-10 h-16 flex items-center justify-between gap-6">
          <div className="text-xs font-medium text-zinc-500 truncate">
            Studio /{' '}
            <span className="text-zinc-950 font-semibold">
              {selectedEventId ? 'Event Gallery' : navItems.find((n) => n.id === activeTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowCreateEvent(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Event
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="lg:hidden p-2 text-zinc-600 hover:text-zinc-950 cursor-pointer"
              aria-label="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-10 max-w-7xl w-full mx-auto">
          {error && (
            <div className="mb-6 border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {selectedEventId ? (
            <EventWorkspace
              token={session.token}
              eventId={selectedEventId}
              onBack={() => {
                setSelectedEventId(null);
                loadDashboard();
              }}
              onOpenSharePreview={onOpenSharePreview}
            />
          ) : activeTab === 'overview' ? (
            <div className="space-y-10">
              {/* 4 Primary KPI Metrics */}
              <section className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-zinc-200">
                <div className="p-6">
                  <p className="text-xs font-medium text-zinc-500">Total Events</p>
                  <p className="mt-2 font-display text-4xl font-semibold text-zinc-950 tabular-nums">
                    {loading ? '—' : dashboard?.stats.totalEvents ?? 0}
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs font-medium text-zinc-500">Uploaded Photos</p>
                  <p className="mt-2 font-display text-4xl font-semibold text-zinc-950 tabular-nums">
                    {loading ? '—' : dashboard?.stats.totalPhotos ?? 0}
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs font-medium text-zinc-500">People</p>
                  <p className="mt-2 font-display text-4xl font-semibold text-zinc-950 tabular-nums">
                    {loading ? '—' : dashboard?.stats.totalPeople ?? 0}
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs font-medium text-zinc-500">Generated Links</p>
                  <p className="mt-2 font-display text-4xl font-semibold text-zinc-950 tabular-nums">
                    {loading ? '—' : dashboard?.stats.totalLinks ?? 0}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 font-mono tabular-nums">
                    {dashboard?.stats.activeLinks ?? 0} active · {dashboard?.stats.totalDownloads ?? 0}{' '}
                    downloads
                  </p>
                </div>
              </section>

              {/* Empty State Onboarding */}
              {!loading && dashboard && dashboard.events.length === 0 ? (
                <section className="border border-zinc-200 bg-white p-10 text-center">
                  <h2 className="font-display text-3xl font-semibold text-zinc-950">
                    Start your first event gallery
                  </h2>
                  <p className="mt-2 text-sm text-zinc-600 max-w-md mx-auto">
                    Create an event to upload photos and send personal links, or load a sample
                    wedding gallery to test sharing and ZIP downloads immediately.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowCreateEvent(true)}
                      className="px-5 py-2.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      Create First Event
                    </button>
                    <button
                      type="button"
                      onClick={handleSeedSample}
                      disabled={seeding}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold border border-zinc-300 text-zinc-900 hover:border-zinc-950 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {seeding ? 'Loading Sample...' : 'Load Sample Gallery'}
                    </button>
                  </div>
                </section>
              ) : (
                <>
                  {/* Events Section */}
                  <section className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-2xl font-semibold text-zinc-950">
                        Recent Events
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('events')}
                        className="text-xs font-semibold text-zinc-600 hover:text-zinc-950 underline underline-offset-4 cursor-pointer"
                      >
                        Manage All Events
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {dashboard?.events.slice(0, 6).map((evt) => (
                        <article
                          key={evt.id}
                          onClick={() => {
                            setSelectedEventId(evt.id);
                            setActiveTab('events');
                          }}
                          className="group border border-zinc-200 bg-white hover:border-zinc-950 transition-colors cursor-pointer"
                        >
                          <div className="aspect-[16/10] bg-zinc-100 overflow-hidden border-b border-zinc-200">
                            {evt.coverUrl ? (
                              <img
                                src={evt.coverUrl}
                                alt={evt.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                                No photos uploaded yet
                              </div>
                            )}
                          </div>
                          <div className="p-5">
                            <p className="text-[11px] font-mono text-zinc-500">
                              {evt.eventType} · {formatDateShort(evt.eventDate)}
                            </p>
                            <h3 className="mt-1 font-display text-xl font-semibold text-zinc-950 truncate">
                              {evt.title}
                            </h3>
                            <p className="mt-3 text-xs text-zinc-600 font-mono tabular-nums">
                              {evt.photoCount} photos · {evt.peopleCount} people ·{' '}
                              {evt.activeLinkCount} active links
                            </p>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>

                  {/* Recent Uploads */}
                  {dashboard && dashboard.recentUploads.length > 0 && (
                    <section className="space-y-4">
                      <h2 className="font-display text-2xl font-semibold text-zinc-950">
                        Recent Uploads
                      </h2>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                        {dashboard.recentUploads.map((item) => (
                          <div
                            key={item.id}
                            onClick={() => {
                              setSelectedEventId(item.eventId);
                              setActiveTab('events');
                            }}
                            className="border border-zinc-200 bg-white hover:border-zinc-950 transition-colors cursor-pointer"
                          >
                            <div className="aspect-square bg-zinc-100 overflow-hidden">
                              <img
                                src={item.url}
                                alt={item.originalName}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-2.5">
                              <p className="text-xs font-medium text-zinc-900 truncate">
                                {item.originalName}
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate">{item.eventTitle}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          ) : activeTab === 'events' ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="font-display text-3xl font-semibold text-zinc-950">All Events</h1>
                  <p className="mt-1 text-sm text-zinc-600">
                    Open an event to upload photos, tag guests, and manage personal links.
                  </p>
                </div>
              </div>

              {dashboard && dashboard.events.length === 0 ? (
                <div className="border border-zinc-200 bg-white p-10 text-center">
                  <p className="text-sm text-zinc-600">No events created yet.</p>
                  <button
                    type="button"
                    onClick={() => setShowCreateEvent(true)}
                    className="mt-4 px-4 py-2 text-xs font-semibold bg-zinc-950 text-white cursor-pointer"
                  >
                    Create First Event
                  </button>
                </div>
              ) : (
                <div className="border border-zinc-200 bg-white divide-y divide-zinc-200">
                  {dashboard?.events.map((evt) => (
                    <div
                      key={evt.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-zinc-50/70 transition-colors"
                    >
                      <div
                        className="flex items-center gap-4 min-w-0 cursor-pointer flex-1"
                        onClick={() => setSelectedEventId(evt.id)}
                      >
                        <div className="w-20 h-14 bg-zinc-100 border border-zinc-200 shrink-0 overflow-hidden">
                          {evt.coverUrl ? (
                            <img
                              src={evt.coverUrl}
                              alt={evt.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Calendar className="w-4 h-4 text-zinc-400" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-xl font-semibold text-zinc-950 truncate">
                            {evt.title}
                          </h3>
                          <p className="text-xs text-zinc-500 font-mono tabular-nums">
                            {evt.eventType} · {formatDateShort(evt.eventDate)}
                            {evt.location ? ` · ${evt.location}` : ''} · {evt.photoCount} photos ·{' '}
                            {evt.peopleCount} people
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedEventId(evt.id)}
                          className="px-3.5 py-2 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          Open Gallery
                        </button>
                        {confirmDeleteEventId === evt.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteEvent(evt.id)}
                              className="px-2.5 py-2 text-xs font-semibold bg-red-600 text-white cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEventId(null)}
                              className="px-2 py-2 text-xs text-zinc-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEventId(evt.id)}
                            className="p-2 text-zinc-400 hover:text-red-600 transition-colors cursor-pointer"
                            aria-label={`Delete ${evt.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'links' ? (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-3xl font-semibold text-zinc-950">
                    Personal Share Links
                  </h1>
                  <p className="mt-1 text-sm text-zinc-600">
                    Send links via WhatsApp, track views and downloads, or disable access anytime.
                  </p>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={linksQuery}
                    onChange={(e) => setLinksQuery(e.target.value)}
                    placeholder="Filter by person or event..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-zinc-300 focus:outline-none focus:border-zinc-950"
                  />
                </div>
              </div>

              {links.length === 0 ? (
                <div className="border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-600">
                  No personal share links found. Add people inside an event to generate their
                  personal links.
                </div>
              ) : (
                <div className="border border-zinc-200 bg-white overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
                        <th className="py-3 px-4">Person</th>
                        <th className="py-3 px-4">Event</th>
                        <th className="py-3 px-4 text-right">Photos</th>
                        <th className="py-3 px-4 text-right">Views / DL</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 text-sm">
                      {links.map((link) => {
                        const shareUrl = buildPersonalShareUrl(link.token);
                        const waUrl = buildWhatsAppUrl({
                          personName: link.personName,
                          eventTitle: link.eventTitle,
                          shareUrl,
                          phone: link.personPhone,
                        });
                        return (
                          <tr key={link.id} className="hover:bg-zinc-50/70">
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-zinc-950">{link.personName}</p>
                              <p className="text-xs text-zinc-500 font-mono">
                                {link.personPhone || `/s/${link.token}`}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedEventId(link.eventId);
                                  setActiveTab('events');
                                }}
                                className="text-zinc-800 hover:underline text-left cursor-pointer"
                              >
                                {link.eventTitle}
                              </button>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-zinc-700">
                              {link.photoCount}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-zinc-600">
                              {link.viewsCount} / {link.downloadsCount}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                                {link.active ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                    <span className="text-emerald-800">Active</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5 text-zinc-500" />
                                    <span className="text-zinc-600">Disabled</span>
                                  </>
                                )}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCopyUrl(link.token, link.id)}
                                  className="px-2.5 py-1.5 text-xs border border-zinc-300 hover:border-zinc-950 cursor-pointer"
                                >
                                  {copiedId === link.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                {link.active && (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    WhatsApp
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onOpenSharePreview(link.token)}
                                  className="p-1.5 text-zinc-600 hover:text-zinc-950 cursor-pointer"
                                  title="Open Personal Gallery"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleLink(link)}
                                  className="px-2.5 py-1.5 text-xs text-zinc-600 hover:text-zinc-950 cursor-pointer"
                                >
                                  {link.active ? 'Disable' : 'Enable'}
                                </button>
                                {confirmDeleteLinkId === link.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteLink(link.id)}
                                      className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteLinkId(null)}
                                      className="px-1.5 py-1 text-[11px] text-zinc-500 cursor-pointer"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteLinkId(link.id)}
                                    className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                                    aria-label="Delete link"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* Global Search Tab */
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-3xl font-semibold text-zinc-950">
                  Search People &amp; Photos
                </h1>
                <p className="mt-1 text-sm text-zinc-600">
                  Find any guest, phone number, event, or uploaded filename across your studio.
                </p>
              </div>

              <div className="relative max-w-xl">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Type a person's name, phone, event title, or photo filename..."
                  className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>

              {searchResults && (
                <div className="space-y-8">
                  <section className="space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
                      People ({searchResults.people.length})
                    </h2>
                    {searchResults.people.length === 0 ? (
                      <p className="text-sm text-zinc-500">No matching people found.</p>
                    ) : (
                      <div className="border border-zinc-200 bg-white divide-y divide-zinc-200">
                        {searchResults.people.map((person) => (
                          <div
                            key={person.id}
                            className="p-4 flex items-center justify-between gap-4"
                          >
                            <div>
                              <p className="text-sm font-semibold text-zinc-950">{person.name}</p>
                              <p className="text-xs text-zinc-500 font-mono tabular-nums">
                                {person.eventTitle} · {person.photoCount} photos
                                {person.phone ? ` · ${person.phone}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {person.activeToken && (
                                <button
                                  type="button"
                                  onClick={() => onOpenSharePreview(person.activeToken!)}
                                  className="px-3 py-1.5 text-xs font-semibold bg-zinc-950 text-white cursor-pointer"
                                >
                                  Open Link
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedEventId(person.eventId);
                                  setActiveTab('events');
                                }}
                                className="px-3 py-1.5 text-xs border border-zinc-300 hover:border-zinc-950 cursor-pointer"
                              >
                                Manage Event
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
                      Photos ({searchResults.photos.length})
                    </h2>
                    {searchResults.photos.length === 0 ? (
                      <p className="text-sm text-zinc-500">No matching photos found.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                        {searchResults.photos.map((photo) => (
                          <div
                            key={photo.id}
                            onClick={() => {
                              setSelectedEventId(photo.eventId);
                              setActiveTab('events');
                            }}
                            className="border border-zinc-200 bg-white hover:border-zinc-950 cursor-pointer"
                          >
                            <div className="aspect-square bg-zinc-100 overflow-hidden">
                              <img
                                src={photo.url}
                                alt={photo.originalName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-2.5">
                              <p className="text-xs font-medium text-zinc-900 truncate">
                                {photo.originalName}
                              </p>
                              <p className="text-[11px] text-zinc-500 font-mono truncate">
                                {formatBytes(photo.sizeBytes)} · {photo.eventTitle}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Create Event Modal */}
      {showCreateEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 max-w-lg w-full p-6 sm:p-8">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-2xl font-semibold text-zinc-950">Create New Event</h2>
              <button
                type="button"
                onClick={() => setShowCreateEvent(false)}
                className="text-zinc-400 hover:text-zinc-950 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-4">
              <div>
                <label htmlFor="evt-title" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Event Name
                </label>
                <input
                  id="evt-title"
                  type="text"
                  required
                  value={evtTitle}
                  onChange={(e) => setEvtTitle(e.target.value)}
                  placeholder="e.g. Alvarez & Chen Wedding"
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="evt-type" className="block text-xs font-semibold text-zinc-700 mb-1">
                    Category
                  </label>
                  <select
                    id="evt-type"
                    value={evtType}
                    onChange={(e) => setEvtType(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 bg-white focus:outline-none focus:border-zinc-950"
                  >
                    <option value="Wedding">Wedding</option>
                    <option value="Graduation">Graduation</option>
                    <option value="Celebration">Celebration</option>
                    <option value="Corporate Gala">Corporate Gala</option>
                    <option value="Portrait Session">Portrait Session</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="evt-date" className="block text-xs font-semibold text-zinc-700 mb-1">
                    Event Date
                  </label>
                  <input
                    id="evt-date"
                    type="date"
                    required
                    value={evtDate}
                    onChange={(e) => setEvtDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 focus:outline-none focus:border-zinc-950"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="evt-loc" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Location (Optional)
                </label>
                <input
                  id="evt-loc"
                  type="text"
                  value={evtLocation}
                  onChange={(e) => setEvtLocation(e.target.value)}
                  placeholder="e.g. Botanical Conservatory, London"
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>

              <div>
                <label htmlFor="evt-desc" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  id="evt-desc"
                  rows={2}
                  value={evtDescription}
                  onChange={(e) => setEvtDescription(e.target.value)}
                  placeholder="Optional shoot notes..."
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateEvent(false)}
                  className="px-4 py-2.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingEvent}
                  className="px-5 py-2.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {creatingEvent ? 'Creating...' : 'Create Event & Upload Photos'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
