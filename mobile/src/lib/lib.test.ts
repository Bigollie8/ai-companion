import { arc, tickAngles } from './dial'
import { formatAgo, formatCost, formatDuration, formatModel, formatTokens } from './format'
import { activeLimit, describeClaudeStatus, windowLabel } from './limits'

describe('format', () => {
  it('formatTokens', () => {
    expect(formatTokens(999)).toBe('999')
    expect(formatTokens(1234)).toBe('1.2K')
    expect(formatTokens(3_400_000)).toBe('3.4M')
    expect(formatTokens(1_100_000_000)).toBe('1.1B')
    expect(formatTokens(999_999)).toBe('1.0M')
  })
  it('formatCost', () => {
    expect(formatCost(5.4)).toBe('$5.40')
    expect(formatCost(0.04)).toBe('$0.04')
    expect(formatCost(1234)).toBe('$1.2K')
  })
  it('formatDuration', () => {
    expect(formatDuration(40 * 60_000)).toBe('40m')
    expect(formatDuration(125 * 60_000)).toBe('2h 5m')
    expect(formatDuration(0)).toBe('0m')
  })
  it('formatAgo', () => {
    const now = new Date(2026, 10, 30, 15, 0, 0).getTime()
    expect(formatAgo(now - 30_000, now)).toBe('just now')
    expect(formatAgo(now - 4 * 60_000, now)).toBe('4m ago')
    expect(formatAgo(now - 3 * 3_600_000, now)).toBe('3h ago')
    expect(formatAgo(new Date(2026, 10, 29, 9, 0).getTime(), now)).toBe('yesterday')
    expect(formatAgo(new Date(2026, 10, 27, 9, 0).getTime(), now)).toBe('Nov 27')
  })
  it('formatAgo treats last night as yesterday, not hours ago', () => {
    const now = new Date(2026, 10, 30, 1, 0, 0).getTime()
    expect(formatAgo(new Date(2026, 10, 29, 22, 0).getTime(), now)).toBe('yesterday')
  })
  it('formatModel', () => {
    expect(formatModel('claude-opus-5')).toBe('Opus 5')
    expect(formatModel('claude-sonnet-4-6')).toBe('Sonnet 4.6')
    expect(formatModel('claude-opus-4-5-20251101')).toBe('Opus 4.5')
    expect(formatModel('gpt-5.3-codex')).toBe('GPT-5.3 Codex')
    expect(formatModel('mystery')).toBe('mystery')
  })
})

describe('limits', () => {
  const now = 1_000_000
  const win = (usedPercent: number, resetsAt: number | null) => ({ usedPercent, windowMinutes: 300, resetsAt })
  it('activeLimit prefers live windows', () => {
    const r = activeLimit({ observedAt: now, primary: win(40, now + 1000), secondary: win(90, now - 1000) }, now)
    expect(r.limit?.usedPercent).toBe(40)
    expect(r.expired).toBe(false)
  })
  it('activeLimit falls back to busiest expired', () => {
    const r = activeLimit({ observedAt: now, primary: win(40, now - 5), secondary: win(90, now - 1000) }, now)
    expect(r.limit?.usedPercent).toBe(90)
    expect(r.expired).toBe(true)
  })
  it('activeLimit ignores null usedPercent and null limits', () => {
    const bad = { usedPercent: null as unknown as number, windowMinutes: 300, resetsAt: null }
    expect(activeLimit({ observedAt: now, primary: bad, secondary: null }, now)).toEqual({ limit: null, expired: false })
    expect(activeLimit(null, now)).toEqual({ limit: null, expired: false })
  })
  it('windowLabel', () => {
    expect(windowLabel(300)).toBe('5-hour window')
    expect(windowLabel(10080, true)).toBe('7d')
    expect(windowLabel(30)).toBe('30-minute window')
  })
  it('describeClaudeStatus', () => {
    expect(describeClaudeStatus('off', null)).toBe('Live check is off')
    expect(describeClaudeStatus('ok', null)).toBe('Checking your Claude account…')
    expect(describeClaudeStatus('ok', { observedAt: 1, primary: null, secondary: null, source: 'transcript' })).toBe('From a limit notice in a local transcript')
  })
})

describe('dial', () => {
  it('arc clamps and splits circumference', () => {
    const a = arc(50, 10)
    expect(a.circumference).toBeCloseTo(2 * Math.PI * 10)
    expect(a.dash).toBeCloseTo(a.circumference / 2)
    expect(a.dash + a.gap).toBeCloseTo(a.circumference)
    expect(arc(150, 10).gap).toBeCloseTo(0)
    expect(arc(-5, 10).dash).toBe(0)
  })
  it('tickAngles spaces evenly', () => {
    expect(tickAngles(4)).toEqual([0, 90, 180, 270])
    expect(tickAngles(0)).toEqual([])
  })
})
