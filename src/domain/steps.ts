/** A line that is only a step number: "1", "2.", "Step 3", "STEP 4:". The number belongs to the text after it. */
const NUMBER_ONLY = /^(?:step\s*)?\d{1,2}\s*[.):\-–]?$/i;
/** A line with nothing readable on it: checkbox symbols, bullets, dashes. */
const SYMBOLS_ONLY = /^[\s▢☐□■▪•·*✓✔\-–—]*$/;
/** "STEP 1 - MARINATING THE BEEF": a heading that introduces the lines after it. */
const STEP_HEADING = /^step\s*\d{1,2}\s*[-–:.]\s*(\S.{0,60})$/i;
/** A number written before the text on the same line: "1. Mix", "2) Stir", "02.Melt". */
const LEADING_NUMBER = /^(?:step\s*)?\d{1,2}\s*[.):\-–]\s*(?=\S)/i;
/** Lines that only announce what comes next ("Directions:") or wish the cook well ("Enjoy!"), so they are not steps. */
const FILLER =
  /^(?:(?:directions?|instructions?|method|preparation|steps|ingredients)\s*:?|enjoy\s*[!.]?|serves\s+\d+(?:\s*[-–]\s*\d+)?\s*\.?|\d+\s+servings?)$/i;
/** A short label for the line under it: "Pro Tips:", "Filling:", or a bare "Notes", "Assembly". */
const LABEL =
  /^(?:[^.!?:]{1,40}:|(?:notes?|tips?|serving|equipment|variations?|topping|filling|glaze|crust|assembly|shells?|to serve))$/i;
/** A line that continues the sentence before it, such as "down." after a line break in the middle of a sentence. */
const CONTINUES_PREVIOUS = /^[a-z(,;.)]/;
/** Zero-width characters that websites leave in text. They are written as numbers because they cannot be seen. */
const ZERO_WIDTH_CHARACTERS = new RegExp(`[${String.fromCharCode(0x200b, 0x200c, 0x200d, 0xfeff)}]`, "g");

/** "MARINATING THE BEEF" becomes "Marinating the beef"; text that is not all capitals is left alone. */
function sentenceCase(text: string): string {
  const trimmed = text.trim().replace(/[.:\s]+$/, "");
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  const lower = trimmed.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function isBrokenStep(step: string): boolean {
  const text = step.replace(ZERO_WIDTH_CHARACTERS, "").trim();
  return (
    NUMBER_ONLY.test(text) ||
    SYMBOLS_ONLY.test(text) ||
    STEP_HEADING.test(text) ||
    FILLER.test(text) ||
    LABEL.test(text) ||
    !/\p{L}/u.test(text)
  );
}

/**
 * True when a step is only a number, a symbol, a heading or filler, which means the numbers and the
 * instructions got separated or a heading was made into a step.
 */
export function hasBrokenSteps(steps: string[]): boolean {
  return steps.some(isBrokenStep);
}

/**
 * Turns the lines of a recipe's instructions into steps, so that every step is real instructions.
 *
 * Websites write numbered steps in several ways. A number on a line of its own ("1" then the text) is a
 * label: it is dropped and the text after it, up to the next label, becomes that step. A heading such as
 * "STEP 2 - BOILING THE NOODLES" is joined to the text under it, and so is a short label such as "Notes".
 * Checkbox symbols, invisible characters and filler like "Enjoy!" are dropped, and a line that is the end
 * of a sentence broken in the middle ("down.") is joined to the line before. Anything else is one step
 * per line, with any "1." or "2)" in front removed.
 */
export function cleanSteps(rawLines: string[]): string[] {
  const lines = rawLines
    .map((line) => line.replace(ZERO_WIDTH_CHARACTERS, "").replace(/\s+/g, " ").trim())
    .filter((line) => !SYMBOLS_ONLY.test(line));

  const steps: string[] = [];
  /** The step being collected: its lines so far, or null when outside one. */
  const open = { lines: null as string[] | null, hasText: false, takesOneLine: false };

  const finishOpenStep = () => {
    if (open.lines && open.hasText) steps.push(open.lines.join(" "));
    open.lines = null;
    open.hasText = false;
  };
  /** A label takes just the line under it; a number or STEP heading takes every line up to the next one. */
  const openStep = (lead: string[], takesOneLine: boolean) => {
    finishOpenStep();
    open.lines = lead;
    open.takesOneLine = takesOneLine;
  };

  for (const line of lines) {
    const heading = STEP_HEADING.exec(line);
    if (NUMBER_ONLY.test(line)) {
      openStep([], false);
    } else if (heading) {
      openStep([`${sentenceCase(heading[1] ?? "")}:`], false);
    } else {
      // The number is removed first, so "1. Notes" is read as the label "Notes".
      const text = line.replace(LEADING_NUMBER, "");
      if (FILLER.test(text)) continue;
      if (LABEL.test(text)) {
        openStep([`${sentenceCase(text)}:`], true);
      } else if (open.lines) {
        open.lines.push(text);
        open.hasText = true;
        if (open.takesOneLine) finishOpenStep();
      } else if (steps.length && CONTINUES_PREVIOUS.test(text)) {
        steps[steps.length - 1] += ` ${text}`;
      } else {
        steps.push(text);
      }
    }
  }
  finishOpenStep();
  return steps;
}
