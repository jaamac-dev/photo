import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderArchive,
  Lock,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { fetchPersonalGallery, formatBytes, formatDateShort } from '../api';
import type { PersonalGalleryData } from '../types';

interface PersonalGalleryPageProps {
  shareToken: string;
  hasAdminSession: boolean;
  onBackToStudio: () => void;
  onGoHome: () => void;
}

export const PersonalGalleryPage: React.FC<PersonalGalleryPageProps> = ({
  shareToken,
  hasAdminSession,
  onBackToStudio,
  onGoHome,
}) => {
  const [data, setData] = useState<PersonalGalleryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchPersonalGallery(shareToken)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to open gallery.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareToken]);

  useEffect(() => {
    if (lightboxIndex === null || !data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % data.photos.length,
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + data.photos.length) % data.photos.length,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, data]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-zinc-950">
        <header className="border-b border-zinc-200 px-6 h-16 flex items-center justify-between max-w-7xl mx-auto">
          <span className="font-display text-2xl font-semibold">PHOTO LINK</span>
        </header>
        <div className="max-w-7xl mx-auto px-6 py-16 space-y-6">
          <div className="h-10 w-72 bg-zinc-100 animate-pulse" />
          <div className="h-5 w-96 bg-zinc-100 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pt-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="aspect-[4/3] bg-zinc-100 animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-zinc-50 text-zinc-950 flex flex-col justify-between p-6">
        <header className="max-w-7xl w-full mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-2xl font-semibold text-zinc-950 cursor-pointer"
          >
            PHOTO LINK
          </button>
          {hasAdminSession && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 hover:text-zinc-950 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Return to Studio
            </button>
          )}
        </header>

        <div className="max-w-md w-full mx-auto bg-white border border-zinc-200 p-10 text-center space-y-4">
          <div className="w-10 h-10 mx-auto border border-zinc-300 flex items-center justify-center">
            <Lock className="w-4 h-4 text-zinc-700" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-zinc-950">
            Gallery Unavailable
          </h1>
          <p className="text-sm text-zinc-600 leading-relaxed">
            {error || 'This personal photo link has been disabled or does not exist.'}
          </p>
          <button
            type="button"
            onClick={hasAdminSession ? onBackToStudio : onGoHome}
            className="mt-2 px-5 py-2.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {hasAdminSession ? 'Return to Studio' : 'Go to PHOTO LINK'}
          </button>
        </div>

        <div className="text-center text-xs text-zinc-400">
          PHOTO LINK · Private Event Gallery
        </div>
      </div>
    );
  }

  const activePhoto = lightboxIndex !== null ? data.photos[lightboxIndex] : null;

  return (
    <div className="min-h-screen bg-white text-zinc-950 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onGoHome}
              className="font-display text-2xl font-semibold tracking-tight text-zinc-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              PHOTO LINK
            </button>
            {hasAdminSession && (
              <button
                type="button"
                onClick={onBackToStudio}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-zinc-950 border-l border-zinc-200 pl-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Studio
              </button>
            )}
          </div>

          {data.photos.length > 0 && (
            <a
              href={data.downloadAllUrl}
              download
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="w-4 h-4" />
              Download All ({data.photoCount})
            </a>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-16">
        {/* Personal Gallery Title Block */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="pb-10 border-b border-zinc-200 flex flex-col md:flex-row md:items-end justify-between gap-6"
        >
          <div>
            <p className="text-xs font-mono text-zinc-500">
              {data.studioName} · {data.eventType} · {formatDateShort(data.eventDate)}
              {data.eventLocation ? ` · ${data.eventLocation}` : ''}
            </p>
            <h1 className="mt-2 font-display text-4xl sm:text-5xl font-semibold tracking-tight text-zinc-950">
              {data.personName}
            </h1>
            <p className="mt-3 text-sm text-zinc-600 font-mono tabular-nums">
              {data.eventTitle} · {data.photoCount} personal{' '}
              {data.photoCount === 1 ? 'photograph' : 'photographs'}
            </p>
          </div>

          {data.photos.length > 0 && (
            <a
              href={data.downloadAllUrl}
              download
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="w-4 h-4" />
              Download All Photos (.zip)
            </a>
          )}
        </motion.div>

        {/* Photo Grid */}
        {data.photos.length === 0 ? (
          <div className="py-20 text-center border border-zinc-200 mt-10 bg-zinc-50">
            <h2 className="font-display text-2xl text-zinc-900">
              Photos are being prepared
            </h2>
            <p className="mt-2 text-sm text-zinc-600 max-w-md mx-auto">
              Your photographer has created your personal gallery link and will assign your event
              photographs shortly.
            </p>
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.photos.map((photo, index) => (
              <motion.article
                key={photo.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.28,
                  delay: Math.min(index * 0.03, 0.25),
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group border border-zinc-200 bg-white hover:border-zinc-950 transition-colors"
              >
                <div
                  onClick={() => setLightboxIndex(index)}
                  className="aspect-[4/3] bg-zinc-100 overflow-hidden cursor-pointer relative"
                >
                  <img
                    src={photo.url}
                    alt={`${data.personName} — ${photo.originalName}`}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3 border-t border-zinc-100">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-900 truncate">
                      {photo.originalName}
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                      {formatBytes(photo.sizeBytes)}
                    </p>
                  </div>

                  <a
                    href={photo.downloadUrl}
                    download={photo.originalName}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-zinc-300 text-zinc-900 hover:bg-zinc-950 hover:text-white hover:border-zinc-950 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                </div>
              </motion.article>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-zinc-200 py-8 mt-12">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <span>{data.studioName}</span>
          <span>Delivered privately with PHOTO LINK</span>
        </div>
      </footer>

      {/* Fullscreen Lightbox */}
      {activePhoto && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4 sm:p-8"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="flex items-center justify-between gap-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{activePhoto.originalName}</p>
              <p className="text-xs text-zinc-400 font-mono tabular-nums">
                {String(lightboxIndex + 1).padStart(2, '0')} /{' '}
                {String(data.photos.length).padStart(2, '0')} · {formatBytes(activePhoto.sizeBytes)}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <a
                href={activePhoto.downloadUrl}
                download={activePhoto.originalName}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="p-2 text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Close lightbox"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 flex items-center justify-between gap-4 my-4 min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                setLightboxIndex((lightboxIndex - 1 + data.photos.length) % data.photos.length)
              }
              className="p-2.5 text-zinc-300 hover:text-white bg-white/5 hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="Previous photo"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <div className="flex-1 flex items-center justify-center min-w-0 h-full">
              <img
                src={activePhoto.url}
                alt={activePhoto.originalName}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[78vh] object-contain"
              />
            </div>

            <button
              type="button"
              onClick={() => setLightboxIndex((lightboxIndex + 1) % data.photos.length)}
              className="p-2.5 text-zinc-300 hover:text-white bg-white/5 hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="Next photo"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
