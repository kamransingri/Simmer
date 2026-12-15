/**
 * Pictures that show how much of a timer is left, so it can be read at a glance from across the kitchen: a pot of
 * soup that boils down, a pie whose slices are eaten, or a wind-up egg timer whose hand ticks back to zero. Each is
 * drawn once; only the CSS variable --left (1 when started, 0 when done) changes as time passes, so the steam keeps
 * rising smoothly instead of restarting every second.
 */
export type TimerStyle = "pot" | "pie" | "egg";

export const TIMER_STYLES: readonly { key: TimerStyle; label: string }[] = [
  { key: "pot", label: "Pot of soup" },
  { key: "pie", label: "Pie" },
  { key: "egg", label: "Egg timer" },
];

export const isTimerStyle = (value: unknown): value is TimerStyle => TIMER_STYLES.some((style) => style.key === value);

/** The share of a timer left, from 1 (just started) to 0 (done). A timer saved without its length counts as full. */
export function shareLeft(endsAt: number, seconds: number, now: number): number {
  if (endsAt <= now) return 0;
  if (!(seconds > 0)) return 1;
  return Math.min(1, Math.max(0, (endsAt - now) / (seconds * 1000)));
}

let clipCount = 0;

/** A pot whose soup sinks as time runs out, with steam rising while it cooks. */
function pot(): string {
  const clip = `pot-soup-${++clipCount}`;
  const body = "M18 34 h64 v38 a14 14 0 0 1 -14 14 h-36 a14 14 0 0 1 -14 -14 Z";
  return `<svg class="art-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <g class="art-steam"><path d="M38 24 q5 -6 0 -12 q-5 -6 0 -10"/><path d="M50 24 q5 -6 0 -12 q-5 -6 0 -10"/><path d="M62 24 q5 -6 0 -12 q-5 -6 0 -10"/></g>
    <clipPath id="${clip}"><path d="${body}"/></clipPath>
    <rect class="art-pot-handle" x="5" y="42" width="14" height="7" rx="3.5"/><rect class="art-pot-handle" x="81" y="42" width="14" height="7" rx="3.5"/>
    <path class="art-pot" d="${body}"/>
    <g clip-path="url(#${clip})"><g class="art-soup"><path d="M14 36 q6 -4 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 V90 H14 Z"/></g></g>
    <path class="art-pot-outline" d="${body}"/>
    <rect class="art-pot-rim" x="12" y="29" width="76" height="7" rx="3.5"/>
  </svg>`;
}

/** A pie whose remaining filling is a wedge that shrinks clockwise, leaving crumbs on the plate when done. */
function pie(): string {
  return `<svg class="art-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle class="art-plate" cx="50" cy="50" r="46"/>
    <circle class="art-pie-filling" cx="50" cy="50" r="20" pathLength="100" transform="rotate(-90 50 50)"/>
    <circle class="art-pie-crust" cx="50" cy="50" r="39" pathLength="100" transform="rotate(-90 50 50)"/>
    <g class="art-crumbs"><circle cx="40" cy="58" r="2.5"/><circle cx="57" cy="44" r="2"/><circle cx="52" cy="63" r="1.8"/></g>
  </svg>`;
}

/** A wind-up kitchen timer: its red hand points at the time left and ticks back to zero at the top. */
function egg(): string {
  const ticks = Array.from({ length: 12 }, (_, index) => {
    const angle = (index * 30 * Math.PI) / 180;
    const x = (radius: number) => (50 + Math.sin(angle) * radius).toFixed(1);
    const y = (radius: number) => (54 - Math.cos(angle) * radius).toFixed(1);
    return `<line x1="${x(32)}" y1="${y(32)}" x2="${x(index % 3 ? 36 : 38)}" y2="${y(index % 3 ? 36 : 38)}"/>`;
  }).join("");
  return `<svg class="art-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <rect class="art-egg-knob" x="44" y="4" width="12" height="8" rx="3"/>
    <ellipse class="art-egg" cx="50" cy="54" rx="40" ry="42"/>
    <g class="art-egg-ticks">${ticks}</g>
    <g class="art-egg-hand"><line x1="50" y1="54" x2="50" y2="24"/></g>
    <circle class="art-egg-pin" cx="50" cy="54" r="5"/>
  </svg>`;
}

const DRAW: Record<TimerStyle, () => string> = { pot, pie, egg };

/**
 * A timer's picture. With `endsAt` and `seconds` it is counted down live (the page's ticker updates --left from the
 * data attributes); without them it is a still picture, for the buttons that choose the look.
 */
export function timerArtHtml(
  style: TimerStyle,
  size: "large" | "small" | "tiny",
  left: number,
  live?: { endsAt: number; seconds: number },
): string {
  const data = live ? ` data-art-ends="${live.endsAt}" data-art-total="${live.seconds}"` : "";
  return `<span class="timer-art ${size}${left <= 0 ? " done" : ""}" style="--left:${left.toFixed(4)}"${data}>${DRAW[style]()}</span>`;
}
