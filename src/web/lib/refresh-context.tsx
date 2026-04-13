import { createContext, useContext, useState, useEffect } from "react";

const STORAGE_KEY = "politikos_refresh_interval";
const DEFAULT_INTERVAL = 30 * 60 * 1000; // 30 min

interface RefreshContextValue {
  refreshInterval: number;
  setRefreshInterval: (n: number) => void;
}

const RefreshContext = createContext<RefreshContextValue>({
  refreshInterval: DEFAULT_INTERVAL,
  setRefreshInterval: () => {},
});

export function RefreshProvider({ children }: { children: React.ReactNode }) {
  const [refreshInterval, setRefreshIntervalState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) return Number(saved);
    } catch {}
    return DEFAULT_INTERVAL;
  });

  const setRefreshInterval = (n: number) => {
    setRefreshIntervalState(n);
    try {
      localStorage.setItem(STORAGE_KEY, String(n));
    } catch {}
  };

  // Sync to storage whenever it changes (extra safety)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(refreshInterval));
    } catch {}
  }, [refreshInterval]);

  return (
    <RefreshContext.Provider value={{ refreshInterval, setRefreshInterval }}>
      {children}
    </RefreshContext.Provider>
  );
}

export function useRefreshInterval() {
  return useContext(RefreshContext);
}
