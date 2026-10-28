import { describe, expect, it } from 'vitest'
import { addDays, beatInTitle, dateTimeKey, dayKey, formatTime, fromDayKey, nextFreeSlot, parseTime, scheduleFrom, uploadSlot, type ScheduledVideo } from './schedule'

const SIX_PM = { hours: 18, minutes: 0 }
const october = (day: number, hours = 0, minutes = 0) => new Date(2026, 9, day, hours, minutes) // local time
const booked = (day: string, status: ScheduledVideo['status'] = 'scheduled'): ScheduledVideo => ({ beat: 'beat', day, status })

describe('parseTime', () => {
  it('reads 24-hour times', () => {
    expect(parseTime('18:00')).toEqual({ hours: 18, minutes: 0 })
    expect(parseTime('7:05')).toEqual({ hours: 7, minutes: 5 })
    expect(parseTime('00:30')).toEqual({ hours: 0, minutes: 30 })
  })

  it('rejects anything else', () => {
    for (const text of ['', '24:00', '18:60', '18', '18:0', '6 PM']) expect(parseTime(text)).toBeNull()
  })

  it('round-trips through formatTime', () => {
    expect(formatTime({ hours: 7, minutes: 5 })).toBe('07:05')
    expect(formatTime(parseTime('18:00')!)).toBe('18:00')
  })
})

describe('dayKey and addDays', () => {
  it('use the local day', () => {
    expect(dayKey(october(5, 23, 59))).toBe('2026-10-05')
    expect(dayKey(october(18, 0, 1))).toBe('2026-10-18')
  })

  it('turn back into dates with fromDayKey', () => {
    expect(fromDayKey('2026-10-18')).toEqual(october(18))
    expect(dayKey(fromDayKey('2027-01-31'))).toBe('2027-01-31')
  })

  it('roll over months and years', () => {
    expect(dayKey(addDays(october(31, 12), 1))).toBe('2026-11-01')
    expect(dayKey(addDays(october(1, 12), -1))).toBe('2026-09-30')
    expect(dayKey(addDays(new Date(2026, 11, 31), 1))).toBe('2027-01-01')
  })
})

describe('dateTimeKey', () => {
  it('writes a local date and time the way a date-and-time box holds it, and reads back the same', () => {
    expect(dateTimeKey(october(28, 18))).toBe('2026-10-28T18:00')
    expect(dateTimeKey(october(5, 7, 5))).toBe('2026-10-05T07:05')
    expect(new Date(dateTimeKey(october(28, 18)))).toEqual(october(28, 18))
  })
})

describe('nextFreeSlot', () => {
  it("is today while today is free and the time hasn't come yet", () => {
    expect(nextFreeSlot([], october(18, 9), SIX_PM)).toEqual(october(18, 18))
  })

  it("moves to tomorrow once today's time has come", () => {
    expect(nextFreeSlot([], october(18, 18), SIX_PM)).toEqual(october(19, 18))
    expect(nextFreeSlot([], october(18, 21, 30), SIX_PM)).toEqual(october(19, 18))
  })

  it('skips days that already have a video', () => {
    const videos = [booked('2026-10-18'), booked('2026-10-19'), booked('2026-10-21')]
    expect(nextFreeSlot(videos, october(18, 9), SIX_PM)).toEqual(october(20, 18))
  })

  it('keeps the day of a failed upload for its retry', () => {
    expect(nextFreeSlot([booked('2026-10-18', 'failed')], october(18, 9), SIX_PM)).toEqual(october(19, 18))
  })

  it('ignores videos from past days', () => {
    expect(nextFreeSlot([booked('2026-10-17', 'live')], october(18, 9), SIX_PM)).toEqual(october(18, 18))
  })

  it('carries on into the next month', () => {
    expect(nextFreeSlot([booked('2026-10-31')], october(31, 9), SIX_PM)).toEqual(new Date(2026, 10, 1, 18))
  })
})

describe('beatInTitle', () => {
  it("finds the beat's name in the user's titles", () => {
    expect(beatInTitle('[FREE] Rich Amiri Type Beat - "Late Nights"')).toBe('Late Nights')
    expect(beatInTitle('[FREE] Ken Carson Type Beat - “Roadster” (prod. kriko)')).toBe('Roadster')
  })

  it('keeps a title without quotes whole', () => {
    expect(beatInTitle('Rich Amiri x Ken Carson Type Beat 2026')).toBe('Rich Amiri x Ken Carson Type Beat 2026')
  })
})

describe('scheduleFrom', () => {
  it('puts each video on the local day and time it went or goes live', () => {
    const at = october(29, 23, 30) // here; in UTC that can be another day
    expect(scheduleFrom([{ id: 'made-up', title: '[FREE] Rich Amiri Type Beat - "Late Nights"', at: at.toISOString(), status: 'scheduled' }])).toEqual([
      { beat: 'Late Nights', day: '2026-10-29', time: '23:30', status: 'scheduled' },
    ])
  })
})

describe('uploadSlot', () => {
  const videos = [booked('2026-10-28'), booked('2026-10-29')]

  it('takes the time picked in the beat details', () => {
    expect(uploadSlot('2026-10-30T15:30', videos, october(28, 9), SIX_PM)).toEqual({ at: october(30, 15, 30), moved: false })
  })

  it('takes the next free day at the daily time when none was picked', () => {
    expect(uploadSlot('', videos, october(28, 9), SIX_PM)).toEqual({ at: october(30, 18), moved: false })
  })

  it('moves a picked time that has gone, or is less than 15 minutes away, to the next free day', () => {
    expect(uploadSlot('2026-10-28T08:00', videos, october(28, 9), SIX_PM)).toEqual({ at: october(30, 18), moved: true })
    expect(uploadSlot('2026-10-30T09:10', [], october(30, 9), SIX_PM)).toEqual({ at: october(30, 18), moved: true })
  })

  it("skips today's slot when it's less than 15 minutes away", () => {
    expect(uploadSlot('', [], october(28, 17, 50), SIX_PM)).toEqual({ at: october(29, 18), moved: false })
    expect(uploadSlot('', [], october(28, 17, 40), SIX_PM)).toEqual({ at: october(28, 18), moved: false })
  })
})
