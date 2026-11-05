import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, CircleAlert, CircleCheck, Copy, FolderOpen, Hand, Handshake, LoaderCircle, LogIn, LogOut, MicVocal, Plug, TriangleAlert, Undo2, X, type LucideIcon } from 'lucide-react'
import type { BeatStarsSession, FlStudioStatus, YouTubeAccount } from '../../../shared/api'
import { DEFAULT_SETTINGS } from '../../../shared/settings'
import { credits, videoDescription, videoTitle, type VideoValues } from '../../../shared/youtube'
import Card from '../components/Card'
import ConfirmButton from '../components/ConfirmButton'
import TipButton from '../components/TipButton'
import { Segmented, Switch } from '../components/controls'
import { videoValues, type Beat } from '../lib/beat'
import { useMediaQuery, useReducedMotion } from '../lib/environment'
import { useSettings } from '../lib/settings'
import { useToast } from '../lib/toasts'
import { forgetSchedule } from '../lib/youtubeSchedule'
import styles from './Settings.module.css'

// Every quarter hour of the day, "00:00" to "23:45".
const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

// What the previews show for the BeatStars link, which only exists once BeatStars has published.
const LINK_STAND_IN = 'https://bsta.rs/fLWlVt'

// A text setting typed into freely, saved when the box is left (or on Enter, for one line). Saving each key
// wouldn't work: the settings trim "Rich " to "Rich" before the next word is typed.
function DraftText({ value, label, placeholder, multiline, className, onSave }: { value: string; label: string; placeholder?: string; multiline?: boolean; className: string; onSave(value: string): void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value]) // a reset, or a change from another window, shows here
  const save = () => {
    if (draft !== value) onSave(draft)
  }
  return multiline ? (
    <textarea className={className} value={draft} aria-label={label} rows={9} onChange={(e) => setDraft(e.target.value)} onBlur={save} />
  ) : (
    <input className={className} value={draft} aria-label={label} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  )
}

// One setting: what it is on the left, its control on the right.
function Row({ title, sub, className = '', children }: { title: string; sub?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.row} ${className}`}>
      <div className={styles.rowText}>
        <div className={styles.rowTitle}>{title}</div>
        {sub && <div className={styles.rowSub}>{sub}</div>}
      </div>
      {children}
    </div>
  )
}

// The BeatStars card's states: a session answer from the main process, or something in progress.
type BeatStarsCard = BeatStarsSession | 'checking' | 'loggingIn' | 'loggingOut'

function beatStarsLook(bs: BeatStarsCard): { tone: string; icon: LucideIcon; title: string; sub: string } {
  if (bs === 'checking') return { tone: 'muted', icon: LoaderCircle, title: 'Checking…', sub: "Looking at the app's own Chrome profile." }
  if (bs === 'loggingIn') return { tone: 'sky', icon: Hand, title: 'Your turn', sub: 'Log in in the Chrome window. Close it once your dashboard shows.' }
  if (bs === 'loggingOut') return { tone: 'muted', icon: LoaderCircle, title: 'Logging out…', sub: "Clearing the app's Chrome profile." }
  if (!bs.ok) return { tone: 'rose', icon: CircleAlert, title: "Couldn't check", sub: bs.error }
  return bs.loggedIn
    ? { tone: 'green', icon: CircleCheck, title: 'Logged in', sub: 'Uploads reuse this session.' }
    : { tone: 'yellow', icon: TriangleAlert, title: 'Not logged in', sub: 'Log in once so uploads can run.' }
}

// The YouTube card's states: an answer from the main process, or something in progress.
type YouTubeCard = YouTubeAccount | 'checking' | 'connecting' | 'disconnecting'

// "Mon 2 Nov, 18:40", kept on one line
const when = (ms: number) => {
  const date = new Date(ms)
  const text = `${date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  return text.replaceAll(' ', ' ')
}

function youTubeLook(yt: YouTubeCard): { tone: string; icon: LucideIcon; title: string; sub: string } {
  if (yt === 'checking') return { tone: 'muted', icon: LoaderCircle, title: 'Checking…', sub: 'Asking Google whether the sign-in still works.' }
  if (yt === 'connecting') return { tone: 'sky', icon: Hand, title: 'Your turn', sub: 'Sign in with Google in your browser, then come back here.' }
  if (yt === 'disconnecting') return { tone: 'muted', icon: LoaderCircle, title: 'Disconnecting…', sub: 'Google forgets the sign-in too.' }
  if (!yt.ok) return { tone: 'rose', icon: CircleAlert, title: "Couldn't check", sub: yt.error }
  if (yt.connected) return { tone: 'green', icon: Plug, title: 'Connected', sub: yt.until ? `Videos upload here · sign-in ends ${when(yt.until)}` : 'Videos upload here' }
  const sub = yt.note ?? (yt.hasKey ? 'Sign in with Google once so videos can upload.' : 'Connect asks for your Google key file first (client_secret_….json).')
  return { tone: 'yellow', icon: TriangleAlert, title: 'Not connected', sub }
}

// Built card by card from the design. Every change saves right away (see lib/settings.tsx).
export default function Settings({ beat }: { beat: Beat }) {
  const { settings, update } = useSettings()
  const toast = useToast()
  const [fl, setFl] = useState<FlStudioStatus | null>(null) // null while it's looking
  const [bs, setBs] = useState<BeatStarsCard>('checking')
  const [yt, setYt] = useState<YouTubeCard>('checking')
  const [copying, setCopying] = useState(false)
  const [tagDraft, setTagDraft] = useState('')
  const [collabDraft, setCollabDraft] = useState({ name: '', account: '' })
  const [descriptionView, setDescriptionView] = useState<'template' | 'preview'>('template')

  // The YouTube previews use the beat on the New beat screen, or roadster when none is loaded.
  const example: VideoValues = beat.fileName
    ? { ...videoValues(beat, settings.producerName, LINK_STAND_IN), artist: settings.artist }
    : { beatName: 'roadster', artist: settings.artist, bpm: '140', key: 'D#min', credits: credits(settings.producerName, []), beatStarsLink: LINK_STAND_IN }

  // FL Studio is looked up each time Settings opens, so a moved or reinstalled FL shows up here.
  useEffect(() => {
    let current = true
    void window.api.findFlStudio().then((status) => {
      if (current) setFl(status)
    })
    return () => {
      current = false
    }
  }, [])

  // The BeatStars session is checked each time Settings opens, like FL Studio.
  useEffect(() => {
    let current = true
    void window.api.beatStarsSession().then((session) => {
      if (current) setBs(session)
    })
    return () => {
      current = false
    }
  }, [])

  async function logInToBeatStars() {
    setBs('loggingIn')
    const session = await window.api.logInToBeatStars()
    setBs(session)
    if (!session.ok) toast('failed', session.error)
    else if (session.loggedIn) toast('done', 'BeatStars session saved.')
    else toast('info', 'Not in yet. Log in, then wait for your BeatStars dashboard (click "Continue to app" if it shows) before closing the window.')
  }

  async function logOutOfBeatStars() {
    setBs('loggingOut')
    const session = await window.api.logOutOfBeatStars()
    setBs(session)
    if (!session.ok) toast('failed', session.error)
  }

  const bsLook = beatStarsLook(bs)

  // The YouTube sign-in is checked each time Settings opens too.
  useEffect(() => {
    let current = true
    void window.api.youTubeAccount().then((account) => {
      if (current) setYt(account)
    })
    return () => {
      current = false
    }
  }, [])

  async function connectYouTube() {
    setYt('connecting')
    const account = await window.api.connectYouTube()
    if (!account.ok) {
      toast('failed', account.error)
      setYt(await window.api.youTubeAccount())
      return
    }
    setYt(account)
    if (!account.connected) return
    forgetSchedule() // the Schedule screen reads the newly connected channel
    toast('done', `YouTube connected: ${account.channel.title}.`)
    if (!settings.videoDetails) void copyVideoDetails() // the first time, straight away
  }

  // The latest video's tags, category and playlists, which every upload sends (see CLAUDE.md).
  async function copyVideoDetails() {
    setCopying(true)
    const result = await window.api.latestVideoDetails()
    setCopying(false)
    if (!result.ok) {
      toast('failed', result.error)
      return
    }
    update({ videoDetails: result.details })
    toast('done', `Upload details copied from "${result.details.from.title}".`)
  }

  async function disconnectYouTube() {
    setYt('disconnecting')
    setYt(await window.api.disconnectYouTube())
    forgetSchedule()
  }

  const ytLook = youTubeLook(yt)
  const channel = typeof yt === 'object' && yt.ok && yt.connected ? yt.channel : null
  const details = settings.videoDetails

  async function browseFl() {
    const status = await window.api.pickFlStudio()
    if (!status) return // the dialog was closed
    if (status.ok) setFl(status)
    else toast('failed', status.error)
  }

  async function browseOutput() {
    const folder = await window.api.pickOutputFolder()
    if (folder) update({ outputFolder: folder })
  }
  // Windows' own animation switch wins over "Full" (see useReducedMotion).
  const windowsReducesMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const reduceMotion = useReducedMotion() // for the tip jar's beast

  function addTag() {
    const name = tagDraft.trim()
    if (name && !settings.tagNames.some((tag) => tag.toLowerCase() === name.toLowerCase())) update({ tagNames: [...settings.tagNames, name] })
    setTagDraft('')
  }

  // A spelling and its BeatStars username; a spelling that's already there gets the new username.
  function addCollabAccount() {
    const name = collabDraft.name.trim()
    const account = collabDraft.account.trim().replace(/^@+/, '')
    if (!name || !account) return
    update({ collabAccounts: [...settings.collabAccounts.filter((entry) => entry.name.toLowerCase() !== name.toLowerCase()), { name, account }] })
    setCollabDraft({ name: '', account: '' })
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>Settings</h1>
        <div className={styles.sub}>Changes save as you go.</div>
      </header>

      <div className={styles.columns}>
        <div className={styles.column}>
          <Card sticker="Paths" stickerColor="var(--orange)" className={`${styles.card} ${styles.paths}`}>
            <div className={styles.path}>
              <span className={styles.rowTitle}>FL Studio</span>
              <div className={styles.pathLine}>
                <span className={styles.pathBox} title={fl?.ok ? fl.path : undefined}>
                  {fl?.ok ? fl.path : fl ? 'Not found' : 'Looking…'}
                </span>
                <button className={styles.browse} onClick={browseFl}>
                  <FolderOpen size={16} strokeWidth={2.5} />
                  Browse
                </button>
              </div>
              <span className={styles.status} data-state={!fl ? 'looking' : fl.ok ? 'ok' : 'error'}>
                {!fl ? (
                  'Looking for FL Studio…'
                ) : fl.ok ? (
                  <>
                    <CircleCheck size={16} strokeWidth={2.75} />
                    Found it · FL Studio {fl.version}
                  </>
                ) : (
                  <>
                    <CircleAlert size={16} strokeWidth={2.75} />
                    {fl.error}
                  </>
                )}
              </span>
            </div>

            <div className={styles.path}>
              <span className={styles.rowTitle}>
                Output folder <span className={styles.pathHint}>· one folder per beat</span>
              </span>
              <div className={styles.pathLine}>
                <span className={styles.pathBox} title={settings.outputFolder || undefined}>
                  {settings.outputFolder ? (
                    <>
                      {settings.outputFolder}
                      <span className={styles.pathHint}>\{'{beat name}'}</span>
                    </>
                  ) : (
                    'Next to each .flp'
                  )}
                </span>
                <button className={styles.browse} onClick={browseOutput}>
                  <FolderOpen size={16} strokeWidth={2.5} />
                  Browse
                </button>
              </div>
              {settings.outputFolder ? (
                <button className={styles.reset} onClick={() => update({ outputFolder: '' })}>
                  <Undo2 size={14} strokeWidth={2.75} />
                  Back to next to each .flp
                </button>
              ) : (
                <span className={styles.status}>Each beat gets a folder beside its .flp.</span>
              )}
            </div>
          </Card>

          <Card sticker="Quality" stickerColor="var(--violet)" className={styles.card}>
            <Row title="WAV + stems" sub="Untagged renders">
              <Segmented
                label="WAV bit depth"
                value={settings.wavBits}
                options={[
                  ['16', '16-bit'],
                  ['24', '24-bit'],
                  ['32f', '32 float'],
                ]}
                onChange={(wavBits) => update({ wavBits })}
              />
            </Row>
            <Row title="Tagged MP3">
              <Segmented
                label="MP3 bitrate"
                value={settings.mp3Rate}
                options={[
                  ['192', '192'],
                  ['256', '256'],
                  ['320', '320 kbps'],
                ]}
                onChange={(mp3Rate) => update({ mp3Rate })}
              />
            </Row>
            <Row title="YouTube video" sub="What fills the frame around the cover">
              <Segmented
                label="YouTube video background"
                value={settings.videoLook}
                options={[
                  ['blur', 'Blurred'],
                  ['bars', 'Black bars'],
                ]}
                onChange={(videoLook) => update({ videoLook })}
              />
            </Row>
          </Card>

          {/* What every new beat starts with; the Options card on New beat can still change them for one beat. */}
          <Card sticker="Defaults" stickerColor="var(--green)" className={styles.card}>
            <Row title="Upload stems" sub="Packs a RAR and attaches it">
              <Switch label="Upload stems" checked={settings.stems} onChange={(stems) => update({ stems })} />
            </Row>
            <Row title="BeatStars file" sub="Reuse WAV lets BeatStars add its own tag">
              <Segmented
                label="BeatStars file"
                value={settings.bsFile}
                options={[
                  ['mp3', 'Tagged MP3'],
                  ['wav', 'Reuse WAV'],
                ]}
                onChange={(bsFile) => update({ bsFile })}
              />
            </Row>
            <Row title="Free download" sub="Tagged MP3 on BeatStars">
              <Switch label="Free download" checked={settings.freeDownload} onChange={(freeDownload) => update({ freeDownload })} />
            </Row>
          </Card>

          {/* The names Tag detection trusts first (see CLAUDE.md). Running a beat adds its tag track's name. */}
          <Card sticker="Tags" stickerColor="var(--yellow)" className={`${styles.card} ${styles.tags}`}>
            <p className={styles.note}>A mixer track with one of these names gets picked as the voice tag. Otherwise the app guesses.</p>
            <div className={styles.chips}>
              {settings.tagNames.length ? (
                settings.tagNames.map((name) => (
                  <span key={name} className={styles.chip}>
                    <MicVocal size={14} strokeWidth={2.75} />
                    <span className={styles.chipName}>{name}</span>
                    <button aria-label={`Forget ${name}`} title={`Forget ${name}`} onClick={() => update({ tagNames: settings.tagNames.filter((tag) => tag !== name) })}>
                      <X size={14} strokeWidth={3} />
                    </button>
                  </span>
                ))
              ) : (
                <span className={styles.none}>None yet. Running a beat adds its tag track's name here.</span>
              )}
            </div>
            <input
              className={styles.addTag}
              value={tagDraft}
              placeholder="Add a track name, press Enter"
              aria-label="Add tag track name"
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addTag()}
            />
          </Card>

          <Card sticker="Appearance" stickerColor="#F4F7FB" className={styles.card}>
            <Row title="Theme" sub="System follows Windows">
              <Segmented
                label="Theme"
                value={settings.themePref}
                options={[
                  ['dark', 'Dark'],
                  ['light', 'Light'],
                  ['system', 'System'],
                ]}
                onChange={(themePref) => update({ themePref })}
              />
            </Row>
            <Row title="Motion" sub={windowsReducesMotion ? 'Animation effects are off in Windows, so it stays reduced' : 'Reduced swaps bounces for fades'}>
              <Segmented
                label="Motion"
                value={settings.motion}
                options={[
                  ['full', 'Full'],
                  ['reduced', 'Reduced'],
                ]}
                onChange={(motion) => update({ motion })}
              />
            </Row>
          </Card>

          {/* The tip jar (lib/tipJar.ts), written up as a beat lease. Nothing in the app is locked behind a tip. */}
          <Card sticker="Tip jar" stickerColor="var(--orange)" className={styles.card}>
            <Row title="Free Lease · $0" sub="Every feature. No strings, no tag.">
              <span className={styles.pill} data-tone="green">
                <CircleCheck size={15} strokeWidth={2.75} />
                Yours
              </span>
            </Row>
            <Row title="Coffee Lease · 1 coffee" sub="Same app, happier dev." className={styles.tipRow}>
              <TipButton compact bpm={beat.bpm} reduceMotion={reduceMotion} />
            </Row>
            <Row title="Exclusive" sub="It's open source, so everyone gets this one.">
              <span className={styles.pill} data-tone="muted">
                Not for sale
              </span>
            </Row>
            <Row title="Ask after a run" sub="Once every step is done. Never mid-run.">
              <Switch label="Ask after a run" checked={settings.askForTips} onChange={(askForTips) => update({ askForTips })} />
            </Row>
          </Card>
        </div>

        {/* Publishing: YouTube, BeatStars and its collabs. */}
        <div className={styles.column}>
          <Card sticker="YouTube" stickerColor="var(--rose)" className={styles.card}>
            {/* Google's sign-in happens in the browser; the login stays in the main process (src/main/youtubeAccount.ts). */}
            {channel ? (
              <div className={`${styles.row} ${styles.accountRow}`}>
                <span className={styles.avatar} aria-hidden="true">
                  {channel.title.charAt(0).toUpperCase()}
                </span>
                <div className={styles.rowText}>
                  <div className={styles.channel}>{channel.title}</div>
                  <div className={styles.rowSub}>{ytLook.sub}</div>
                </div>
                <span className={styles.pill} data-tone={ytLook.tone}>
                  <ytLook.icon size={15} strokeWidth={2.75} />
                  {ytLook.title}
                </span>
                <ConfirmButton className={styles.quiet} onConfirm={disconnectYouTube} confirmLabel="Click again">
                  Disconnect
                </ConfirmButton>
              </div>
            ) : (
              <div className={`${styles.row} ${styles.accountRow}`}>
                <span className={styles.pill} data-tone={ytLook.tone}>
                  <ytLook.icon size={15} strokeWidth={2.75} />
                  {ytLook.title}
                </span>
                <span className={styles.accountSub}>{ytLook.sub}</span>
                {yt === 'connecting' ? (
                  <button className={styles.action} onClick={() => window.api.cancelYouTube()}>
                    <X size={16} strokeWidth={2.5} />
                    Cancel
                  </button>
                ) : (
                  <button className={styles.action} data-primary="true" disabled={typeof yt === 'string'} onClick={connectYouTube}>
                    <LogIn size={16} strokeWidth={2.5} />
                    Connect
                  </button>
                )}
              </div>
            )}
            <Row title="Daily publish time" sub="One video a day, at this time on this PC's clock." className={styles.timeRow}>
              <label className={styles.time}>
                <span className={styles.timeCaption}>Daily at</span>
                <select
                  className={styles.timeSelect}
                  value={settings.publishTime}
                  aria-label="Daily publish time"
                  onChange={(e) => update({ publishTime: e.target.value })}
                >
                  {TIMES.map((time) => (
                    <option key={time}>{time}</option>
                  ))}
                </select>
                <ChevronDown className={styles.chevron} size={18} strokeWidth={3} />
              </label>
            </Row>

            {/* The video's text (see CLAUDE.md, "YouTube title" and "YouTube description"). The artist and the title
                can be changed for one beat in its More card; the description only here. */}
            <div className={styles.path}>
              <div className={styles.rowTitle}>
                Artist <span className={styles.pathHint}>· the X in “X Type Beat”, in both titles</span>
              </div>
              <DraftText className={styles.textBox} label="Artist" value={settings.artist} onSave={(artist) => update({ artist })} />
            </div>
            <div className={styles.path}>
              <div className={styles.rowTitle}>
                Producer name <span className={styles.pathHint}>· you, in the description's {'{credits}'}</span>
              </div>
              <DraftText
                className={styles.textBox}
                label="Producer name"
                placeholder="Your producer name"
                value={settings.producerName}
                onSave={(producerName) => update({ producerName })}
              />
            </div>
            <div className={styles.path}>
              <div className={styles.rowTitle}>
                Video title <span className={styles.pathHint}>· {'{beatName}'} {'{artist}'}</span>
              </div>
              <DraftText className={styles.textBox} label="Video title template" value={settings.videoTitle} onSave={(videoTitle) => update({ videoTitle })} />
              <span className={styles.preview}>{videoTitle(settings.videoTitle, example)}</span>
              {settings.videoTitle !== DEFAULT_SETTINGS.videoTitle && (
                <button className={styles.reset} onClick={() => update({ videoTitle: DEFAULT_SETTINGS.videoTitle })}>
                  <Undo2 size={14} strokeWidth={2.75} />
                  Back to the original title
                </button>
              )}
            </div>
            <div className={styles.path}>
              <div className={styles.descriptionHead}>
                <div className={styles.rowTitle}>
                  Description <span className={styles.pathHint}>· {'{beatStarsLink}'} {'{credits}'} {'{key}'} {'{bpm}'}</span>
                </div>
                <Segmented
                  label="Description view"
                  value={descriptionView}
                  options={[
                    ['template', 'Template'],
                    ['preview', 'Preview'],
                  ]}
                  onChange={(view) => setDescriptionView(view)}
                />
              </div>
              {descriptionView === 'template' ? (
                <DraftText multiline className={styles.textArea} label="Description template" value={settings.videoDescription} onSave={(videoDescription) => update({ videoDescription })} />
              ) : (
                <pre className={styles.previewBox}>{videoDescription(settings.videoDescription, example)}</pre>
              )}
              {settings.videoDescription !== DEFAULT_SETTINGS.videoDescription && (
                <button className={styles.reset} onClick={() => update({ videoDescription: DEFAULT_SETTINGS.videoDescription })}>
                  <Undo2 size={14} strokeWidth={2.75} />
                  Back to the original description
                </button>
              )}
            </div>

            {/* What every upload sends besides its text, copied from the latest video (see CLAUDE.md, "YouTube tags,
                category and playlist"). */}
            <div className={styles.path}>
              <div className={styles.descriptionHead}>
                <div className={styles.rowTitle}>
                  Upload details <span className={styles.pathHint}>· tags, category, playlist</span>
                </div>
                <button className={styles.action} data-primary={!details} disabled={!channel || copying} onClick={copyVideoDetails}>
                  <Copy size={16} strokeWidth={2.5} />
                  {copying ? 'Copying…' : details ? 'Copy again' : 'Copy from latest video'}
                </button>
              </div>
              {details ? (
                <details className={styles.tagList}>
                  <summary>
                    {details.category.title} · {details.playlists.map((playlist) => playlist.title).join(', ') || 'No playlist'} · {details.tags.length} tags
                  </summary>
                  <span className={styles.preview}>From “{details.from.title}”</span>
                  <div className={styles.chips}>
                    {details.tags.map((tag, i) => (
                      <span key={i} className={styles.videoTag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                </details>
              ) : (
                <span className={styles.status}>{channel ? 'Uploads from the app need them. Copy them once from your latest video.' : 'Connect first, then copy them from your latest video.'}</span>
              )}
            </div>
          </Card>

          {/* Logging in happens in a normal Chrome window in the app's own profile (see src/main/browser.ts). */}
          <Card sticker="BeatStars" stickerColor="var(--sky)" className={styles.card}>
            <div className={`${styles.row} ${styles.accountRow}`}>
              <span className={styles.pill} data-tone={bsLook.tone}>
                <bsLook.icon size={15} strokeWidth={2.75} />
                {bsLook.title}
              </span>
              <span className={styles.accountSub}>{bsLook.sub}</span>
              {typeof bs === 'object' && bs.ok && bs.loggedIn ? (
                <ConfirmButton className={styles.action} onConfirm={logOutOfBeatStars} confirmLabel="Click again to log out">
                  <LogOut size={16} strokeWidth={2.5} />
                  Log out
                </ConfirmButton>
              ) : (
                <button className={styles.action} data-primary="true" disabled={typeof bs === 'string'} onClick={logInToBeatStars}>
                  <LogIn size={16} strokeWidth={2.5} />
                  Log in
                </button>
              )}
            </div>
            <Row title="Show Chrome" sub="Watch it fill in BeatStars. Off, it works out of sight until you open it.">
              <Switch label="Show Chrome" checked={settings.bsShowChrome} onChange={(bsShowChrome) => update({ bsShowChrome })} />
            </Row>
          </Card>

          {/* Collabs whose BeatStars account isn't spelled like the file names have them (see CLAUDE.md, "Naming system"). */}
          <Card sticker="Collabs" stickerColor="var(--sky)" className={`${styles.card} ${styles.tags}`}>
            <p className={styles.note}>When a file name spells a collab differently from their BeatStars account, the app searches for this account instead and picks exactly it.</p>
            <div className={styles.chips}>
              {settings.collabAccounts.length ? (
                settings.collabAccounts.map(({ name, account }) => (
                  <span key={name} className={styles.chip} data-tone="sky">
                    <Handshake size={14} strokeWidth={2.75} />
                    <span className={styles.chipName}>
                      {name} → @{account}
                    </span>
                    <button
                      aria-label={`Forget ${name}`}
                      title={`Forget ${name}`}
                      onClick={() => update({ collabAccounts: settings.collabAccounts.filter((entry) => entry.name !== name) })}
                    >
                      <X size={14} strokeWidth={3} />
                    </button>
                  </span>
                ))
              ) : (
                <span className={styles.none}>None yet. Names that match their account need nothing here.</span>
              )}
            </div>
            <div className={styles.addPair}>
              <input
                className={styles.addTag}
                value={collabDraft.name}
                placeholder="As the file name has it"
                aria-label="Collab as the file name spells it"
                onChange={(e) => setCollabDraft((draft) => ({ ...draft, name: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && addCollabAccount()}
              />
              <input
                className={styles.addTag}
                value={collabDraft.account}
                placeholder="@ on BeatStars, press Enter"
                aria-label="Their BeatStars username"
                onChange={(e) => setCollabDraft((draft) => ({ ...draft, account: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && addCollabAccount()}
              />
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
