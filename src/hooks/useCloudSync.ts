import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';

/**
 * Syncs a data blob to the Hafezon server for logged-in users, localStorage for guests.
 * On first login, existing localStorage data is migrated to the server automatically.
 */
export function useCloudSync<T>(feature: string, localKey: string) {
  const { user } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const userRef = useRef(user);
  userRef.current = user;

  const readLocal = (): T | null => {
    const raw = localStorage.getItem(localKey);
    if (!raw) return null;
    try { return JSON.parse(raw) as T; } catch { return null; }
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (user) {
        try {
          const { data: remote } = await api<{ data: T | null }>(`/data/${feature}`);
          if (cancelled) return;
          if (remote) {
            // The server is authoritative when logged in
            setData(remote);
            localStorage.setItem(localKey, JSON.stringify(remote));
          } else {
            // No server data yet — migrate whatever's in localStorage
            const local = readLocal();
            setData(local);
            if (local) api(`/data/${feature}`, { method: 'PUT', body: { data: local } }).catch(() => {});
          }
        } catch {
          // Offline or server down: keep working from the local copy
          if (!cancelled) setData(readLocal());
        }
      } else {
        setData(readLocal());
      }
      if (!cancelled) setIsLoaded(true);
    }

    setIsLoaded(false);
    load();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, feature, localKey]);

  const save = useCallback((newData: T) => {
    setData(newData);
    localStorage.setItem(localKey, JSON.stringify(newData));
    if (userRef.current) {
      api(`/data/${feature}`, { method: 'PUT', body: { data: newData } }).catch(() => {});
    }
  }, [feature, localKey]);

  const clear = useCallback(() => {
    setData(null);
    localStorage.removeItem(localKey);
    if (userRef.current) {
      api(`/data/${feature}`, { method: 'DELETE' }).catch(() => {});
    }
  }, [feature, localKey]);

  return { data, isLoaded, save, clear };
}
