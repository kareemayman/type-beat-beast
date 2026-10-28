// The daily YouTube slots: one video a day at the publish time, in local time. The Schedule screen shows
// them, and the YouTube step (Phase 4) books each new video into the next free one.

export type VideoStatus = 'live' | 'scheduled' | 'uploading' | 'failed'

export interface ScheduledVideo {
  beat: string
  day: string // the day it goes out, "YYYY-MM-DD" in local time
  time?: string // when on that day, "HH:MM" local time (the daily time when it isn't known)
  status: VideoStatus
  progress?: number // 0–100 while it uploads
  error?: string // why it failed
}

// A video on the user's channel, as the main process reads it from YouTube: live, or scheduled to go live.
export interface ChannelVideo {
  id: string
  title: string
  at: string // when it went or goes live, as YouTube gives it (an ISO time, UTC)
  status: 'live' | 'scheduled'
}

// The channel's videos as the Schedule screen's days: each on the day and at the time (local) it went or goes live.
export function scheduleFrom(videos: ChannelVideo[]): ScheduledVideo[] {
  return videos.map((video) => {
    const at = new Date(video.at)
    return { beat: beatInTitle(video.title), day: dayKey(at), time: formatTime({ hours: at.getHours(), minutes: at.getMinutes() }), status: video.status }
  })
}

// The beat's name in a video's title: what's in its last quotes, as the user's titles have it
// ([FREE] Rich Amiri Type Beat - "Late Nights"), or else the whole title.
export function beatInTitle(title: string): string {
  return /["“]([^"“”]+)["”][^"“”]*$/.exec(title)?.[1].trim() || title
}

export interface Time {
  hours: number
  minutes: number
}

// "18:00" or "7:05" (24-hour) → hours and minutes; null if it isn't a time.
export function parseTime(text: string): Time | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text.trim())
  return match ? { hours: Number(match[1]), minutes: Number(match[2]) } : null
}

// Midnight, `days` days after `date`. Counting calendar days (not 24-hour blocks) keeps daylight saving out of it.
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

// Hours and minutes → "18:00".
export function formatTime({ hours, minutes }: Time): string {
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

// "YYYY-MM-DD" in local time. (toISOString would give the UTC day, which can be a different one.)
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// A date and time the way a date-and-time box holds it: "YYYY-MM-DDTHH:MM" in local time. (new Date() reads it
// back as local time too.)
export function dateTimeKey(date: Date): string {
  return `${dayKey(date)}T${formatTime({ hours: date.getHours(), minutes: date.getMinutes() })}`
}

// The other way round: "YYYY-MM-DD" → that day at midnight, local time.
export function fromDayKey(day: string): Date {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

// When a day's video goes out: that day at the publish time.
export function slotOn(day: Date, time: Time): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.hours, time.minutes)
}

// When an upload goes live: the time picked in the beat details ("YYYY-MM-DDTHH:MM", local), or else the next free
// day at the daily time. YouTube needs the time ahead, so one less than 15 minutes away, or gone by the time the run
// reaches the upload, moves to the next free day too (`moved` says so).
export function uploadSlot(picked: string, videos: ScheduledVideo[], now: Date, time: Time): { at: Date; moved: boolean } {
  const soon = new Date(now.getTime() + 15 * 60_000)
  const chosen = picked ? new Date(picked) : null
  if (chosen && chosen > soon) return { at: chosen, moved: false }
  return { at: nextFreeSlot(videos, soon, time), moved: chosen !== null }
}

// The first slot that's still ahead and has no video on its day. A failed upload keeps its day, so its
// retry can still go out then.
export function nextFreeSlot(videos: ScheduledVideo[], now: Date, time: Time): Date {
  const taken = new Set(videos.map((video) => video.day))
  // Each video fills one day, so a free one turns up within videos.length + 2 days.
  for (let i = 0; ; i++) {
    const slot = slotOn(addDays(now, i), time)
    if (slot > now && !taken.has(dayKey(slot))) return slot
  }
}
