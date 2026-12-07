import { StoreState } from '../types';

const DB_NAME = 'bin_saeed_plastic_erp_v1';
const STORE_NAME = 'app_state';
const RECORD_KEY = 'main_store';
const LS_FALLBACK_KEY = 'bin_saeed_plastic_erp_fallback_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open error'));
  });
}

export async function loadStoreState(): Promise<StoreState | null> {
  try {
    const db = await openDatabase();
    const result = await new Promise<StoreState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => resolve((req.result as StoreState | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (result) {
      return result;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      return JSON.parse(raw) as StoreState;
    }
  } catch {
    // Ignore parse error
  }
  return null;
}

export async function saveStoreState(state: StoreState): Promise<void> {
  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Ignore localStorage quota exceeded
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // localStorage fallback already persisted
  }
}

const ROLLBACK_KEY = 'last_import_rollback_snapshot';
const LS_ROLLBACK_KEY = 'bin_saeed_import_rollback_v1';

export interface RollbackSnapshot {
  savedAt: string;
  sourceFileName: string;
  previousState: StoreState;
}

export async function saveRollbackSnapshot(snapshot: RollbackSnapshot): Promise<void> {
  try {
    window.localStorage.setItem(LS_ROLLBACK_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(snapshot, ROLLBACK_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback already saved
  }
}

export async function loadRollbackSnapshot(): Promise<RollbackSnapshot | null> {
  try {
    const db = await openDatabase();
    const res = await new Promise<RollbackSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ROLLBACK_KEY);
      req.onsuccess = () => resolve((req.result as RollbackSnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (res) return res;
  } catch {
    // Fallback below
  }

  try {
    const raw = window.localStorage.getItem(LS_ROLLBACK_KEY);
    if (raw) return JSON.parse(raw) as RollbackSnapshot;
  } catch {
    // Ignore
  }
  return null;
}

export async function clearRollbackSnapshot(): Promise<void> {
  try {
    window.localStorage.removeItem(LS_ROLLBACK_KEY);
  } catch {
    // Ignore
  }
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(ROLLBACK_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore
  }
}

