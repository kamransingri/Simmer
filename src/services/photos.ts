/**
 * The person's own photos of their recipes, kept in this browser's IndexedDB (localStorage is far too small for
 * pictures). Each photo is stored under its recipe's id. A browser that will not keep them just shows no photo.
 */
const DB_NAME = "mise-photos";
const STORE = "photos";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Every saved photo, by recipe id. Empty if there are none or the browser will not say. */
export async function loadPhotos(): Promise<Map<string, Blob>> {
  const photos = new Map<string, Blob>();
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve();
        if (cursor.value instanceof Blob) photos.set(String(cursor.key), cursor.value);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    // Without access to saved photos, recipes simply show their usual picture.
  }
  return photos;
}

/** Keeps the photo for the recipe. False when the browser would not store it (private mode or no room). */
export async function savePhoto(recipeId: string, photo: Blob): Promise<boolean> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).put(photo, recipeId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    return true;
  } catch {
    return false;
  }
}

export async function deletePhoto(recipeId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).delete(recipeId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } catch {
    // Nothing to remove if the browser keeps no photos.
  }
}
