import type { CatalogItem } from './types';

const DB_NAME = 'mdt_quotation_manager_v1';
const DB_VERSION = 1;
const STORE_IMAGES = 'item_images';
const STORE_CATALOG = 'catalog_cache';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        db.createObjectStore(STORE_IMAGES);
      }
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export function normalizeImageKey(code: string): string {
  return String(code || '').trim().toUpperCase();
}

export async function saveItemImage(itemCode: string, dataUrl: string): Promise<void> {
  const key = normalizeImageKey(itemCode);
  if (!key || !dataUrl) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, 'readwrite');
    tx.objectStore(STORE_IMAGES).put(dataUrl, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveItemImagesBatch(entries: Array<{ code: string; dataUrl: string }>): Promise<void> {
  if (entries.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, 'readwrite');
    const store = tx.objectStore(STORE_IMAGES);
    for (const entry of entries) {
      const key = normalizeImageKey(entry.code);
      if (key && entry.dataUrl) {
        store.put(entry.dataUrl, key);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getItemImage(itemCode: string): Promise<string | null> {
  const key = normalizeImageKey(itemCode);
  if (!key) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, 'readonly');
    const req = tx.objectStore(STORE_IMAGES).get(key);
    req.onsuccess = () => resolve((req.result as string | undefined) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteItemImage(itemCode: string): Promise<void> {
  const key = normalizeImageKey(itemCode);
  if (!key) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, 'readwrite');
    tx.objectStore(STORE_IMAGES).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllImageKeys(): Promise<Set<string>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_IMAGES, 'readonly');
    const req = tx.objectStore(STORE_IMAGES).getAllKeys();
    req.onsuccess = () => {
      const keys = (req.result as string[]) || [];
      resolve(new Set(keys.map((k) => String(k).toUpperCase())));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function loadImageMapForCodes(codes: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(codes.map(normalizeImageKey).filter(Boolean)));
  if (unique.length === 0) return {};
  const db = await openDb();
  return new Promise((resolve) => {
    const result: Record<string, string> = {};
    const tx = db.transaction(STORE_IMAGES, 'readonly');
    const store = tx.objectStore(STORE_IMAGES);
    for (const code of unique) {
      const req = store.get(code);
      req.onsuccess = () => {
        if (typeof req.result === 'string' && req.result) {
          result[code] = req.result;
        }
      };
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => resolve(result);
  });
}

export interface CachedCatalogPayload {
  ownerId: string;
  version: number;
  items: CatalogItem[];
  savedAt: number;
}

export async function saveCatalogCache(payload: CachedCatalogPayload): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, 'readwrite');
    tx.objectStore(STORE_CATALOG).put(payload, payload.ownerId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCatalogCache(ownerId: string): Promise<CachedCatalogPayload | null> {
  if (!ownerId) return null;
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_CATALOG, 'readonly');
    const req = tx.objectStore(STORE_CATALOG).get(ownerId);
    req.onsuccess = () => resolve((req.result as CachedCatalogPayload | undefined) || null);
    req.onerror = () => resolve(null);
  });
}

export async function clearCatalogCache(ownerId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, 'readwrite');
    tx.objectStore(STORE_CATALOG).delete(ownerId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Resize an image Blob/File to a crisp compressed data URL */
export async function compressImageBlob(
  blob: Blob,
  options: {
    maxDim: number;
    quality?: number;
    format?: 'image/jpeg' | 'image/png' | 'image/webp';
    fillWhite?: boolean;
  }
): Promise<string> {
  const { maxDim, quality = 0.78, format = 'image/jpeg', fillWhite = true } = options;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image file'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width || 1;
    const srcH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    if (fillWhite && format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dstW, dstH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, dstW, dstH);

    return canvas.toDataURL(format, quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Ensure a data URL or same-origin URL can be embedded cleanly into jsPDF */
export async function urlToDataUrl(src: string, maxDim = 900, quality = 0.82): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:image/')) {
    return src;
  }
  try {
    const resp = await fetch(src);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await compressImageBlob(blob, {
      maxDim,
      quality,
      format: 'image/jpeg',
      fillWhite: true,
    });
  } catch {
    return null;
  }
}

/** Compress a brand image/logo until it fits safely under Firestore size bounds */
export async function compressForFirestore(
  file: File,
  kind: 'sellerLogo' | 'jaquarLogo' | 'coverImage'
): Promise<string> {
  if (kind === 'coverImage') {
    let quality = 0.8;
    let maxDim = 1280;
    let result = await compressImageBlob(file, { maxDim, quality, format: 'image/jpeg', fillWhite: true });
    while (result.length > 480000 && quality > 0.45) {
      quality -= 0.1;
      maxDim = Math.round(maxDim * 0.88);
      result = await compressImageBlob(file, { maxDim, quality, format: 'image/jpeg', fillWhite: true });
    }
    return result;
  }

  // Logos preserve transparency if PNG/WebP and small, else JPEG fallback
  const isTransparentFriendly = file.type === 'image/png' || file.type === 'image/webp';
  let result = await compressImageBlob(file, {
    maxDim: 480,
    quality: 0.88,
    format: isTransparentFriendly ? 'image/png' : 'image/jpeg',
    fillWhite: !isTransparentFriendly,
  });
  if (result.length > 350000) {
    result = await compressImageBlob(file, {
      maxDim: 360,
      quality: 0.8,
      format: 'image/jpeg',
      fillWhite: true,
    });
  }
  return result;
}
