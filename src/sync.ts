/** One round of bringing this device and the account to the same data. When rounds happen is decided in account.ts. */
import { mergeData, mergeFields, same } from "./domain/merge";
import { DATA_VERSION, emptyData, readStored } from "./domain/state";
import type { AppData } from "./domain/types";
import type { Agreed } from "./services/agreed";
import type { Cloud, CloudBox } from "./services/cloud";

/** This device's side of a sync. */
export interface Device {
  getData(): AppData;
  /** Makes `next` this device's data. False when the browser would not keep it. */
  adopt(next: AppData): boolean;
  /** When something was last changed here, in milliseconds. */
  changedAt(): number;
  /** Each photo's fingerprint, by recipe id. */
  photos(): Promise<Record<string, string>>;
  photo(id: string): Promise<Blob | null>;
  /** Keeps and shows a photo from the account. False when the browser would not keep it. */
  addPhoto(id: string, photo: Blob): Promise<boolean>;
  removePhoto(id: string): Promise<void>;
}

/** The account was saved by a newer Simmer than this page, which might drop what it doesn't know. */
export class NewerVersionError extends Error {}
/** This browser has no room for what the account holds. */
export class DeviceFullError extends Error {}

const MAX_TRIES = 5;

function readBox(box: CloudBox): AppData {
  const stored = box.data as { version?: unknown };
  if (typeof stored.version === "number" && stored.version > DATA_VERSION) throw new NewerVersionError();
  const data = readStored(JSON.stringify(stored));
  // Treating damaged data as empty would delete everything here to match it.
  if (!data) throw new Error("The account's data can't be read");
  return data;
}

/**
 * Merges this device and the account and saves the result to both. `agreed` is what they last agreed on, or null
 * when this device is new to the account: then nothing is deleted on either side. Returns the new agreement.
 */
export async function syncOnce(
  cloud: Cloud,
  device: Device,
  agreed: Agreed | null,
  userId: string,
  now: () => number = Date.now,
): Promise<Agreed> {
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const local = device.getData();
    const localPhotos = await device.photos();
    const loaded = await cloud.load(agreed?.revision ?? null);
    // An account whose data has gone gets this device's again, rather than wiping this device to match.
    const base = loaded === null ? null : agreed;
    const box = loaded === "unchanged" || loaded === null ? null : loaded;
    const remote = box ? readBox(box) : (base?.data ?? emptyData());
    const remotePhotos = box?.photos ?? base?.photos ?? {};
    const newer = box && Date.parse(box.savedAt) > Math.min(device.changedAt(), now()) ? "remote" : "local";

    const merged = mergeData(base?.data ?? emptyData(), local, remote, newer);
    const photos = mergeFields(base?.photos, localPhotos, remotePhotos, newer);

    // Photos go up before the data that names them, so no device is ever told of a photo that isn't there yet.
    const stored = new Set(Object.values(remotePhotos));
    const refused = new Set<string>();
    for (const [id, fingerprint] of Object.entries(photos)) {
      if (stored.has(fingerprint)) continue;
      const photo = await device.photo(id);
      if (photo && (await cloud.uploadPhoto(fingerprint, photo))) continue;
      refused.add(id);
      delete photos[id];
    }

    let revision = box?.revision ?? base?.revision ?? null;
    if (loaded === null || !same(merged, remote) || !same(photos, remotePhotos)) {
      const expected = loaded === null ? null : revision;
      revision = await cloud.save(expected, { version: DATA_VERSION, ...merged }, photos);
      if (revision === null) continue; // another device saved first: merge with that
      const unused = [...stored].filter((fingerprint) => !Object.values(photos).includes(fingerprint));
      await cloud.deletePhotos(unused).catch(() => {
        // Left-over pictures only take up space.
      });
    }

    // Something may have been changed here while the internet was busy: that is kept, for the next round to save.
    const current = device.getData();
    const next = current === local ? merged : mergeData(local, current, merged, "local");
    if (!same(next, current) && !device.adopt(next)) throw new DeviceFullError();

    const settled: Record<string, string> = {};
    for (const [id, fingerprint] of Object.entries(photos)) {
      if (localPhotos[id] !== fingerprint) {
        const photo = await cloud.downloadPhoto(fingerprint);
        // Left out of the agreement, a photo that couldn't be kept is tried again next time, not taken as deleted.
        if (!photo || !(await device.addPhoto(id, photo))) continue;
      }
      settled[id] = fingerprint;
    }
    for (const id of Object.keys(localPhotos)) if (!photos[id] && !refused.has(id)) await device.removePhoto(id);

    return { userId, revision: revision as number, data: merged, photos: settled };
  }
  throw new Error("Other devices kept saving at the same moment");
}
