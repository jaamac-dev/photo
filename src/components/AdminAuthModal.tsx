import React, { useEffect, useState } from 'react';
import { ArrowLeft, Lock, ShieldCheck } from 'lucide-react';
import { fetchAuthStatus, loginAdmin, setupStudioAdmin } from '../api';
import type { AdminSession, AuthStatus } from '../types';

interface AdminAuthModalProps {
  onSuccess: (session: AdminSession) => void;
  onBack: () => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({ onSuccess, onBack }) => {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Setup state
  const [studioName, setStudioName] = useState('PHOTO LINK Studio');
  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((data) => {
        if (active) {
          setStatus(data);
          if (data.studioName) setStudioName(data.studioName);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to reach server.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const session = await loginAdmin(password);
      onSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Studio password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await setupStudioAdmin({
        studioName: studioName.trim() || 'PHOTO LINK Studio',
        adminEmail: adminEmail.trim(),
        password,
      });
      onSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col justify-between p-6">
      <div className="max-w-7xl w-full mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-950 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to PHOTO LINK
        </button>
      </div>

      <div className="max-w-md w-full mx-auto bg-white border border-zinc-200 p-8 sm:p-10">
        {loading ? (
          <div className="space-y-4">
            <div className="h-6 w-36 bg-zinc-100 animate-pulse" />
            <div className="h-4 w-56 bg-zinc-100 animate-pulse" />
            <div className="h-10 w-full bg-zinc-100 animate-pulse mt-6" />
          </div>
        ) : status && !status.configured ? (
          <form onSubmit={handleSetup} className="space-y-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-zinc-500 mb-2">
                <ShieldCheck className="w-4 h-4 text-zinc-900" />
                <span>First-Run Studio Setup</span>
              </div>
              <h1 className="font-display text-3xl font-semibold text-zinc-950">
                Claim Photographer Access
              </h1>
              <p className="mt-2 text-sm text-zinc-600">
                Create your studio admin password once to secure event uploads and personal sharing
                links.
              </p>
            </div>

            <div>
              <label htmlFor="setup-studio" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Studio Name
              </label>
              <input
                id="setup-studio"
                type="text"
                required
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 bg-white text-zinc-950 focus:outline-none focus:border-zinc-950"
              />
            </div>

            <div>
              <label htmlFor="setup-email" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Photographer Email (Optional)
              </label>
              <input
                id="setup-email"
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="studio@example.com"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 bg-white text-zinc-950 focus:outline-none focus:border-zinc-950"
              />
            </div>

            <div>
              <label htmlFor="setup-pass" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Admin Password (min 6 characters)
              </label>
              <input
                id="setup-pass"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter a strong studio password"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 bg-white text-zinc-950 focus:outline-none focus:border-zinc-950"
              />
            </div>

            <div>
              <label htmlFor="setup-confirm" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Confirm Password
              </label>
              <input
                id="setup-confirm"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter studio password"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 bg-white text-zinc-950 focus:outline-none focus:border-zinc-950"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Securing Studio...' : 'Create Studio Admin & Enter'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-zinc-500 mb-2">
                <Lock className="w-4 h-4 text-zinc-900" />
                <span>Studio Portal</span>
              </div>
              <h1 className="font-display text-3xl font-semibold text-zinc-950">
                {status?.studioName || 'PHOTO LINK Studio'}
              </h1>
              <p className="mt-2 text-sm text-zinc-600">
                Sign in with your studio password to manage events, upload photos, and share guest
                links.
              </p>
            </div>

            <div>
              <label htmlFor="login-pass" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                Studio Password
              </label>
              <input
                id="login-pass"
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter studio password"
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 bg-white text-zinc-950 focus:outline-none focus:border-zinc-950"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Signing In...' : 'Sign In to Dashboard'}
            </button>
          </form>
        )}
      </div>

      <div className="text-center text-xs text-zinc-400">
        PHOTO LINK · Photographer Administration
      </div>
    </div>
  );
};
