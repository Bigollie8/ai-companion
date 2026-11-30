const UNITS: [number, string][] = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]

function compact(n: number): string {
  for (let i = 0; i < UNITS.length; i++) {
    const [size, suffix] = UNITS[i]
    if (n >= size) {
      const text = (n / size).toFixed(1)
      // 999,999 rounds to "1000.0K": promote to the next unit instead.
      if (text === '1000.0' && i > 0) return `1.0${UNITS[i - 1][1]}`
      return `${text}${suffix}`
    }
  }
  return String(Math.round(n))
}

export function formatTokens(n: number): string {
  return n < 0 ? `-${compact(-n)}` : compact(n)
}

export function formatCost(n: number): string {
  return n >= 1000 ? `$${compact(n)}` : `$${n.toFixed(2)}`
}

export function formatDuration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60000)
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}

/** Relative age of an event: "just now", "4m ago", "3h ago", "yesterday", then "Nov 27" (local time). */
export function formatAgo(ms: number, now: number): string {
  const diff = now - ms
  if (diff < 60_000) return 'just now'
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${minutes}m ago`
  const n = new Date(now)
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()
  if (ms >= today) return `${Math.floor(minutes / 60)}h ago`
  const yesterday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime()
  if (ms >= yesterday) return 'yesterday'
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** `claude-opus-5` -> `Opus 5`, `claude-sonnet-4-6` -> `Sonnet 4.6`, `gpt-5.3-codex` -> `GPT-5.3 Codex`. */
export function formatModel(raw: string): string {
  const claude = /^claude-([a-z]+)((?:-\d{1,2})+)(?:-\d{8})?$/.exec(raw)
  if (claude) return `${titleCase(claude[1])} ${claude[2].slice(1).replace(/-/g, '.')}`
  const gpt = /^gpt-(\d+(?:\.\d+)*)((?:-[a-z]+)*)$/.exec(raw)
  if (gpt) {
    const suffix = gpt[2].split('-').filter(Boolean).map(titleCase).join(' ')
    return suffix ? `GPT-${gpt[1]} ${suffix}` : `GPT-${gpt[1]}`
  }
  return raw
}
