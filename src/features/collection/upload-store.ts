// No signed URLs, cookies or guest credentials are written to IndexedDB.
// File blobs are bounded and removed after success, discard, or 24-hour expiry.
export type StoredUpload = {
  key: string;
  scope: string;
  file: File;
  expires: number;
};
const LIMIT = 200 * 1024 * 1024;
async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("albumo-upload-recovery", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("files", { keyPath: "key" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("Upload recovery storage is busy."));
  });
}
async function transaction<T>(
  work: (store: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    let value: T;
    tx.oncomplete = () => {
      db.close();
      resolve(value);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("Could not save upload recovery."));
    };
    work(tx.objectStore("files"), (v) => {
      value = v;
    });
  });
}
export async function loadUploads(scope: string) {
  return transaction<StoredUpload[]>((store, done) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const rows = request.result as StoredUpload[];
      for (const row of rows)
        if (row.expires <= Date.now()) store.delete(row.key);
      done(
        rows.filter((row) => row.scope === scope && row.expires > Date.now()),
      );
    };
  });
}
export async function saveUploads(rows: StoredUpload[]) {
  return transaction<boolean>((store, done) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const existing = (request.result as StoredUpload[]).filter(
        (row) => row.expires > Date.now(),
      );
      const size =
        existing.reduce((n, r) => n + r.file.size, 0) +
        rows.reduce((n, r) => n + r.file.size, 0);
      for (const row of request.result as StoredUpload[])
        if (row.expires <= Date.now()) store.delete(row.key);
      if (size > LIMIT || existing.length + rows.length > 100) {
        done(false);
        return;
      }
      for (const row of rows) store.put(row);
      done(true);
    };
  });
}
export async function removeUploads(keys: string[]) {
  return transaction<void>((store, done) => {
    for (const key of keys) store.delete(key);
    done(undefined);
  });
}
export async function uploadScope(
  projectId: string | undefined,
  userId: string | undefined,
  token: string | undefined,
) {
  if (!token) return userId && projectId ? `owner:${userId}:${projectId}` : "";
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return `guest:${Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("")}`;
}
