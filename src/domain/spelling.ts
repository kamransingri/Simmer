/**
 * How many single-letter changes turn one word into the other: a letter added, left out, changed, or two letters
 * swapped ("chiken" -> "chicken" is 1, "carbonera" -> "carbonara" is 1, "spagehtti" -> "spaghetti" is 1).
 * Stops counting once it is past `limit`, since only small differences matter.
 */
export function editDistance(a: string, b: string, limit = 2): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let twoBack: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowBest = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, (twoBack[j - 2] ?? 0) + 1);
      }
      current[j] = value;
      rowBest = Math.min(rowBest, value);
    }
    if (rowBest > limit) return limit + 1;
    twoBack = previous;
    previous = current;
  }
  return previous[b.length] ?? limit + 1;
}

/** How many slips a typed word may have: none for short words ("egg" must not find "fig"), one, or two for long ones. */
export function allowedSlips(word: string): number {
  return word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0;
}

/**
 * True when a typed word is a close spelling of a word, or of the start of a longer one, since people search with
 * words they have not finished typing ("chik" for "chicken").
 */
export function closeSpelling(typed: string, word: string): boolean {
  const slips = allowedSlips(typed);
  if (!slips) return false;
  return (
    editDistance(typed, word, slips) <= slips ||
    (word.length > typed.length && editDistance(typed, word.slice(0, typed.length), slips) <= slips)
  );
}
