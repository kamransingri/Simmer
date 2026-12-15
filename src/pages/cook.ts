import { render, toast } from "../app";
import { confirmAction } from "../confirm";
import {
  cookingSession,
  endCooking,
  keepScreenOn,
  setCookStep,
  setTimerStyle,
  startTimer,
  stopTimer,
  timerName,
  timerStyle,
} from "../cooking";
import { ingredientsInStep, stepTimers } from "../domain/cookSteps";
import { goTo } from "../router";
import { messagePage } from "../views/common";
import { type CookView, cookPage } from "../views/cook";
import { isTimerStyle } from "../views/timerArt";
import type { PageController } from "./page";

function viewData(): CookView | null {
  const session = cookingSession();
  if (!session) return null;
  const step = session.recipe.steps[session.step] ?? "";
  return {
    recipe: session.recipe,
    factor: session.factor,
    step: session.step,
    offers: stepTimers(step).map((offer, index) => ({
      ...offer,
      running: session.timers.find((timer) => timer.step === session.step && timer.index === index) ?? null,
    })),
    ingredients: ingredientsInStep(step, session.recipe.ingredients),
    timers: [...session.timers].sort((a, b) => a.endsAt - b.endsAt),
    returnHref: session.returnHref,
    now: Date.now(),
    timerStyle: timerStyle(),
  };
}

/** Moves to another step, back at the top of the screen so the step is read from its start. */
function showStep(step: number): void {
  setCookStep(step);
  render();
  window.scrollTo(0, 0);
}

/** Ends cooking, after asking when timers are still running, and goes back to the recipe. */
async function finish(word: "Finish" | "Stop"): Promise<void> {
  const session = cookingSession();
  if (!session) return;
  const running = session.timers.filter((timer) => !timer.done);
  if (running.length) {
    const sure = await confirmAction({
      title: word === "Finish" ? "Finish with timers still running?" : "Stop cooking?",
      text: `${running.length === 1 ? `The timer for ${timerName(running[0] ?? { step: 0, label: "" })} is` : `${running.length} timers are`} still running. ${word === "Finish" ? "Finishing" : "Stopping"} cancels ${running.length === 1 ? "it" : "them"}.`,
      confirmLabel: word === "Finish" ? "Finish cooking" : "Stop cooking",
    });
    if (!sure) return;
  }
  const { recipe, returnHref } = session;
  endCooking();
  toast(word === "Finish" ? `Finished cooking ${recipe.title}` : `Stopped cooking ${recipe.title}`);
  goTo(returnHref);
}

/** Cook mode, at #/cook/<recipe id>, for the recipe being cooked. */
export const cookController: PageController = {
  handles: (route) => route.name === "cook",

  render(route) {
    const view = viewData();
    if (!view || route.name !== "cook" || view.recipe.id !== route.id) {
      return messagePage(
        "cook",
        "Not cooking this recipe",
        "Open a recipe and press Start cooking to go through it step by step.",
      );
    }
    return cookPage(view);
  },

  afterRender() {
    if (cookingSession()) keepScreenOn(true);
  },

  action(name, element) {
    const session = cookingSession();
    if (!session) return;
    switch (name) {
      case "cook-next":
        showStep(session.step + 1);
        break;
      case "cook-back":
        showStep(session.step - 1);
        break;
      case "cook-go":
        showStep(Number(element.dataset.step));
        break;
      case "cook-start-timer":
        startTimer(session.step, Number(element.dataset.index));
        render();
        break;
      case "cook-cancel-timer": {
        const timer = session.timers.find((candidate) => candidate.id === element.dataset.timerId);
        stopTimer(element.dataset.timerId ?? "");
        if (timer) toast(`Stopped the timer for ${timerName(timer)}`);
        render();
        break;
      }
      case "cook-timer-style":
        if (isTimerStyle(element.dataset.style)) setTimerStyle(element.dataset.style);
        render();
        break;
      case "cook-finish":
        void finish("Finish");
        break;
      case "cook-stop":
        void finish("Stop");
        break;
    }
  },
};
