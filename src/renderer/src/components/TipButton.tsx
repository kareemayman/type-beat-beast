import { useState } from 'react'
import { beatSeconds } from '../lib/beat'
import { TIP_JAR } from '../lib/tipJar'
import styles from './TipButton.module.css'

interface TipButtonProps {
  bpm: string // the beat's, so the beast moves in time; anything that isn't a BPM means 140
  reduceMotion: boolean
  compact?: boolean // the size for a row in Settings
  onFeed?(): void
}

// The tip jar's button (see lib/tipJar.ts): a violet beast peeks up from the bottom, bobs every other beat and drools
// every two bars. It pops up with its mouth open when the pointer reaches for the button, and gulps when it's clicked,
// as the link opens Ko-fi in the browser.
export default function TipButton({ bpm, reduceMotion: rm, compact = false, onFeed }: TipButtonProps) {
  const [feeds, setFeeds] = useState(0)
  const beat = beatSeconds(bpm)
  const bob = (delay: number) => `tbmBob ${(beat * 2).toFixed(3)}s ease-in-out ${delay}ms infinite`
  const blink = rm ? 'none' : 'tbmEye 4s infinite'

  function feed() {
    setFeeds((count) => count + 1)
    onFeed?.()
  }

  return (
    <a className={`${styles.button} ${compact ? styles.compact : ''} ${rm ? styles.still : ''}`} href={TIP_JAR} target="_blank" rel="noreferrer" onClick={feed}>
      <span className={styles.beast} aria-hidden="true">
        {/* Keyed by the clicks, so each one starts the gulp over; the bob picks up again once it's done. */}
        <span key={feeds} className={styles.bob} style={{ animation: rm ? 'none' : feeds ? `tbcBounce 520ms cubic-bezier(.3,0,.3,1), ${bob(520)}` : bob(0) }}>
          <i className={`${styles.horn} ${styles.left}`} />
          <i className={`${styles.horn} ${styles.right}`} />
          <span className={styles.head}>
            <i className={`${styles.eye} ${styles.left}`} style={{ animation: blink }}>
              <b />
            </i>
            <i className={`${styles.eye} ${styles.right}`} style={{ animation: blink }}>
              <b />
            </i>
            <i className={styles.mouth}>
              <b />
            </i>
          </span>
          <i className={styles.drool} style={{ animation: rm ? 'none' : `tbmDrool ${(beat * 8).toFixed(3)}s ease-in infinite` }} />
          {feeds > 0 && !rm && (
            <span className={styles.hearts}>
              <i style={{ animation: 'tbcZ 1.1s ease-out both' }}>♥</i>
              <i style={{ animation: 'tbcZ 1.1s ease-out 160ms both' }}>♥</i>
            </span>
          )}
        </span>
      </span>
      <span className={styles.label}>
        <span className={styles.main}>{feeds ? 'Thank you!' : 'Feed the beast'}</span>
        <span className={styles.sub}>it runs on coffee</span>
      </span>
    </a>
  )
}
