import { useCallback, useEffect, useState } from 'react'
import type { ScheduleResult } from '../../../shared/api'

// The channel's live and scheduled videos, read from YouTube by the main process. The screens that show them share
// one answer for a minute, so moving between them doesn't ask YouTube each time. A failed answer isn't kept, and
// forgetSchedule() drops a good one once something changes what YouTube would say (connecting, an upload).
let shared: { at: number; answer: Promise<ScheduleResult> } | null = null

export function forgetSchedule(): void {
  shared = null
}

function ask(): Promise<ScheduleResult> {
  if (shared && Date.now() - shared.at < 60_000) return shared.answer
  const asking = { at: Date.now(), answer: window.api.youTubeSchedule() }
  shared = asking
  void asking.answer.then((answer) => {
    if (!answer.ok && shared === asking) shared = null
  })
  return asking.answer
}

// The answer (null while YouTube is being asked), and a way to ask again.
export function useYouTubeSchedule(): { schedule: ScheduleResult | null; reload(): void } {
  const [schedule, setSchedule] = useState<ScheduleResult | null>(null)
  const [asked, setAsked] = useState(0) // goes up with each reload
  useEffect(() => {
    let current = true
    void ask().then((answer) => {
      if (current) setSchedule(answer)
    })
    return () => {
      current = false
    }
  }, [asked])
  const reload = useCallback(() => {
    forgetSchedule()
    setSchedule(null)
    setAsked((n) => n + 1)
  }, [])
  return { schedule, reload }
}
