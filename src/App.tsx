import { useCallback, useEffect, useState } from 'react';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AdminDashboard } from './components/AdminDashboard';
import { LandingPage } from './components/LandingPage';
import { PersonalGalleryPage } from './components/PersonalGalleryPage';
import type { AdminSession } from './types';

type RouteState =
  | { view: 'landing' }
  | { view: 'admin' }
  | { view: 'share'; token: string };

function parseLocationRoute(): RouteState {
  const path = window.location.pathname;
  const shareMatch = path.match(/^\/s\/([a-zA-Z0-9_-]+)/);
  if (shareMatch && shareMatch[1]) {
    return { view: 'share', token: shareMatch[1] };
  }
  if (path === '/admin' || path.startsWith('/admin/')) {
    return { view: 'admin' };
  }
  return { view: 'landing' };
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocationRoute());
  // Keep admin Bearer session strictly in memory
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);

  const navigateTo = useCallback((nextPath: string, nextRoute: RouteState) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseLocationRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (route.view === 'share') {
    return (
      <PersonalGalleryPage
        shareToken={route.token}
        hasAdminSession={Boolean(adminSession)}
        onBackToStudio={() => navigateTo('/admin', { view: 'admin' })}
        onGoHome={() => navigateTo('/', { view: 'landing' })}
      />
    );
  }

  if (route.view === 'admin') {
    if (!adminSession) {
      return (
        <AdminAuthModal
          onSuccess={(session) => setAdminSession(session)}
          onBack={() => navigateTo('/', { view: 'landing' })}
        />
      );
    }
    return (
      <AdminDashboard
        session={adminSession}
        onLogout={() => {
          setAdminSession(null);
          navigateTo('/', { view: 'landing' });
        }}
        onOpenSharePreview={(token) =>
          navigateTo(`/s/${encodeURIComponent(token)}`, { view: 'share', token })
        }
        onGoHome={() => navigateTo('/', { view: 'landing' })}
      />
    );
  }

  return (
    <LandingPage
      onOpenAdmin={() => navigateTo('/admin', { view: 'admin' })}
      onOpenShareToken={(token) =>
        navigateTo(`/s/${encodeURIComponent(token)}`, { view: 'share', token })
      }
    />
  );
}
