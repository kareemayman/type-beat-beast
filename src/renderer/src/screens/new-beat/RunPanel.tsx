import { useState } from 'react'
import { CircleStop, Play, RotateCcw } from 'lucide-react'
import ConfirmButton from '../../components/ConfirmButton'
import TipButton from '../../components/TipButton'
import { overallProgress, type Phase, type StepState } from '../../lib/pipeline'
import { useSettings } from '../../lib/settings'
import { useToast } from '../../lib/toasts'
import styles from './RunPanel.module.css'

interface RunPanelProps {
  steps: StepState[]
  phase: Phase
  bpm: string // the beat's, for the tip ask's beast
  onRun(): void
  onNewBeat(): void
  onRetry(): void
  onStop(): void
  reduceMotion: boolean
}

export default function RunPanel({ steps, phase, bpm, onRun, onNewBeat, onRetry, onStop, reduceMotion }: RunPanelProps) {
  const { settings } = useSettings()
  const failed = phase === 'failed'
  const done = phase === 'done'
  const askTip = done && settings.askForTips
  const fraction = overallProgress(steps)
  const hint = phase === 'running' ? 'sit back, it’s cooking' : failed ? 'retry picks up where it stopped' : done ? 'clears the page for the next one' : 'or Ctrl + Enter'

  return (
    <section className={styles.panel} aria-label="Run">
      {phase === 'running' ? (
        <div role="status" className={styles.busy}>
          <span className={styles.disc} style={{ animation: reduceMotion ? 'none' : 'tbcSpin 1.8s linear infinite' }}>
            <span className={styles.grooves} />
            <span className={styles.hub} />
            <span className={styles.mark} />
          </span>
          <span className={styles.busyText}>
            <span>Cooking… {Math.round(fraction * 100)}%</span>
            <span className={styles.bar}>
              <span style={{ transform: `scaleX(${fraction.toFixed(3)})` }} />
            </span>
          </span>
        </div>
      ) : (
        <button className={styles.run} onClick={done ? onNewBeat : onRun}>
          <Play size={28} strokeWidth={3} />
          {done ? 'Cook another' : failed ? 'Start over' : 'Run it!'}
        </button>
      )}
      {phase === 'running' ? (
        <ConfirmButton
          className={styles.secondary}
          onConfirm={onStop}
          confirmLabel={
            <>
              <CircleStop size={18} strokeWidth={2.5} />
              Click again to stop
            </>
          }
        >
          <CircleStop size={18} strokeWidth={2.5} />
          Stop cooking
        </ConfirmButton>
      ) : askTip ? (
        <TipAsk bpm={bpm} reduceMotion={reduceMotion} />
      ) : (
        <button className={styles.secondary} onClick={onRetry} disabled={!failed}>
          <RotateCcw size={18} strokeWidth={2.5} />
          Retry failed step
        </button>
      )}
      {!askTip && <span className={styles.hint}>{hint}</span>}
    </section>
  )
}

// A done run asks for a tip in Retry's place (see lib/tipJar.ts).
function TipAsk({ bpm, reduceMotion }: { bpm: string; reduceMotion: boolean }) {
  const { update } = useSettings()
  const toast = useToast()
  const [fed, setFed] = useState(false)

  function neverAsk() {
    update({ askForTips: false })
    toast('info', 'Got it, no more asking. The tip jar stays in Settings.')
  }

  return (
    <>
      <TipButton bpm={bpm} reduceMotion={reduceMotion} onFeed={() => setFed(true)} />
      <span className={styles.hint}>{fed ? 'the beast says thanks!' : 'now the beast is hungry'}</span>
      <button className={styles.never} onClick={neverAsk}>
        Don't ask again
      </button>
    </>
  )
}
