import { fitWithin } from "../domain/photoSize";

const JPEG_QUALITY = 0.82;
const MAX_FILE_BYTES = 30 * 1024 * 1024;

/** A problem with the picture the person chose, worded so it can be shown to them as it is. */
export class PhotoError extends Error {}

/**
 * Turns a picture chosen from the phone or computer into a small JPEG that is cheap to keep on the device.
 * A phone photo of several megabytes becomes roughly 100-200 KB, and its rotation is applied.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new PhotoError("That file is not a picture.");
  if (file.size > MAX_FILE_BYTES) throw new PhotoError("That picture is too large. Choose one under 30 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoError("That picture couldn't be read. Try a JPEG or PNG.");
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new PhotoError("This browser can't resize pictures.");
  context.fillStyle = "#ffffff"; // a PNG with transparent parts would turn black as a JPEG
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!photo) throw new PhotoError("That picture couldn't be saved. Try another one.");
  return photo;
}
