/** What an "are you sure" box asks. */
export interface ConfirmOptions {
  /** A short question: "Delete this folder?" */
  title: string;
  /** One or two sentences on what will happen, and what won't. */
  text: string;
  /** The button that goes ahead, named for what it does: "Delete folder", never "OK". */
  confirmLabel: string;
  /** Set when going ahead loses nothing: the button is then the usual colour, not red. */
  safe?: boolean;
}

function button(label: string, className: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  return element;
}

/**
 * Asks before something that is hard to take back, in the app's own box instead of the browser's: the question, what
 * will happen, Cancel, and a button named for the action (red, unless it is safe). Answers true only when that button is pressed; Cancel,
 * Escape or a tap outside the box answer false. The keyboard starts on Cancel, the safe choice.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  const dialog = document.createElement("dialog");
  dialog.className = "confirm-box";
  dialog.setAttribute("aria-labelledby", "confirm-title");
  dialog.setAttribute("aria-describedby", "confirm-text");

  // The words and buttons sit in an inner box, so a tap on the dimmed page around it (which lands on the dialog
  // itself) can be told apart from a tap inside.
  const inner = document.createElement("div");
  inner.className = "confirm-inner";
  const title = document.createElement("h2");
  title.id = "confirm-title";
  title.textContent = options.title;
  const text = document.createElement("p");
  text.id = "confirm-text";
  text.textContent = options.text;
  const cancel = button("Cancel", "btn");
  cancel.autofocus = true;
  const go = button(options.confirmLabel, options.safe ? "btn primary" : "btn danger-solid");
  const actions = document.createElement("div");
  actions.className = "confirm-actions";
  actions.append(cancel, go);
  inner.append(title, text, actions);
  dialog.append(inner);

  return new Promise((resolve) => {
    // Each way out answers straight away. The dialog's own "close" event arrives a moment later and can be held back
    // (it never came in a background browser pane), so it is only a fallback for a close the browser makes itself.
    let answered = false;
    const answer = (sure: boolean) => {
      if (answered) return;
      answered = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(sure);
    };
    dialog.addEventListener("close", () => answer(false));
    dialog.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      answer(false);
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) answer(false);
    });
    cancel.addEventListener("click", () => answer(false));
    go.addEventListener("click", () => answer(true));
    document.body.append(dialog);
    dialog.showModal();
  });
}
