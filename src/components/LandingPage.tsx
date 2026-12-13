import React, { useState } from 'react';
import { ArrowRight, Camera, Link2, MessageCircle, Download } from 'lucide-react';
import { motion } from 'motion/react';

interface LandingPageProps {
  onOpenAdmin: () => void;
  onOpenShareToken: (token: string) => void;
}

const EDITORIAL_GALLERY = [
  {
    src: '/src/assets/images/gallery_gala_portrait_1797153486793.jpg',
    title: 'Evening Gala Portraits',
    meta: 'Celebration · 18 Assigned Photos',
    aspect: 'aspect-[4/3]',
  },
  {
    src: '/src/assets/images/gallery_graduation_moment_1797153488306.jpg',
    title: 'University Commencement',
    meta: 'Graduation · 32 Assigned Photos',
    aspect: 'aspect-[4/3]',
  },
  {
    src: '/src/assets/images/gallery_reception_dance_1797153487946.jpg',
    title: 'Reception After Dark',
    meta: 'Wedding · 24 Assigned Photos',
    aspect: 'aspect-[4/3]',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenAdmin, onOpenShareToken }) => {
  const [tokenInput, setTokenInput] = useState('');
  const [tokenError, setTokenError] = useState('');

  const handleOpenLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = tokenInput.trim();
    if (!raw) {
      setTokenError('Paste your personal gallery link or code.');
      return;
    }
    setTokenError('');
    // Accept either a full URL (/s/token) or bare token
    const match = raw.match(/\/s\/([a-zA-Z0-9_-]+)/);
    const extracted = match ? match[1] : raw.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!extracted) {
      setTokenError('Enter a valid gallery link or token.');
      return;
    }
    onOpenShareToken(extracted);
  };

  return (
    <div className="min-h-screen bg-white text-zinc-950 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-2xl font-semibold tracking-tight text-zinc-950 whitespace-nowrap shrink-0"
          >
            PHOTO LINK
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600">
            <a
              href="#workflow"
              className="hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#collections"
              className="hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0"
            >
              Galleries
            </a>
            <a
              href="#guest-access"
              className="hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0"
            >
              Guest Access
            </a>
            <a
              href="#privacy"
              className="hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-4 py-2 text-xs font-semibold tracking-wide bg-zinc-950 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Studio Login
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Split-Screen Editorial Hero */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-14 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 flex flex-col justify-between py-2"
            >
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-zinc-500 mb-4">
                  Event Photography Delivery
                </p>
                <h1 className="font-display text-5xl sm:text-6xl font-semibold tracking-tight text-zinc-950 leading-[1.04]">
                  Every guest receives only their own moments.
                </h1>
                <p className="mt-6 text-base text-zinc-600 leading-relaxed max-w-md">
                  Upload full event shoots, curate private galleries for each guest, and send
                  personal download links straight through WhatsApp. No guest accounts required.
                </p>
              </div>

              <div className="mt-10 pt-8 border-t border-zinc-200 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Studio Dashboard
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#guest-access"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium border border-zinc-300 text-zinc-900 hover:border-zinc-950 transition-colors whitespace-nowrap shrink-0"
                >
                  Open a Personal Link
                </a>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 relative min-h-[340px] lg:min-h-[480px] bg-zinc-100 overflow-hidden border border-zinc-200"
            >
              <img
                src="/src/assets/images/hero_wedding_bw_1797153487602.jpg"
                alt="Couple walking beneath stone archways in black and white wedding photography"
                referrerPolicy="no-referrer"
                className="w-full h-full lg:h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-6">
                <p className="text-xs text-zinc-200 font-medium">
                  Sterling &amp; Mercer Wedding · Edinburgh · Private Guest Delivery
                </p>
              </div>
            </motion.div>
          </div>

          {/* 4-Column Workflow Strip below the split */}
          <div
            id="workflow"
            className="mt-14 pt-10 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8"
          >
            <div>
              <div className="flex items-center gap-2.5 text-zinc-950 font-semibold text-sm mb-2">
                <Camera className="w-4 h-4 text-zinc-700" />
                <span>01. Batch Upload</span>
              </div>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Import dozens of high-resolution event photos into dedicated wedding, gala, or
                graduation folders.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2.5 text-zinc-950 font-semibold text-sm mb-2">
                <Link2 className="w-4 h-4 text-zinc-700" />
                <span>02. Assign &amp; Link</span>
              </div>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Tag photos to each guest and automatically generate a unique, revocable private
                gallery link.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2.5 text-zinc-950 font-semibold text-sm mb-2">
                <MessageCircle className="w-4 h-4 text-zinc-700" />
                <span>03. WhatsApp Dispatch</span>
              </div>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Send each person their ready-made personal gallery message directly on WhatsApp in
                one tap.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2.5 text-zinc-950 font-semibold text-sm mb-2">
                <Download className="w-4 h-4 text-zinc-700" />
                <span>04. Instant Download</span>
              </div>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Guests open their personal gallery with zero login friction and download single shots
                or a complete ZIP.
              </p>
            </div>
          </div>
        </section>

        {/* Monochrome Editorial Showcase */}
        <section id="collections" className="bg-zinc-950 text-white py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-zinc-400 mb-3">
                  Curated Delivery
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                  Built for weddings, graduations, and private celebrations.
                </h2>
              </div>
              <p className="text-sm text-zinc-400 max-w-sm">
                Every personal gallery presents photographs cleanly at full contrast without watermarks
                or cluttered menus.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {EDITORIAL_GALLERY.map((item) => (
                <article key={item.title} className="group">
                  <div className={`${item.aspect} bg-zinc-900 border border-zinc-800 overflow-hidden`}>
                    <img
                      src={item.src}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="mt-4 flex items-baseline justify-between gap-4">
                    <h3 className="font-display text-xl font-medium text-white">{item.title}</h3>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400 font-mono tabular-nums">{item.meta}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Guest Personal Link Lookup */}
        <section id="guest-access" className="max-w-7xl mx-auto px-6 py-20 border-b border-zinc-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6">
              <p className="text-xs font-medium tracking-widest uppercase text-zinc-500 mb-3">
                For Event Guests
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950">
                Received a personal photo link?
              </h2>
              <p className="mt-4 text-sm text-zinc-600 leading-relaxed max-w-lg">
                Paste the personal link or token sent by your photographer below to open your private
                event gallery immediately.
              </p>
            </div>

            <div className="lg:col-span-6">
              <form
                onSubmit={handleOpenLink}
                className="border border-zinc-200 bg-zinc-50 p-6 space-y-4"
              >
                <label htmlFor="guest-link-input" className="block text-xs font-semibold text-zinc-700">
                  Personal Gallery Link or Code
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    id="guest-link-input"
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="e.g. https://.../s/a8f9k2 or a8f9k2"
                    className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-zinc-300 text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-sm font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    View Gallery
                  </button>
                </div>
                {tokenError && <p className="text-xs text-red-700">{tokenError}</p>}
              </form>
            </div>
          </div>
        </section>

        {/* Privacy & Link Control */}
        <section id="privacy" className="max-w-7xl mx-auto px-6 py-16">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="border-t border-zinc-200 pt-5">
              <h3 className="text-sm font-semibold text-zinc-950">Scoped Access Only</h3>
              <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
                Each token unlocks strictly the photographs assigned to that individual guest—never
                the full event archive.
              </p>
            </div>
            <div className="border-t border-zinc-200 pt-5">
              <h3 className="text-sm font-semibold text-zinc-950">Instant Link Revocation</h3>
              <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
                Photographers can disable, re-enable, or regenerate any personal link at any moment
                from the studio dashboard.
              </p>
            </div>
            <div className="border-t border-zinc-200 pt-5">
              <h3 className="text-sm font-semibold text-zinc-950">Original Quality Archives</h3>
              <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
                Guests download crisp original image files one by one or bundled together in a
                single ZIP archive.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <span className="font-medium text-zinc-900">PHOTO LINK</span>
          <span>Private Event Photography Delivery System</span>
        </div>
      </footer>
    </div>
  );
};
