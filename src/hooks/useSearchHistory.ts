import { useCallback } from "react";

export interface SearchEntry {
  id: string;
  clothType: string;
  colorName: string;
  colorHex: string;
  timestamp: number;
}

const STORAGE_KEY = "shadematch_search_history";

export function getSearchHistory(): SearchEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as SearchEntry[];
  } catch {
    return [];
  }
}

export function addSearchEntry(entry: Omit<SearchEntry, "id" | "timestamp">) {
  try {
    const current = getSearchHistory();
    const newEntry: SearchEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      timestamp: Date.now(),
      ...entry,
    };
    const next = [newEntry, ...current].slice(0, 200); // cap to last 200
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return newEntry;
  } catch {
    return null as any;
  }
}

export function clearSearchHistory() {
  localStorage.removeItem(STORAGE_KEY);
}

export function useSearchHistory() {
  const add = useCallback((e: Omit<SearchEntry, "id" | "timestamp">) => addSearchEntry(e), []);
  const list = getSearchHistory();
  const clear = useCallback(() => clearSearchHistory(), []);
  return { add, list, clear };
}

export default useSearchHistory;
