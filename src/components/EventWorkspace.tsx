import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  Link2,
  MessageCircle,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  buildPersonalShareUrl,
  buildWhatsAppUrl,
  bulkAssignPhotos,
  createPerson,
  deletePerson,
  deletePhoto,
  fetchEventDetail,
  formatBytes,
  formatDateShort,
  regeneratePersonLink,
  setPersonPhotos,
  toggleShareLink,
  uploadEventPhotos,
} from '../api';
import type { EventDetailData, PersonItem, PhotoItem } from '../types';

interface EventWorkspaceProps {
  token: string;
  eventId: string;
  onBack: () => void;
  onOpenSharePreview: (shareToken: string) => void;
}

export const EventWorkspace: React.FC<EventWorkspaceProps> = ({
  token,
  eventId,
  onBack,
  onOpenSharePreview,
}) => {
  const [data, setData] = useState<EventDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');

  // Active person selection for rapid photo tagging
  const [activePersonId, setActivePersonId] = useState<string | null>(null);
  const [photoFilter, setPhotoFilter] = useState<'all' | 'unassigned' | 'active_person'>('all');

  // Batch photo selection
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [batchTargetPersonId, setBatchTargetPersonId] = useState<string>('');
  const [savingAssign, setSavingAssign] = useState(false);

  // Add person form
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [personEmail, setPersonEmail] = useState('');
  const [addingPerson, setAddingPerson] = useState(false);

  // Lightbox & inline confirmations
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeletePersonId, setConfirmDeletePersonId] = useState<string | null>(null);
  const [confirmDeletePhotoId, setConfirmDeletePhotoId] = useState<string | null>(null);

  const loadEvent = useCallback(async () => {
    setError('');
    try {
      const detail = await fetchEventDetail(token, eventId);
      setData(detail);
      if (detail.people.length > 0 && !batchTargetPersonId) {
        setBatchTargetPersonId(detail.people[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load event.');
    } finally {
      setLoading(false);
    }
  }, [token, eventId, batchTargetPersonId]);

  useEffect(() => {
    setLoading(true);
    loadEvent();
  }, [loadEvent]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploadError('');
    setUploading(true);
    setUploadProgress(0);

    try {
      await uploadEventPhotos(token, eventId, files, setUploadProgress);
      await loadEvent();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload photos.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFilesSelected(e.dataTransfer.files);
  };

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim()) return;
    setAddingPerson(true);
    try {
      const created = await createPerson(token, eventId, {
        name: personName.trim(),
        phone: personPhone.trim(),
        email: personEmail.trim(),
        notes: '',
        photoIds: selectedPhotoIds,
      });
      setPersonName('');
      setPersonPhone('');
      setPersonEmail('');
      setShowAddPerson(false);
      setSelectedPhotoIds([]);
      setActivePersonId(created.id);
      setBatchTargetPersonId(created.id);
      await loadEvent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add person.');
    } finally {
      setAddingPerson(false);
    }
  };

  const handleTogglePhotoForActivePerson = async (photo: PhotoItem) => {
    if (!activePersonId || !data) return;
    const person = data.people.find((p) => p.id === activePersonId);
    if (!person) return;

    const currentlyAssigned = person.assignedPhotoIds.includes(photo.id);
    const nextPhotoIds = currentlyAssigned
      ? person.assignedPhotoIds.filter((id) => id !== photo.id)
      : [...person.assignedPhotoIds, photo.id];

    // Optimistic update
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        people: prev.people.map((p) =>
          p.id === activePersonId ? { ...p, assignedPhotoIds: nextPhotoIds } : p,
        ),
        photos: prev.photos.map((ph) => {
          if (ph.id !== photo.id) return ph;
          const nextPeople = currentlyAssigned
            ? ph.assignedPersonIds.filter((id) => id !== activePersonId)
            : [...ph.assignedPersonIds, activePersonId];
          return { ...ph, assignedPersonIds: nextPeople };
        }),
      };
    });

    try {
      await setPersonPhotos(token, activePersonId, nextPhotoIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update assignment.');
      await loadEvent();
    }
  };

  const handleBatchAssign = async () => {
    if (selectedPhotoIds.length === 0 || !batchTargetPersonId) return;
    setSavingAssign(true);
    try {
      await bulkAssignPhotos(token, eventId, selectedPhotoIds, [batchTargetPersonId], 'add');
      setSelectedPhotoIds([]);
      await loadEvent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign selected photos.');
    } finally {
      setSavingAssign(false);
    }
  };

  const handleToggleLink = async (person: PersonItem) => {
    if (!person.shareLink) return;
    try {
      await toggleShareLink(token, person.shareLink.id, !person.shareLink.active);
      await loadEvent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle link status.');
    }
  };

  const handleRegenerateLink = async (person: PersonItem) => {
    try {
      await regeneratePersonLink(token, person.id);
      await loadEvent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate new link.');
    }
  };

  const handleDeletePerson = async (personId: string) => {
    try {
      await deletePerson(token, personId);
      if (activePersonId === personId) setActivePersonId(null);
      setConfirmDeletePersonId(null);
      await loadEvent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete person.');
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    try {
      await deletePhoto(token, photoId);
      setConfirmDeletePhotoId(null);
      setSelectedPhotoIds((prev) => prev.filter((id) => id !== photoId));
      if (lightboxPhoto?.id === photoId) setLightboxPhoto(null);
      await loadEvent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete photo.');
    }
  };

  const handleCopyShareUrl = async (shareToken: string, id: string) => {
    const url = buildPersonalShareUrl(shareToken);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setError('Copy failed — use the preview link button instead.');
    }
  };

  const toggleSelectPhoto = (photoId: string) => {
    setSelectedPhotoIds((prev) =>
      prev.includes(photoId) ? prev.filter((id) => id !== photoId) : [...prev, photoId],
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 bg-zinc-100 animate-pulse" />
        <div className="h-40 w-full bg-zinc-100 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="aspect-[4/3] bg-zinc-100 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="border border-zinc-200 bg-white p-8">
        <p className="text-sm text-red-700">{error || 'Event not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 text-xs font-semibold bg-zinc-950 text-white cursor-pointer"
        >
          Back to Events
        </button>
      </div>
    );
  }

  const activePerson = data.people.find((p) => p.id === activePersonId) || null;
  const filteredPhotos = data.photos.filter((photo) => {
    if (photoFilter === 'unassigned') return photo.assignedPersonIds.length === 0;
    if (photoFilter === 'active_person' && activePerson) {
      return activePerson.assignedPhotoIds.includes(photo.id);
    }
    return true;
  });

  return (
    <div className="space-y-8">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-zinc-200">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-950 transition-colors mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Events
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-zinc-950 tracking-tight">
            {data.event.title}
          </h1>
          <p className="mt-1.5 text-xs text-zinc-500 font-mono tabular-nums">
            {data.event.eventType} · {formatDateShort(data.event.eventDate)}
            {data.event.location ? ` · ${data.event.location}` : ''} · {data.photos.length} Photos ·{' '}
            {data.people.length} People
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4" />
            Upload Photos
          </button>
        </div>
      </div>

      {error && (
        <div className="border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Multi-Photo Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !uploading && fileInputRef.current?.click()}
        className={`border border-dashed transition-colors p-6 text-center cursor-pointer ${
          isDragging
            ? 'border-zinc-950 bg-zinc-100'
            : 'border-zinc-300 bg-zinc-50/70 hover:border-zinc-500'
        }`}
      >
        {uploading ? (
          <div className="max-w-md mx-auto space-y-2">
            <p className="text-sm font-medium text-zinc-950 tabular-nums">
              Uploading event photos... {uploadProgress}%
            </p>
            <div className="w-full h-1.5 bg-zinc-200 overflow-hidden">
              <div
                className="h-full bg-zinc-950 transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 text-sm text-zinc-600">
            <ImagePlus className="w-5 h-5 text-zinc-900" />
            <span>
              Drag and drop multiple event photos here, or{' '}
              <span className="font-semibold text-zinc-950 underline underline-offset-4">
                browse files
              </span>{' '}
              (JPG, PNG, WebP · up to 50 photos at once)
            </span>
          </div>
        )}
        {uploadError && <p className="mt-2 text-xs text-red-700">{uploadError}</p>}
      </div>

      {/* Main Split Workspace: Photo Gallery (left) + People & Share Links (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left: Photo Gallery */}
        <section className="xl:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-zinc-100">
              <button
                type="button"
                onClick={() => setPhotoFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  photoFilter === 'all'
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                All Photos ({data.photos.length})
              </button>
              <button
                type="button"
                onClick={() => setPhotoFilter('unassigned')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  photoFilter === 'unassigned'
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                Unassigned ({data.photos.filter((p) => p.assignedPersonIds.length === 0).length})
              </button>
              {activePerson && (
                <button
                  type="button"
                  onClick={() => setPhotoFilter('active_person')}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    photoFilter === 'active_person'
                      ? 'bg-white text-zinc-950 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {activePerson.name} ({activePerson.assignedPhotoIds.length})
                </button>
              )}
            </div>

            {activePerson && (
              <div className="flex items-center gap-2 text-xs bg-zinc-950 text-white px-3 py-1.5">
                <span>
                  Tagging for <strong>{activePerson.name}</strong> — click any photo to toggle
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActivePersonId(null);
                    if (photoFilter === 'active_person') setPhotoFilter('all');
                  }}
                  className="hover:text-zinc-300 cursor-pointer"
                  aria-label="Exit tagging mode"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Batch Assignment Bar */}
          {!activePerson && selectedPhotoIds.length > 0 && (
            <div className="border border-zinc-950 bg-zinc-950 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium tabular-nums">
                {selectedPhotoIds.length} photo{selectedPhotoIds.length === 1 ? '' : 's'} selected
              </span>
              <div className="flex items-center gap-2">
                {data.people.length > 0 ? (
                  <>
                    <select
                      value={batchTargetPersonId}
                      onChange={(e) => setBatchTargetPersonId(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 text-white focus:outline-none"
                    >
                      {data.people.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleBatchAssign}
                      disabled={savingAssign}
                      className="px-3 py-1.5 text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer"
                    >
                      {savingAssign ? 'Assigning...' : 'Assign to Person'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAddPerson(true)}
                    className="px-3 py-1.5 text-xs font-semibold bg-white text-zinc-950 cursor-pointer"
                  >
                    Create Person &amp; Assign
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedPhotoIds([])}
                  className="px-2 py-1.5 text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {filteredPhotos.length === 0 ? (
            <div className="border border-zinc-200 bg-white p-12 text-center">
              <p className="font-display text-2xl text-zinc-900">
                {data.photos.length === 0 ? 'No photos uploaded yet' : 'No matching photos'}
              </p>
              <p className="mt-2 text-sm text-zinc-500">
                {data.photos.length === 0
                  ? 'Upload photos from this event above to begin organizing guest galleries.'
                  : 'Switch filters above to view other photos in this event.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {filteredPhotos.map((photo) => {
                const isAssignedToActive = activePerson
                  ? activePerson.assignedPhotoIds.includes(photo.id)
                  : false;
                const isBatchSelected = selectedPhotoIds.includes(photo.id);

                return (
                  <div
                    key={photo.id}
                    className={`group relative border bg-white transition-all ${
                      isAssignedToActive || isBatchSelected
                        ? 'border-zinc-950 ring-1 ring-zinc-950'
                        : 'border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <div
                      onClick={() => {
                        if (activePerson) {
                          handleTogglePhotoForActivePerson(photo);
                        } else {
                          setLightboxPhoto(photo);
                        }
                      }}
                      className="aspect-[4/3] bg-zinc-100 overflow-hidden cursor-pointer relative"
                    >
                      <img
                        src={photo.url}
                        alt={photo.originalName}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />

                      {/* Assignment / Selection Overlay */}
                      {activePerson ? (
                        <div
                          className={`absolute top-2.5 right-2.5 w-6 h-6 flex items-center justify-center border transition-colors ${
                            isAssignedToActive
                              ? 'bg-zinc-950 border-zinc-950 text-white'
                              : 'bg-white/90 border-zinc-400 text-transparent group-hover:text-zinc-400'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectPhoto(photo.id);
                          }}
                          aria-label={`Select ${photo.originalName}`}
                          className={`absolute top-2.5 left-2.5 w-6 h-6 flex items-center justify-center border transition-opacity cursor-pointer ${
                            isBatchSelected
                              ? 'bg-zinc-950 border-zinc-950 text-white opacity-100'
                              : 'bg-white/90 border-zinc-400 text-transparent opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="px-3 py-2.5 flex items-center justify-between gap-2 border-t border-zinc-100">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-900 truncate">
                          {photo.originalName}
                        </p>
                        <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                          {formatBytes(photo.sizeBytes)} · {photo.assignedPersonIds.length} tagged
                        </p>
                      </div>

                      {confirmDeletePhotoId === photo.id ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDeletePhoto(photo.id)}
                            className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePhotoId(null)}
                            className="px-1.5 py-1 text-[11px] text-zinc-500 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePhotoId(photo.id)}
                          className="p-1 text-zinc-400 hover:text-red-600 transition-colors shrink-0 cursor-pointer"
                          aria-label={`Delete ${photo.originalName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: People & Personal Links */}
        <section className="xl:col-span-5 border border-zinc-200 bg-white">
          <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-zinc-800" />
              <h2 className="text-sm font-semibold text-zinc-950">
                People &amp; Personal Links ({data.people.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowAddPerson((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Person
            </button>
          </div>

          {showAddPerson && (
            <form
              onSubmit={handleCreatePerson}
              className="p-5 bg-zinc-50 border-b border-zinc-200 space-y-3"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-zinc-900">
                  New Guest Gallery{' '}
                  {selectedPhotoIds.length > 0 && (
                    <span className="font-normal text-zinc-500">
                      (will assign {selectedPhotoIds.length} selected photos)
                    </span>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddPerson(false)}
                  className="text-zinc-400 hover:text-zinc-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                required
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="Guest full name (e.g. Sarah Jenkins)"
                className="w-full px-3 py-2 text-sm bg-white border border-zinc-300 focus:outline-none focus:border-zinc-950"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="tel"
                  value={personPhone}
                  onChange={(e) => setPersonPhone(e.target.value)}
                  placeholder="WhatsApp number (optional)"
                  className="w-full px-3 py-2 text-sm bg-white border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
                <input
                  type="email"
                  value={personEmail}
                  onChange={(e) => setPersonEmail(e.target.value)}
                  placeholder="Email (optional)"
                  className="w-full px-3 py-2 text-sm bg-white border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>
              <button
                type="submit"
                disabled={addingPerson}
                className="w-full py-2 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {addingPerson ? 'Creating Gallery & Link...' : 'Create Person & Generate Link'}
              </button>
            </form>
          )}

          {data.people.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-zinc-900">No people added to this event</p>
              <p className="mt-1.5 text-xs text-zinc-500 max-w-xs mx-auto">
                Add each guest or family here, tag their photos on the left, and send them their
                personal WhatsApp link.
              </p>
              <button
                type="button"
                onClick={() => setShowAddPerson(true)}
                className="mt-4 px-4 py-2 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer"
              >
                Add First Person
              </button>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {data.people.map((person) => {
                const isTagging = activePersonId === person.id;
                const link = person.shareLink;
                const shareUrl = link ? buildPersonalShareUrl(link.token) : '';
                const waUrl = link
                  ? buildWhatsAppUrl({
                      personName: person.name,
                      eventTitle: data.event.title,
                      shareUrl,
                      phone: person.phone,
                    })
                  : '';

                return (
                  <div
                    key={person.id}
                    className={`p-5 transition-colors ${isTagging ? 'bg-zinc-50' : 'bg-white'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-zinc-950 truncate">
                            {person.name}
                          </h3>
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500 font-mono tabular-nums">
                          {person.assignedPhotoIds.length} photos
                          {person.phone ? ` · ${person.phone}` : ''}
                          {link ? ` · ${link.viewsCount} views · ${link.downloadsCount} downloads` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (isTagging) {
                            setActivePersonId(null);
                            if (photoFilter === 'active_person') setPhotoFilter('all');
                          } else {
                            setActivePersonId(person.id);
                          }
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isTagging
                            ? 'bg-zinc-950 text-white border-zinc-950'
                            : 'bg-white text-zinc-900 border-zinc-300 hover:border-zinc-950'
                        }`}
                      >
                        {isTagging ? 'Done Tagging' : 'Select Photos'}
                      </button>
                    </div>

                    {link && (
                      <div className="mt-4 pt-3 border-t border-zinc-100 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5">
                            {link.active ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                <span className="font-medium text-emerald-800">Active Link</span>
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5 text-zinc-500" />
                                <span className="font-medium text-zinc-600">Disabled</span>
                              </>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-zinc-500 truncate max-w-[190px]">
                            /s/{link.token}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyShareUrl(link.token, link.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-zinc-300 text-zinc-800 hover:border-zinc-950 transition-colors cursor-pointer"
                          >
                            {copiedId === link.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy Link
                              </>
                            )}
                          </button>

                          {link.active && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              WhatsApp
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => onOpenSharePreview(link.token)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-zinc-300 text-zinc-800 hover:border-zinc-950 transition-colors cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleLink(person)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 transition-colors cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            {link.active ? 'Disable' : 'Enable'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRegenerateLink(person)}
                            title="Generate fresh link token"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs text-zinc-500 hover:text-zinc-950 transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeletePersonId === person.id ? (
                            <div className="flex items-center gap-1 ml-auto">
                              <button
                                type="button"
                                onClick={() => handleDeletePerson(person.id)}
                                className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePersonId(null)}
                                className="px-1.5 py-1 text-[11px] text-zinc-500 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePersonId(person.id)}
                              title="Remove person"
                              className="p-1.5 text-zinc-400 hover:text-red-600 transition-colors ml-auto cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Lightbox Modal */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4 sm:p-8"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="flex items-center justify-between text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <p className="text-sm font-medium">{lightboxPhoto.originalName}</p>
              <p className="text-xs text-zinc-400 font-mono tabular-nums">
                {formatBytes(lightboxPhoto.sizeBytes)} · {lightboxPhoto.assignedPersonIds.length}{' '}
                people tagged
              </p>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={lightboxPhoto.downloadUrl}
                download={lightboxPhoto.originalName}
                className="px-3.5 py-2 text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors"
              >
                Download Original
              </a>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-2 text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Close lightbox"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 flex items-center justify-center my-4 min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.originalName}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[80vh] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
