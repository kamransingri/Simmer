import type { Route } from "../router";

/**
 * One screen of the app. `main.ts` asks the controller that handles the current route to draw
 * itself, and passes it the clicks, typing and form submissions that happen on that screen.
 * Every hook except `handles` and `render` is optional.
 */
export interface PageController {
  /** Whether this controller draws the given route. */
  handles(route: Route): boolean;
  /** The screen's HTML, built from the current state. */
  render(route: Route): string;
  /** Runs after the HTML is on the page, for work that should start once the screen is showing. */
  afterRender?(route: Route): void;
  /** Runs when the user arrives at this screen, to reset anything that should start fresh. */
  enter?(route: Route): void;
  /** A click on an element with `data-action="name"`. */
  action?(name: string, element: HTMLElement, route: Route): void;
  /** A click on something that is not an action, such as clicking away from an open pop-up. */
  clickAway?(target: HTMLElement): void;
  /** A finished change to a field, checkbox or select. */
  change?(target: HTMLInputElement, route: Route): void;
  /** Typing or dragging, while it is happening. */
  input?(target: HTMLInputElement, route: Route): void;
  /** A form submitted; `kind` is the form's `data-form` name. */
  submit?(kind: string, form: HTMLFormElement, route: Route): void;
}
