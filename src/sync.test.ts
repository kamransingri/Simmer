import { describe, expect, it } from "vitest";
import { emptyData, saveRecipe } from "./domain/state";
import type { AppData, Recipe } from "./domain/types";
import type { Agreed } from "./services/agreed";
import type { Cloud, CloudBox } from "./services/cloud";
import { type Device, DeviceFullError, NewerVersionError, syncOnce } from "./sync";

const recipe = (id: string, title = id): Recipe => ({
  id,
  title,
  servings: 2,
  ingredients: [],
  steps: ["Cook."],
  source: "own",
});

interface PretendCloud extends Cloud {
  box: CloudBox | null;
  files: Map<string, Blob>;
  saves: number;
  refusePhotos: boolean;
  /** Runs once, just before the next save: something happening at the same moment. */
  beforeSave: (() => void) | null;
}

/** An account in memory. */
function pretendCloud(): PretendCloud {
  const files = new Map<string, Blob>();
  const cloud: PretendCloud = {
    box: null,
    files,
    saves: 0,
    refusePhotos: false,
    beforeSave: null,
    async load(known) {
      return cloud.box && cloud.box.revision === known ? "unchanged" : structuredClone(cloud.box);
    },
    async save(expected, data, photos) {
      const race = cloud.beforeSave;
      cloud.beforeSave = null;
      race?.();
      if ((cloud.box?.revision ?? null) !== expected) return null;
      cloud.saves++;
      const revision = (expected ?? 0) + 1;
      cloud.box = structuredClone({ data, photos, revision, savedAt: new Date().toISOString() });
      return revision;
    },
    async uploadPhoto(fingerprint, photo) {
      if (cloud.refusePhotos) return false;
      files.set(fingerprint, photo);
      return true;
    },
    downloadPhoto: async (fingerprint) => files.get(fingerprint) ?? null,
    async deletePhotos(fingerprints) {
      for (const fingerprint of fingerprints) files.delete(fingerprint);
    },
  };
  return cloud;
}

interface PretendDevice extends Device {
  data: AppData;
  photosHere: Map<string, string>;
  agreed: Agreed | null;
  full: boolean;
  sync(): Promise<void>;
  titles(): string[];
}

/** A phone or laptop in memory; a photo's text stands in for its fingerprint. */
function pretendDevice(cloud: Cloud, ...recipes: Recipe[]): PretendDevice {
  const photos = new Map<string, string>();
  const device: PretendDevice = {
    data: recipes.reduce<AppData>(saveRecipe, emptyData()),
    photosHere: photos,
    agreed: null,
    full: false,
    getData: () => device.data,
    adopt(next) {
      if (device.full) return false;
      device.data = next;
      return true;
    },
    changedAt: () => Date.now(),
    photos: async () => Object.fromEntries(photos),
    photo: async (id) => (photos.has(id) ? new Blob([photos.get(id) as string]) : null),
    async addPhoto(id, photo) {
      photos.set(id, await photo.text());
      return true;
    },
    async removePhoto(id) {
      photos.delete(id);
    },
    async sync() {
      device.agreed = await syncOnce(cloud, device, device.agreed, "me");
    },
    titles: () => device.data.recipes.map((saved) => saved.title).sort(),
  };
  return device;
}

const savedRecipes = (cloud: PretendCloud): Recipe[] => (cloud.box?.data as AppData | undefined)?.recipes ?? [];

describe("Syncing a device with the account", () => {
  it("brings one device's recipes and photos to another, and changes and deletions back", async () => {
    const cloud = pretendCloud();
    const laptop = pretendDevice(cloud, recipe("soup"), recipe("stew"));
    laptop.photosHere.set("soup", "soup picture");
    await laptop.sync();
    const phone = pretendDevice(cloud);
    await phone.sync();
    expect(phone.titles()).toEqual(["soup", "stew"]);
    expect(phone.photosHere.get("soup")).toBe("soup picture");

    phone.data = { ...phone.data, recipes: [recipe("soup", "Better soup")] };
    phone.photosHere.delete("soup");
    await phone.sync();
    await laptop.sync();
    expect(laptop.titles()).toEqual(["Better soup"]);
    expect(laptop.photosHere.size).toBe(0);
    expect(cloud.files.size).toBe(0);
  });

  it("saves nothing when nothing changed", async () => {
    const cloud = pretendCloud();
    const laptop = pretendDevice(cloud, recipe("soup"));
    await laptop.sync();
    await laptop.sync();
    const phone = pretendDevice(cloud);
    await phone.sync();
    await phone.sync();
    expect(cloud.saves).toBe(1);
  });

  it("keeps both changes when another device saves at the same moment", async () => {
    const cloud = pretendCloud();
    const laptop = pretendDevice(cloud, recipe("soup"));
    await laptop.sync();
    laptop.data = saveRecipe(laptop.data, recipe("stew"));
    cloud.beforeSave = () => {
      const box = cloud.box as CloudBox;
      const data = saveRecipe(box.data as AppData, recipe("cake"));
      cloud.box = { ...box, data, revision: box.revision + 1 };
    };
    await laptop.sync();
    expect(laptop.titles()).toEqual(["cake", "soup", "stew"]);
    expect(savedRecipes(cloud)).toHaveLength(3);
  });

  it("keeps something changed here while the sync was running, and saves it next time", async () => {
    const cloud = pretendCloud();
    const laptop = pretendDevice(cloud, recipe("soup"));
    cloud.beforeSave = () => {
      laptop.data = saveRecipe(laptop.data, recipe("stew"));
    };
    await laptop.sync();
    expect(laptop.titles()).toEqual(["soup", "stew"]);
    await laptop.sync();
    expect(savedRecipes(cloud)).toHaveLength(2);
  });

  it("deletes nothing when the device has forgotten what was agreed", async () => {
    const cloud = pretendCloud();
    const laptop = pretendDevice(cloud, recipe("soup"));
    await laptop.sync();
    const emptied = pretendDevice(cloud);
    await emptied.sync();
    expect(emptied.titles()).toEqual(["soup"]);
    expect(savedRecipes(cloud)).toHaveLength(1);
  });

  it("puts the device's data back when the account has lost its own", async () => {
    const cloud = pretendCloud();
    const laptop = pretendDevice(cloud, recipe("soup"));
    await laptop.sync();
    cloud.box = null;
    await laptop.sync();
    expect(laptop.titles()).toEqual(["soup"]);
    expect(cloud.box).not.toBeNull();
  });

  it("stops, changing nothing, for data it can't read or that a newer Simmer saved", async () => {
    const cloud = pretendCloud();
    const laptop = pretendDevice(cloud, recipe("soup"));
    cloud.box = { data: { version: 9999 }, photos: {}, revision: 4, savedAt: "" };
    await expect(laptop.sync()).rejects.toBeInstanceOf(NewerVersionError);
    cloud.box = { data: { broken: true }, photos: {}, revision: 4, savedAt: "" };
    await expect(laptop.sync()).rejects.toThrow();
    expect(laptop.titles()).toEqual(["soup"]);
    expect(cloud.saves).toBe(0);
  });

  it("does not take a full browser for a deletion", async () => {
    const cloud = pretendCloud();
    await pretendDevice(cloud, recipe("soup")).sync();
    const phone = pretendDevice(cloud);
    phone.full = true;
    await expect(phone.sync()).rejects.toBeInstanceOf(DeviceFullError);
    phone.full = false;
    await phone.sync();
    expect(phone.titles()).toEqual(["soup"]);
  });

  it("keeps a photo the account refuses on the device, and still saves the rest", async () => {
    const cloud = pretendCloud();
    cloud.refusePhotos = true;
    const laptop = pretendDevice(cloud, recipe("soup"));
    laptop.photosHere.set("soup", "enormous picture");
    await laptop.sync();
    expect(laptop.photosHere.size).toBe(1);
    expect(cloud.box?.photos).toEqual({});
    expect(savedRecipes(cloud)).toHaveLength(1);
  });
});
