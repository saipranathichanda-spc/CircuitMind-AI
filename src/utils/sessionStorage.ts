import type {
  SavedSession,
  UploadedFilePayload,
  UploadedImagePayload,
} from "../types/diagnostics";

const SESSIONS_STORAGE_KEY = "circuitmind_sessions_v1";
const DB_NAME = "circuitmind_assets_db";
const DB_STORE = "session_assets";
const MAX_STORED_SESSIONS = 25;

export interface SessionAssetBundle {
  datasheets: UploadedFilePayload[];
  breadboardImage: UploadedImagePayload | null;
  secondaryBreadboardImage?: UploadedImagePayload | null;
}

export function loadSavedSessions(): SavedSession[] {
  try {
    const raw = window.localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedSession[]) : [];
  } catch {
    return [];
  }
}

export function persistSavedSessions(sessions: SavedSession[]): void {
  const trimmed = sessions.slice(0, MAX_STORED_SESSIONS);
  try {
    window.localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // If localStorage quota is tight, strip thumbnails from older sessions first
    try {
      const compact = trimmed.map((s, idx) =>
        idx > 3
          ? {
              ...s,
              breadboardThumbnail: "",
              secondaryBreadboardThumbnail: "",
              chatTurns: s.chatTurns.map((t) => ({
                ...t,
                imagePreviewUrl: undefined,
              })),
            }
          : s
      );
      window.localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore if storage is disabled
    }
  }
}

export function createImageThumbnail(
  dataUrl: string,
  maxWidth = 320,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve("");
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch {
        resolve("");
      }
    };
    img.onerror = () => resolve("");
    img.src = dataUrl;
  });
}

function openAssetDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSessionAssets(
  sessionId: string,
  bundle: SessionAssetBundle
): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(bundle, sessionId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadSessionAssets(
  sessionId: string
): Promise<SessionAssetBundle | null> {
  const db = await openAssetDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, "readonly");
      const req = tx.objectStore(DB_STORE).get(sessionId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as SessionAssetBundle | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteSessionAssets(sessionId: string): Promise<void> {
  const db = await openAssetDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(sessionId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
