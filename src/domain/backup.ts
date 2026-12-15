import { DATA_VERSION, loadData, STORAGE_KEY } from "./state";
import type { AppData } from "./types";

/** Written into every backup, so a file that isn't one is recognised before anything is replaced. */
const BACKUP_FORMAT = "simmer-backup";
const BACKUP_VERSION = 1;

/** A person's own photo in a backup: the recipe id (or the profile's) it belongs to, and the picture as a data URL. */
export interface BackupPhoto {
  id: string;
  dataUrl: string;
}

export interface Backup {
  /** When the backup was made, as an ISO time. */
  savedAt: string;
  data: AppData;
  photos: BackupPhoto[];
}

/** The backup file's name for a day: "simmer-backup-2026-11-14.json". */
export const backupFileName = (day: string): string => `simmer-backup-${day}.json`;

/** Everything the person has, as the text of a backup file. */
export function makeBackup(data: AppData, photos: BackupPhoto[], now: Date): string {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    backupVersion: BACKUP_VERSION,
    savedAt: now.toISOString(),
    dataVersion: DATA_VERSION,
    data,
    photos,
  });
}

const NOT_A_BACKUP = "That file isn't a Simmer backup. Choose a file named like simmer-backup-2026-11-14.json.";

/**
 * Reads a backup file, or says why it can't be used. The data goes through the same checks and upgrades as data
 * saved in the browser, so a backup from an older version of Simmer still restores, and damaged parts are dropped.
 */
export function readBackup(text: string): Backup | { problem: string } {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text);
  } catch {
    return { problem: NOT_A_BACKUP };
  }
  if (typeof file !== "object" || file === null || file.format !== BACKUP_FORMAT) return { problem: NOT_A_BACKUP };
  if (typeof file.backupVersion !== "number" || file.backupVersion > BACKUP_VERSION) {
    return { problem: "That backup was made by a newer version of Simmer. Reload the page to update, then try again." };
  }
  const saved = file.data as Record<string, unknown> | null;
  if (typeof saved !== "object" || saved === null || !Array.isArray(saved.recipes)) {
    return { problem: "That backup is damaged, so nothing was changed." };
  }
  const stored = JSON.stringify({ ...saved, version: file.dataVersion });
  const data = loadData({ getItem: (key) => (key === STORAGE_KEY ? stored : null) });
  const photos = (Array.isArray(file.photos) ? file.photos : []).filter(
    (photo): photo is BackupPhoto =>
      typeof photo?.id === "string" && typeof photo?.dataUrl === "string" && photo.dataUrl.startsWith("data:image/"),
  );
  return { savedAt: typeof file.savedAt === "string" ? file.savedAt : "", data, photos };
}

const count = (amount: number, one: string, many = `${one}s`) => `${amount} ${amount === 1 ? one : many}`;

/** What some data holds, in words: "12 recipes, 3 folders, 20 pantry items, …", or "nothing saved yet". */
export function dataSummary(data: AppData, photos = 0): string {
  const parts = [
    data.recipes.length ? count(data.recipes.length, "recipe") : "",
    data.folders.length ? count(data.folders.length, "folder") : "",
    data.pantry.items.length ? count(data.pantry.items.length, "pantry item") : "",
    data.shopping.length ? `${data.shopping.length} on the shopping list` : "",
    data.log.length ? count(data.log.length, "meal logged", "meals logged") : "",
    data.plans.length ? count(data.plans.length, "planned meal") : "",
    data.usualFoods.length ? count(data.usualFoods.length, "usual food") : "",
    data.leftovers.length ? count(data.leftovers.length, "leftover") : "",
    photos ? count(photos, "photo") : "",
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "nothing saved yet";
}
