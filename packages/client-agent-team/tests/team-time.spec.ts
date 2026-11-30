import { describe, expect, it } from 'vitest'
import { zh } from '../src/client/locales.ts'
import type { TeamConversationProps } from '../src/client/slots.ts'
import { formatAbsoluteTime, formatClockTime, formatInboxTime, formatMessageTime } from '../src/client/team-time.ts'

const t = ((key: keyof typeof zh, params?: Record<string, string | number>) => {
  let value: string = zh[key]
  for (const [name, replacement] of Object.entries(params ?? {})) value = value.replace(`{${name}}`, String(replacement))
  return value
}) as TeamConversationProps['t']

describe('Team time', () => {
  it('renders message time as clock time today, date+time within the year, full date otherwise', () => {
    const now = new Date('2026-08-21T12:00:00')
    const at = new Date('2026-08-21T03:05:00.000Z')
    const clock = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
    expect(formatMessageTime('2026-08-21T03:05:00.000Z', now)).toBe(clock)
    expect(formatMessageTime('2026-02-01T08:30:00', now)).toBe('02-01 08:30')
    expect(formatMessageTime('2025-12-31T23:59:00', now)).toBe('2025-12-31 23:59')
    expect(formatMessageTime('not-a-date', now)).toBe('')
  })

  it('states a clock time alone for the 28px seat, never a date', () => {
    // The dated forms are the ones that overrun the seat: 59px within the year
    // and 87px across it, against 28px of box that does not clip.
    expect(formatClockTime('2026-10-09T12:34:00.000Z')).toBe('20:34')
    expect(formatClockTime('2025-12-31T23:59:00')).toBe('23:59')
    expect(formatClockTime('2026-01-01T00:00:00')).toBe('00:00')
    expect(formatClockTime('not-a-date')).toBe('')
    // Length is the invariant the seat needs, so pin it on the label itself
    // rather than on any one date's spelling.
    for (const at of ['2026-10-09T12:34:00.000Z', '2025-12-31T23:59:00', '2026-01-01T00:00:00']) {
      expect(formatClockTime(at)).toHaveLength(5)
    }
  })

  it('shows today as a bare clock time, names yesterday, and dates everything older', () => {
    const now = new Date('2026-08-21T12:00:00')
    expect(formatInboxTime('2026-08-21T03:05:00', t, now)).toBe('03:05')
    expect(formatInboxTime('2026-08-20T23:40:00', t, now)).toBe('昨天 23:40')
    // Two days back is a date again, and the label agrees with the Message form.
    expect(formatInboxTime('2026-08-19T08:30:00', t, now)).toBe('08-19 08:30')
    expect(formatInboxTime('2025-12-31T23:59:00', t, now)).toBe('2025-12-31 23:59')
    expect(formatInboxTime('not-a-date', t, now)).toBe('')
    // Calendar days, not 24-hour spans: 00:10 today is still today, and today
    // carries no day word at all.
    expect(formatInboxTime(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 10).toISOString(), t, now)).toBe('00:10')
    // The precise instant stays available behind every relative label.
    expect(formatAbsoluteTime('2026-08-21T03:05:00')).toBe('2026-08-21 03:05')
    expect(formatAbsoluteTime('not-a-date')).toBe('')
  })
})
