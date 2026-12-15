/** The longest side, in pixels, that a photo added by the person is kept at. Phone cameras take far larger pictures. */
export const MAX_PHOTO_SIDE = 1200;

/** The size to shrink a picture to so its longest side is at most `longestSide`, keeping its shape. Never enlarges. */
export function fitWithin(
  width: number,
  height: number,
  longestSide = MAX_PHOTO_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= longestSide) return { width, height };
  const scale = longestSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
