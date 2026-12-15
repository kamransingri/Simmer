import { pantryEntriesFrom } from "../domain/stock";
import type { PantryItem } from "../domain/types";

type AddForm = "pantry-add" | "today-add" | "shopping-add";

const field = (form: HTMLFormElement, name: string) =>
  (form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "";

/** The foods typed into an add form (food, optional amount, unit), or what is wrong with them. */
export function readAddForm(form: HTMLFormElement): PantryItem[] | { error: string } {
  return pantryEntriesFrom(field(form, "items"), field(form, "qty"), field(form, "unit"));
}

/** Puts a food back in its add form, with its amount and unit, so changing them and pressing Add updates it. */
export function editInAddBox(item: PantryItem | undefined, formKind: AddForm): void {
  const form = document.querySelector<HTMLFormElement>(`[data-form="${formKind}"]`);
  const food = form?.elements.namedItem("items") as HTMLInputElement | null;
  if (!item || !form || !food) return;
  food.value = item.name;
  const qty = form.elements.namedItem("qty") as HTMLInputElement | null;
  const unit = form.elements.namedItem("unit") as HTMLSelectElement | null;
  if (qty) qty.value = item.qty === undefined ? "" : String(item.qty);
  if (unit) unit.value = item.unit ?? "";
  (qty ?? food).focus();
}

/** After adding, the food box is ready for the next food. */
export function focusAddBox(formKind: AddForm): void {
  document.querySelector<HTMLInputElement>(`[data-form="${formKind}"] input[name="items"]`)?.focus();
}
