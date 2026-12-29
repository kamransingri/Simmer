import { signedInUser } from "../account";
import { allUserPhotos, commit, commitWithUndo, getData, render, replaceAllPhotos, toast } from "../app";
import { confirmAction } from "../confirm";
import { isTextSize, isTheme, TEXT_SIZES, THEMES } from "../domain/appearance";
import { type BackupPhoto, backupFileName, dataSummary, makeBackup, readBackup } from "../domain/backup";
import { describeDay, toDateString, todayString } from "../domain/daily";
import { changeSettings, emptyData } from "../domain/state";
import type { AppData } from "../domain/types";
import { isUnitSystem, UNIT_SYSTEMS } from "../domain/unitSystem";
import { downloadFile } from "../download";
import { accountsAvailable } from "../services/cloud";
import { startTips } from "../tips";
import { settingsPage } from "../views/settings";
import type { PageController } from "./page";

const LAST_BACKUP_KEY = "mise.lastBackup";

/** The day this device last made a backup ("Today", "Mon, Nov 10"), or null if it never has. */
function lastBackup(): string | null {
  try {
    const day = localStorage.getItem(LAST_BACKUP_KEY);
    return day ? describeDay(day, todayString()) : null;
  } catch {
    return null;
  }
}

function asDataUrl(photo: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(photo);
  });
}

/** Saves everything, photos included, as one backup file. */
async function downloadBackup(): Promise<void> {
  const photos: BackupPhoto[] = [];
  for (const [id, photo] of await allUserPhotos()) photos.push({ id, dataUrl: await asDataUrl(photo) });
  const day = todayString();
  downloadFile(
    backupFileName(day),
    new Blob([makeBackup(getData(), photos, new Date())], { type: "application/json" }),
  );
  try {
    localStorage.setItem(LAST_BACKUP_KEY, day);
  } catch {
    // Only the "Last backup" line depends on it.
  }
  toast(`Backup saved: ${dataSummary(getData(), photos.length)}.`);
  render();
}

/** Puts `data` and `photos` in place of everything on this device, with Undo putting the old ones back. */
async function replaceEverything(data: AppData, photos: Map<string, Blob>, message: string): Promise<void> {
  const { before, kept } = await replaceAllPhotos(photos);
  commitWithUndo(data, kept ? message : `${message} Some photos couldn't be kept in this browser.`, {
    onUndo: () => void replaceAllPhotos(before).then(render),
  });
  render();
}

/** Where a change to all the data reaches: with an account, every device. */
const everywhere = (): string => (signedInUser() ? "on all your devices" : "on this device");

/** Reads the chosen backup, says what it holds and what it replaces, and restores it once confirmed. */
async function restoreBackup(input: HTMLInputElement): Promise<void> {
  const file = input.files?.[0];
  input.value = ""; // so choosing the same file again still counts
  if (!file) return;
  const backup = readBackup(await file.text());
  if ("problem" in backup) {
    toast(backup.problem);
    return;
  }
  const made = backup.savedAt ? describeDay(toDateString(new Date(backup.savedAt)), todayString()) : "";
  const sure = await confirmAction({
    title: "Restore this backup?",
    text: `The backup${made ? ` from ${made}` : ""} has ${dataSummary(backup.data, backup.photos.length)}. It replaces everything ${everywhere()} now: ${dataSummary(getData())}.`,
    confirmLabel: "Restore",
  });
  if (!sure) return;
  const photos = new Map<string, Blob>();
  for (const photo of backup.photos) photos.set(photo.id, await (await fetch(photo.dataUrl)).blob());
  await replaceEverything(backup.data, photos, "Backup restored.");
}

/** Clears everything after asking, with Undo. */
async function deleteEverything(): Promise<void> {
  const sure = await confirmAction({
    title: "Delete all your data?",
    text: `This clears ${dataSummary(getData())} ${signedInUser() ? "from your account and all your devices" : "from this device"}, and your photos. Download a backup first if you might want it back.`,
    confirmLabel: "Delete everything",
  });
  if (sure)
    await replaceEverything(
      emptyData(),
      new Map(),
      `Everything was deleted ${signedInUser() ? "from your account" : "from this device"}.`,
    );
}

/** The Settings page, at #/settings, reached from My profile. */
export const settingsController: PageController = {
  handles: (route) => route.name === "settings",
  render: () =>
    settingsPage(getData().settings, lastBackup(), !accountsAvailable() ? "none" : signedInUser() ? "in" : "out"),

  action(name) {
    if (name === "backup-download") void downloadBackup();
    else if (name === "backup-restore") document.querySelector<HTMLInputElement>('[data-role="backup-file"]')?.click();
    else if (name === "data-delete") void deleteEverything();
    else if (name === "show-tips") startTips();
  },

  change(target) {
    if (target.dataset.role === "backup-file") {
      void restoreBackup(target);
      return;
    }
    if (target.dataset.role === "setting-theme" && isTheme(target.value)) {
      const label = THEMES.find((theme) => theme.key === target.value)?.label ?? "";
      if (commit(changeSettings(getData(), { theme: target.value }))) toast(`Appearance: ${label}`);
      return;
    }
    if (target.dataset.role === "setting-text-size" && isTextSize(target.value)) {
      const label = TEXT_SIZES.find((size) => size.key === target.value)?.label ?? "";
      if (commit(changeSettings(getData(), { textSize: target.value }))) toast(`Text size: ${label}`);
      return;
    }
    if (target.dataset.role !== "setting-units" || !isUnitSystem(target.value)) return;
    const label = UNIT_SYSTEMS.find((system) => system.key === target.value)?.label ?? target.value;
    // No redraw: the radio already shows the choice.
    if (commit(changeSettings(getData(), { units: target.value })))
      toast(`Amounts now show ${label === "As written" ? "as each recipe writes them" : `in ${label} units`}`);
  },
};
