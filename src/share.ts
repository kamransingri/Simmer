/** Sends text through the phone's or computer's share sheet, or copies it where there is none. */

/** What happened: "shared" also covers a share sheet that was closed, since the person chose that. */
export type ShareResult = "shared" | "copied" | "failed";

export async function shareText(text: string): Promise<ShareResult> {
  // Browsers without sharing or copying, and pages not opened over HTTPS, leave these out.
  const device = navigator as Partial<Pick<Navigator, "share" | "clipboard">>;
  if (device.share) {
    try {
      await device.share({ text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "shared";
    }
  }
  if (!device.clipboard) return "failed";
  try {
    await device.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}
