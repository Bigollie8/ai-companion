/** Stroke-dash values for a circular progress arc; percent is clamped to 0-100. */
export function arc(percent: number, radius: number): { circumference: number; dash: number; gap: number } {
  const clamped = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0
  const circumference = 2 * Math.PI * radius
  const dash = (circumference * clamped) / 100
  return { circumference, dash, gap: circumference - dash }
}

/** Evenly spaced tick angles in degrees, starting at 0 (top) and going clockwise. */
export function tickAngles(count: number): number[] {
  const n = Math.max(0, Math.floor(count))
  return Array.from({ length: n }, (_, i) => (i * 360) / n)
}
