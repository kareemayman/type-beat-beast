import { useEffect, useState, type CSSProperties } from 'react'
import { Activity, ChevronDown, CircleAlert, CircleCheck, CircleStop, Disc3, ExternalLink, FolderOpen, Hand, type LucideIcon } from 'lucide-react'
import { STEP_IDS, type RunRecord } from '../../../shared/history'
import { addDays, dayKey, formatTime } from '../../../shared/schedule'
import { coverStripes, type Beat } from '../lib/beat'
import { STEPS, displayStatus, mmss, type Pipeline, type StepStatus } from '../lib/pipeline'
import styles from './History.module.css'

// One dot per pipeline step.
type Dot = 'done' | 'running' | 'needs' | 'failed' | 'empty'
const DOT_COLOR: Record<Dot, string> = { done: 'var(--green)', running: 'var(--orange)', needs: 'var(--sky)', failed: 'var(--rose)', empty: 'var(--card2)' }
const STEP_DOT: Record<StepStatus, Dot> = { done: 'done', running: 'running', needs: 'needs', failed: 'failed', queued: 'empty', skipped: 'empty' }
// A step's log with nothing in it says where the step stands instead.
const QUIET: Record<StepStatus, string> = { queued: 'Not run', skipped: 'Skipped: stems were off', running: 'Running…', needs: 'Waiting for your OK', done: 'Done', failed: 'Failed' }
const TIDY_STEP = STEPS.findIndex((step) => step.id === 'tidy')

interface Result {
  color: string
  icon: LucideIcon
  label: string
}

interface Step {
  status: StepStatus
  seconds: number
  log: string[]
  error?: string
}

interface Row {
  key: string
  beat: string
  meta: string
  when: string
  seconds: number | null // how long the run took; null before it starts
  art: string // CSS background for the thumbnail
  steps: Step[] // for the dots and the log
  result: Result
  links: { label: string; url: string }[]
  onOpen(): void
}

const TILTS = ['-0.4deg', '0.3deg', '-0.2deg', '0.4deg', '-0.3deg', '0.2deg']
const clock = (date: Date) => formatTime({ hours: date.getHours(), minutes: date.getMinutes() })
const weekday = (date: Date) => date.toLocaleDateString('en-GB', { weekday: 'short' }) // "Mon"
const total = (steps: Step[]) => steps.reduce((sum, step) => sum + step.seconds, 0)

// "Today, 17:58", "Yesterday, 21:14" or "Fri 16 Oct, 16:05".
function when(date: Date, now: Date): string {
  if (dayKey(date) === dayKey(now)) return `Today, ${clock(date)}`
  if (dayKey(date) === dayKey(addDays(now, -1))) return `Yesterday, ${clock(date)}`
  return `${date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${clock(date)}`
}

// What became of a recorded run: its video's place on the schedule, or where it stopped.
function recordResult(record: RunRecord, now: Date): Result {
  if (record.result === 'done') {
    const at = record.video ? new Date(record.video.publishAt) : null
    const label = !at ? 'Done' : at <= now ? 'Live on YouTube' : `Scheduled · ${weekday(at)} ${clock(at)}`
    return { color: 'var(--green)', icon: CircleCheck, label }
  }
  const i = Math.max(0, STEP_IDS.findIndex((id) => record.steps[id].status !== 'done' && record.steps[id].status !== 'skipped'))
  const status = record.steps[STEP_IDS[i]].status
  if (status === 'failed') return { color: 'var(--rose)', icon: CircleAlert, label: `${STEPS[i].short} failed` }
  if (status === 'needs') return { color: 'var(--sky)', icon: Hand, label: 'Stopped at the review' }
  return { color: 'var(--yellow)', icon: CircleStop, label: `Stopped at ${STEPS[i].short}` }
}

function recordRow(record: RunRecord, now: Date): Row {
  const steps = STEP_IDS.map((id) => record.steps[id])
  return {
    key: record.id,
    beat: record.beatName,
    meta: [`${record.bpm} BPM`, record.key, record.collabs.length ? `with ${record.collabs.join(', ')}` : ''].filter(Boolean).join(' · '),
    when: when(new Date(record.started), now),
    seconds: total(steps),
    art: coverStripes(record.beatName),
    steps,
    result: recordResult(record, now),
    links: [
      ...(record.beatStarsLink ? [{ label: 'On BeatStars', url: record.beatStarsLink }] : []),
      ...(record.video ? [{ label: 'In YouTube Studio', url: `https://studio.youtube.com/video/${record.video.id}/edit` }] : []),
    ],
    // The .flp: in the beat folder once the run was tidied, otherwise where it was.
    onOpen: () => window.api.showInFolder(record.project),
  }
}

interface HistoryProps {
  beat: Beat // the beat on the New beat screen, shown live at the top
  pipeline: Pipeline
}

export default function History({ beat, pipeline }: HistoryProps) {
  const [records, setRecords] = useState<RunRecord[] | null>(null)
  const [unreadable, setUnreadable] = useState('')
  const [open, setOpen] = useState<string | null>(null) // the row showing its log
  const now = new Date()
  const { steps, phase, current } = pipeline

  // The main process keeps the runs. They're read again whenever the run on New beat moves on, so one that just
  // finished shows up.
  useEffect(() => {
    let shown = true
    window.api.history().then(
      (list) => shown && setRecords(list),
      (error: unknown) => shown && setUnreadable(error instanceof Error ? error.message : String(error)),
    )
    return () => {
      shown = false
    }
  }, [phase])

  const rows: Row[] = []
  // The beat on New beat, as it goes. Once it's done, its record below takes over.
  if (beat.fileName && phase !== 'done') {
    const result: Record<Exclude<typeof phase, 'done'>, Result> = {
      idle: { color: 'var(--yellow)', icon: Disc3, label: 'Ready to run' },
      running: { color: 'var(--orange)', icon: Activity, label: 'Cooking now' },
      needs: { color: 'var(--sky)', icon: Hand, label: 'Waiting on you' },
      failed: { color: 'var(--rose)', icon: CircleAlert, label: `${STEPS[current].short} failed` },
    }
    const started = steps[0].startedAt
    const live = steps.map((step, i) => ({ ...step, status: displayStatus(step, i, beat.stems), log: step.log ?? [] }))
    rows.push({
      key: 'current',
      beat: beat.name || beat.fileName,
      meta: [beat.bpm && `${beat.bpm} BPM`, beat.key].filter(Boolean).join(' · '),
      when: started ? when(new Date(started), now) : 'Not run yet',
      seconds: started ? total(live) : null,
      art: beat.cover ? `center / cover no-repeat url("${beat.cover.url}")` : coverStripes(beat.name || beat.fileName),
      steps: live,
      result: result[phase],
      links: [],
      onOpen: () => window.api.showInFolder(steps[TIDY_STEP].flp ?? beat.path),
    })
  }
  // Runs still going are the one above, or another copy of the app's.
  for (const record of records ?? []) if (record.result !== 'running') rows.push(recordRow(record, now))

  return (
    <div className={styles.page}>
      <header>
        <h1 className={styles.title}>History</h1>
        <div className={styles.sub}>Every beat that went through the pipeline.</div>
      </header>

      <div className={styles.list}>
        {rows.map((row, i) => {
          const done = row.steps.filter((step) => step.status === 'done').length
          const expanded = open === row.key
          return (
            // An open log sits straight, so its lines are easy to read.
            <div key={row.key} className={styles.run} style={{ '--tilt': expanded ? '0deg' : TILTS[i % TILTS.length] } as CSSProperties}>
              <div className={styles.row}>
                <span className={styles.art} style={{ background: row.art }} />
                <button className={styles.titles} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : row.key)}>
                  <span className={styles.names}>
                    <span className={styles.beat}>{row.beat}</span>
                    <span className={styles.meta}>{[row.when, row.meta].filter(Boolean).join(' · ')}</span>
                  </span>
                  <ChevronDown size={18} strokeWidth={2.5} className={styles.chevron} />
                </button>
                <span className={styles.dots} role="img" aria-label={`${done} of ${row.steps.length} steps done`}>
                  {row.steps.map((step, j) => (
                    <span key={STEPS[j].id} title={STEPS[j].short} style={{ background: DOT_COLOR[STEP_DOT[step.status]] }} />
                  ))}
                </span>
                <span className={styles.result} style={{ background: row.result.color }}>
                  <row.result.icon size={15} strokeWidth={2.75} />
                  <span>{row.result.label}</span>
                </span>
                <span className={styles.time}>{row.seconds === null ? '—' : mmss(row.seconds)}</span>
                <button className={styles.open} onClick={row.onOpen}>
                  <FolderOpen size={16} strokeWidth={2.5} />
                  Open folder
                </button>
              </div>

              {expanded && (
                <div className={styles.details}>
                  {row.links.length > 0 && (
                    <div className={styles.links}>
                      {row.links.map((link) => (
                        <a key={link.url} className={styles.link} href={link.url} target="_blank" rel="noreferrer">
                          <ExternalLink size={14} strokeWidth={2.5} />
                          {link.label}
                        </a>
                      ))}
                    </div>
                  )}
                  <ol className={styles.steps}>
                    {row.steps.map((step, j) => {
                      const Icon = STEPS[j].icon
                      const quiet = !step.log.length && !step.error
                      return (
                        <li key={STEPS[j].id} className={styles.step}>
                          <span className={styles.stepName}>
                            <span className={styles.stepDot} style={{ background: DOT_COLOR[STEP_DOT[step.status]] }} />
                            <Icon size={15} strokeWidth={2.5} />
                            {STEPS[j].short}
                          </span>
                          <span className={styles.stepLines}>
                            {step.log.map((line, k) => (
                              <span key={k}>{line}</span>
                            ))}
                            {step.error && <span className={styles.fail}>{step.error}</span>}
                            {quiet && <span className={styles.quiet}>{QUIET[step.status]}</span>}
                          </span>
                          <span className={styles.stepTime}>{step.seconds ? mmss(step.seconds) : ''}</span>
                        </li>
                      )
                    })}
                  </ol>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {unreadable ? (
        <p className={styles.note}>Couldn't read the past runs: {unreadable}</p>
      ) : (
        records && !rows.length && <p className={styles.note}>No runs yet. Cook a beat and it lands here.</p>
      )}
    </div>
  )
}
