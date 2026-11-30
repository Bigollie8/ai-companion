/**
 * Pure dual-screen geometry. Everything is in density-independent pixels (dp) relative to the
 * app window. No React Native imports so it can be unit tested in isolation.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** A hinge or fold reported by the platform (WindowManager FoldingFeature, Viewport Segments). */
export interface Fold {
  bounds: Rect;
  /** Direction of the hinge line itself. A vertical hinge splits the window into left | right. */
  orientation: "vertical" | "horizontal";
  /** True when the hinge hides content (Surface Duo). Zero-width folds are non-occluding. */
  occluding: boolean;
  /** WindowManager state; a half-opened fold still splits the UI. */
  state?: "flat" | "half-opened";
}

export type DualMode = "single" | "dual-portrait" | "dual-landscape";
export type DualOverride = "auto" | "single" | "dual-portrait" | "dual-landscape";

export interface DualLayout {
  mode: DualMode;
  window: Size;
  panes: [Rect] | [Rect, Rect];
  hinge: Rect | null;
  /** Where the layout came from, for the display settings screen. */
  source: "platform" | "segments" | "device-table" | "wide" | "override" | "none";
}

/** Width of the simulated hinge used for overrides on hardware without one. */
export const SIMULATED_HINGE = 28;

/**
 * The smallest pane we will lay content into. A fold that would produce a narrower pane is
 * treated as a single screen (e.g. a book-style foldable opened to a crack).
 */
export const MIN_PANE = 280;

export function single(window: Size, source: DualLayout["source"] = "none"): DualLayout {
  return { mode: "single", window, panes: [{ x: 0, y: 0, width: window.width, height: window.height }], hinge: null, source };
}

/** Splits the window around a fold. Returns single when the result would be unusable. */
export function fromFold(window: Size, fold: Fold, source: DualLayout["source"] = "platform"): DualLayout {
  const b = clampRect(fold.bounds, window);
  if (fold.orientation === "vertical") {
    const left: Rect = { x: 0, y: 0, width: b.x, height: window.height };
    const rightX = b.x + b.width;
    const right: Rect = { x: rightX, y: 0, width: window.width - rightX, height: window.height };
    if (left.width < MIN_PANE || right.width < MIN_PANE) return single(window, source);
    return { mode: "dual-portrait", window, panes: [left, right], hinge: { x: b.x, y: 0, width: b.width, height: window.height }, source };
  }
  const top: Rect = { x: 0, y: 0, width: window.width, height: b.y };
  const bottomY = b.y + b.height;
  const bottom: Rect = { x: 0, y: bottomY, width: window.width, height: window.height - bottomY };
  if (top.height < MIN_PANE || bottom.height < MIN_PANE) return single(window, source);
  return { mode: "dual-landscape", window, panes: [top, bottom], hinge: { x: 0, y: b.y, width: window.width, height: b.height }, source };
}

/** Simulates a centered hinge so the dual layouts can be used on any large window. */
export function simulated(window: Size, mode: Exclude<DualMode, "single">, hinge = SIMULATED_HINGE): DualLayout {
  const fold: Fold =
    mode === "dual-portrait"
      ? { orientation: "vertical", occluding: true, bounds: { x: Math.round((window.width - hinge) / 2), y: 0, width: hinge, height: window.height } }
      : { orientation: "horizontal", occluding: true, bounds: { x: 0, y: Math.round((window.height - hinge) / 2), width: window.width, height: hinge } };
  return fromFold(window, fold, "override");
}

/**
 * Surface Duo spanned windows in physical pixels. Used when the native module is unavailable
 * (Expo Go, or an old build) so the Duo still gets the right layout.
 *   Duo:   two 1350x1800 screens, 84 px hinge  -> 2784x1800 spanned
 *   Duo 2: two 1344x1892 screens, 66 px hinge  -> 2754x1892 spanned
 */
const DUO_TABLE = [
  { long: 2784, short: 1800, screen: 1350, hinge: 84 },
  { long: 2754, short: 1892, screen: 1344, hinge: 66 },
];

export function fromDeviceTable(window: Size, pixelRatio: number): DualLayout | null {
  const pxW = Math.round(window.width * pixelRatio);
  const pxH = Math.round(window.height * pixelRatio);
  for (const d of DUO_TABLE) {
    const near = (a: number, b: number) => Math.abs(a - b) <= 4;
    if (near(pxW, d.long) && near(pxH, d.short)) {
      return fromFold(window, { orientation: "vertical", occluding: true, bounds: { x: d.screen / pixelRatio, y: 0, width: d.hinge / pixelRatio, height: window.height } }, "device-table");
    }
    if (near(pxH, d.long) && near(pxW, d.short)) {
      return fromFold(window, { orientation: "horizontal", occluding: true, bounds: { x: 0, y: d.screen / pixelRatio, width: window.width, height: d.hinge / pixelRatio } }, "device-table");
    }
  }
  return null;
}

/** Two viewport segments (browser Viewport Segments API) become a fold between them. */
export function fromSegments(window: Size, segments: Rect[]): DualLayout | null {
  if (segments.length !== 2) return null;
  const [a, b] = [...segments].sort((p, q) => p.x - q.x || p.y - q.y);
  if (Math.abs(a.y - b.y) < 1 && b.x > a.x) {
    const x = a.x + a.width;
    return fromFold(window, { orientation: "vertical", occluding: b.x - x > 0, bounds: { x, y: 0, width: Math.max(0, b.x - x), height: window.height } }, "segments");
  }
  if (Math.abs(a.x - b.x) < 1 && b.y > a.y) {
    const y = a.y + a.height;
    return fromFold(window, { orientation: "horizontal", occluding: b.y - y > 0, bounds: { x: 0, y, width: window.width, height: Math.max(0, b.y - y) } }, "segments");
  }
  return null;
}

/**
 * A wide, book-shaped window with no hinge information: the unfolded iPhone Duo (one folding
 * inner display), a Pixel Fold or Galaxy Fold opened flat, a tablet. Split it down the middle
 * like an open book with a zero-width spine. Landscape slab phones are excluded by the height
 * floor; the folded iPhone Duo's outer screen by the width floor.
 */
export const WIDE_MIN_WIDTH = 640;
export const WIDE_MIN_HEIGHT = 560;

export function fromWideWindow(window: Size): DualLayout | null {
  const ratio = window.width / window.height;
  if (window.width < WIDE_MIN_WIDTH || window.height < WIDE_MIN_HEIGHT || ratio < 0.85 || ratio > 1.9) return null;
  const x = Math.round(window.width / 2);
  return fromFold(window, { orientation: "vertical", occluding: false, bounds: { x, y: 0, width: 0, height: window.height } }, "wide");
}

export interface ResolveInput {
  window: Size;
  pixelRatio: number;
  override: DualOverride;
  platformFold?: Fold | null;
  segments?: Rect[] | null;
}

/** Order: explicit override, platform fold, viewport segments, known-device table, wide window, single. */
export function resolveLayout({ window, pixelRatio, override, platformFold, segments }: ResolveInput): DualLayout {
  if (override === "single") return single(window, "override");
  if (override === "dual-portrait" || override === "dual-landscape") {
    // Respect real hardware when it agrees with the override; otherwise simulate.
    const real = platformFold ? fromFold(window, platformFold) : null;
    if (real && real.mode === override) return real;
    return simulated(window, override);
  }
  if (platformFold) return fromFold(window, platformFold);
  if (segments) {
    const s = fromSegments(window, segments);
    if (s) return s;
  }
  return fromDeviceTable(window, pixelRatio) ?? fromWideWindow(window) ?? single(window);
}

function clampRect(r: Rect, w: Size): Rect {
  const x = Math.max(0, Math.min(w.width, r.x));
  const y = Math.max(0, Math.min(w.height, r.y));
  return { x, y, width: Math.max(0, Math.min(w.width - x, r.width)), height: Math.max(0, Math.min(w.height - y, r.height)) };
}

export function isDual(layout: DualLayout): layout is DualLayout & { panes: [Rect, Rect]; hinge: Rect } {
  return layout.mode !== "single";
}
