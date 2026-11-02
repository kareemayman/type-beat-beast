// A beat's run in the main process: both renders, the stems, BeatStars, the YouTube video and its upload, tidying up.
// The page asks for one step at a time, so it can show each as it goes, retry a failed one, or stop the run.
import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdtemp, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import type { Done, RealStep, RunRequest, RunStart, StepResult } from '../shared/api'
import { beatStarsKey, beatStarsTitle, collabAccountFor } from '../shared/beatstars'
import { newRecord, type RunRecord } from '../shared/history'
import { parseKey } from '../shared/parseBeatName'
import type { MixerTrack } from '../shared/project'
import { parseTime, scheduleFrom, uploadSlot } from '../shared/schedule'
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings'
import { beatValues, creditsProblem, videoDescription, videoTextProblem, videoTitle } from '../shared/youtube'
import { beatFiles, createBeatFolder, moveInto, type BeatFiles, type Moved } from './beatFolder'
import { completeTrack, fillInTrack, firstLine, openDraft, publishTrack, type Draft, type TrackUpload } from './beatstarsUpload'
import { openUploadBrowser, type UploadBrowser } from './browser'
import { findFlStudio } from './flStudio'
import { saveRun } from './history'
import { isRunning } from './processes'
import { readProject, samplesNextTo } from './project'
import { renderTagged, renderUntagged, type RenderJob } from './render'
import { loadSettings } from './settings'
import { findPacker, packStems, stemNames, type Stem } from './stems'
import { makeVideo } from './video'
import { youTubeGet } from './youtubeAccount'
import { channelVideos } from './youtubeChannel'
import { addToPlaylist, uploadVideo } from './youtubeUpload'

interface Run {
  id: string
  page: number // the page that started it (its webContents id)
  request: RunRequest
  files: BeatFiles // the plan until the WAV step makes the folder, then the real paths
  tracks: MixerTrack[]
  job: RenderJob
  abort: AbortController
  stems: Stem[] | null // what the split render wrote, waiting to be packed
  archive: string | null // the packed stems (.rar, or .zip without WinRAR)
  bs: { browser: UploadBrowser | null; draft: Draft } | null // the BeatStars window and draft, once that step starts
  link: string | null // the beat's BeatStars link, from its confirmation, for the YouTube description
  video: string | null // the YouTube video, in the work folder, until the run's temporary files go
  uploaded: { id: string; publishAt: string; playlists: string[] } | null // on YouTube, and the playlists it's in so far
  flp: string | null // where the .flp is once the run is tidied: in the beat folder, unless it had to stay
  cover: string | null // the same for the cover
  record: RunRecord // what the History screen shows, saved after every step
  busy: Promise<unknown> | null // the step in progress
}

const runs = new Map<string, Run>()
const REAL_STEPS: RealStep[] = ['wav', 'mp3', 'rar', 'bs', 'publish', 'ytv', 'yts', 'tidy']
// Each run keeps its temporary files in a folder of its own in Windows' temp folder. The owner file in it holds the
// process id of the copy of the app that's using it.
const WORK_PREFIX = 'tbb-run-'
const OWNER_FILE = 'owner.pid'
const DAY = 24 * 60 * 60_000

// The page's request, checked like any input from the page: only a well-formed one gets through. The cover gets
// uploaded to BeatStars, so only an image file passes.
export function cleanRunRequest(value: unknown): RunRequest | null {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const tagIndex = v.tagIndex === null || (Number.isInteger(v.tagIndex) && (v.tagIndex as number) >= 1 && (v.tagIndex as number) <= 125) ? (v.tagIndex as number | null) : undefined
  if (typeof v.project !== 'string' || !/\.flp$/i.test(v.project) || typeof v.beatName !== 'string' || tagIndex === undefined || typeof v.stems !== 'boolean') return null
  const bpm = Number.isInteger(v.bpm) && (v.bpm as number) >= 40 && (v.bpm as number) <= 300 ? (v.bpm as number) : null
  if (bpm === null || typeof v.key !== 'string' || typeof v.cover !== 'string' || !/\.(jpe?g|png|webp)$/i.test(v.cover) || (v.bsFile !== 'mp3' && v.bsFile !== 'wav')) return null
  // Names that get typed into BeatStars: a few short ones.
  const collabs = Array.isArray(v.collabs) && v.collabs.length <= 10 && v.collabs.every((c) => typeof c === 'string' && c.trim() && c.length <= 60) ? (v.collabs as string[]) : null
  if (!collabs || typeof v.artist !== 'string' || !v.artist.trim() || v.artist.length > 60) return null
  // YouTube's: a title of its own (or '' for the template) and a time ('' for the next free day).
  if (typeof v.videoTitle !== 'string' || v.videoTitle.length > 200) return null
  if (typeof v.publishAt !== 'string' || (v.publishAt && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v.publishAt))) return null
  const { videoTitle, publishAt } = v
  return { project: v.project, beatName: v.beatName, tagIndex, stems: v.stems, artist: v.artist, bpm, key: v.key, cover: v.cover, bsFile: v.bsFile, collabs, videoTitle, publishAt }
}

export const isRealStep = (value: unknown): value is RealStep => REAL_STEPS.includes(value as RealStep)

export async function startRun(request: RunRequest, backupFile: string, page: number): Promise<RunStart> {
  const fl = await findFlStudio()
  if (!fl.ok) return { ok: false, error: `${fl.error} (Settings → Paths)` }
  const project = await readProject(request.project)
  if (!project.ok) return { ok: false, error: project.error }
  const settings = (await loadSettings()) ?? DEFAULT_SETTINGS
  const abort = new AbortController()
  const id = randomUUID()
  const work = await mkdtemp(join(tmpdir(), WORK_PREFIX))
  await writeFile(join(work, OWNER_FILE), String(process.pid))
  const record = newRecord(id, process.pid, request, Date.now())
  runs.set(id, {
    id,
    page,
    request,
    record,
    files: beatFiles(request.project, request.beatName, settings.outputFolder),
    tracks: project.project.tracks,
    abort,
    stems: null,
    archive: null,
    bs: null,
    link: null,
    video: null,
    uploaded: null,
    flp: null,
    cover: null,
    busy: null,
    job: {
      flPath: fl.path,
      flVersion: fl.version ?? project.project.flVersion ?? '21',
      project: request.project,
      tagIndex: request.tagIndex,
      stems: request.stems,
      quality: { wavBits: settings.wavBits, mp3Rate: settings.mp3Rate },
      work,
      backupFile,
      signal: abort.signal,
    },
  })
  await save(record)
  return { ok: true, id }
}

export async function runStep(id: string, step: RealStep): Promise<StepResult> {
  const run = runs.get(id)
  if (!run) return { ok: false, error: 'This run has ended. Press Run to start again.' }
  // The step in History's record: running now, then how it went. BeatStars' publish is the second half of its step.
  const entry = run.record.steps[step === 'publish' ? 'bs' : step]
  const before = entry.status
  entry.status = 'running'
  await save(run.record)
  const started = Date.now()
  try {
    run.busy = STEPS[step](run)
    const log = (await run.busy) as string[]
    entry.status = step === 'bs' ? 'needs' : 'done'
    entry.log = step === 'publish' ? [...entry.log, ...log] : log
    delete entry.error
    if (step === 'tidy') Object.assign(run.record, { result: 'done', ended: Date.now() })
    // BeatStars' answer also says which accounts it picked as collaborators, for the review; YouTube's, when the video
    // goes live; tidying's, where the .flp is now.
    const collabs = step === 'bs' ? run.bs?.draft.collabs : undefined
    const publishAt = step === 'yts' ? run.uploaded?.publishAt : undefined
    const flp = step === 'tidy' ? run.flp : null
    return { ok: true, log, ...(collabs && { collabs }), ...(publishAt && { publishAt }), ...(flp && { flp }) }
  } catch (error) {
    const stopped = run.abort.signal.aborted
    const message = stopped ? 'Stopped.' : error instanceof Error ? error.message : String(error)
    // A try that was stopped leaves the step as it was; one that failed says why.
    if (stopped) entry.status = before
    else Object.assign(entry, { status: 'failed', error: message })
    return { ok: false, error: message }
  } finally {
    run.busy = null
    entry.seconds += (Date.now() - started) / 1000
    await save(fillRecord(run))
  }
}

// Stops a run: closes FL if it's rendering (the user's Export choices still go back) and the BeatStars window (the
// draft stays in the Studio), waits for the step to end, then deletes the run's temporary files. Files already in
// the beat folder stay.
export async function stopRun(id: string): Promise<void> {
  const run = runs.get(id)
  if (!run) return
  runs.delete(id)
  // Marked first, so the save at the end of the step being stopped already says so.
  Object.assign(run.record, { result: 'stopped', ended: Date.now() })
  run.abort.abort()
  await run.bs?.browser?.close().catch(() => {})
  await run.busy?.catch(() => {})
  await rm(run.job.work, { recursive: true, force: true })
  await save(fillRecord(run))
}

// What History shows about the run, brought up to date from the run itself.
function fillRecord(run: Run): RunRecord {
  const { record } = run
  if (record.steps.wav.status === 'done') record.folder = run.files.folder
  record.beatStarsLink = run.link
  record.video = run.uploaded && { id: run.uploaded.id, publishAt: run.uploaded.publishAt }
  record.project = run.flp ?? run.request.project
  record.cover = run.cover ?? run.request.cover
  return record
}

// A record that couldn't be saved doesn't stop the run; only History misses it.
const save = (record: RunRecord) => saveRun(record).catch((error) => console.error("Couldn't save the run for History:", error))

// Stops the runs a page started. A page that reloads has lost track of them, so they can't go on.
export function stopRunsOf(page: number): void {
  for (const run of runs.values()) if (run.page === page) void stopRun(run.id)
}

// Stops every run, when the app quits.
export async function stopAllRuns(): Promise<void> {
  await Promise.all([...runs.keys()].map(stopRun))
}

// Deletes the run folders no running copy of the app is using: what's left when the app crashed or was killed
// mid-run (stopping `npm run dev` with Ctrl+C does that). A folder whose owner is still running stays, since the dev
// app and the built one can run side by side. A folder from before owner files goes once it's a day old.
export async function clearLeftoverRuns(temp = tmpdir(), running = isRunning): Promise<string[]> {
  const cleared: string[] = []
  for (const name of await readdir(temp).catch(() => [])) {
    if (!name.startsWith(WORK_PREFIX)) continue
    const folder = join(temp, name)
    const owner = Number(await readFile(join(folder, OWNER_FILE), 'utf8').catch(() => ''))
    const left = owner ? !running(owner) : await stat(folder).then((info) => Date.now() - info.mtimeMs > DAY, () => false)
    if (!left) continue
    await rm(folder, { recursive: true, force: true })
    cleared.push(name)
  }
  return cleared
}

// "Open in browser" on the review: brings the run's BeatStars window up, or opens the draft again in a new window
// if it was closed.
export async function showBeatStars(id: string): Promise<Done> {
  const bs = runs.get(id)?.bs
  if (!bs?.draft.url) return { ok: false, error: "There's no BeatStars draft yet." }
  try {
    if (!bs.browser?.isOpen()) {
      bs.browser = await openUploadBrowser(true)
      await openDraft(bs.browser.page, bs.draft.url)
    }
    await bs.browser.show()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: firstLine(error) }
  }
}

const project = (run: Run) => basename(run.request.project, extname(run.request.project))
const took = (since: number) => `${Math.round((Date.now() - since) / 1000)} s`
const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
// "Thu 29 Oct at 18:00", in this PC's time
const goesLive = (iso: string) => {
  const at = new Date(iso)
  return `${at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

const STEPS: Record<RealStep, (run: Run) => Promise<string[]>> = {
  // The untagged WAV, plus the stems when they're on, from one render of a copy with the tag muted.
  async wav(run) {
    const started = Date.now()
    const { wav, stems } = await renderUntagged(run.job)
    run.files = await createBeatFolder(run.files, run.request.project)
    await move(wav, run.files.wav)
    run.stems = run.request.stems ? stemNames(stems, project(run), run.tracks) : null
    return [
      run.request.tagIndex === null ? 'No tag track to mute' : `Muted the tag on mixer track ${run.request.tagIndex}`,
      `Rendered ${basename(run.files.wav)} in ${took(started)}`,
      run.stems ? `${run.stems.length} stems, one per mixer track that plays` : 'Stems are off, so one plain render',
      `Saved in ${run.files.folder}`,
    ]
  },

  // The tagged MP3, from a copy with the tag on.
  async mp3(run) {
    const started = Date.now()
    const mp3 = await renderTagged(run.job)
    run.files = await createBeatFolder(run.files, run.request.project)
    await move(mp3, run.files.taggedMp3)
    return [
      run.request.tagIndex === null ? 'No tag track, so this MP3 has no tag' : `Tag on, from mixer track ${run.request.tagIndex}`,
      `Rendered ${basename(run.files.taggedMp3)} in ${took(started)}`,
    ]
  },

  // The stems, packed with WinRAR (or into a ZIP without it) straight into the beat folder.
  async rar(run) {
    if (!run.stems) throw new Error('The stems come from the WAV step. Start over to render them.')
    const started = Date.now()
    const packer = await findPacker()
    const archive = await packStems(packer, run.stems, run.files.stems, run.abort.signal)
    run.archive = archive
    return [
      `Packed ${run.stems.length} stems into ${basename(archive)} in ${took(started)}`,
      ...(packer.kind === 'zip' ? ["WinRAR isn't installed, so it's a ZIP"] : []),
    ]
  },

  // BeatStars: a new track filled in, in the app's Chrome profile, then left open as a draft for the user's OK (the
  // review). Run again (Retry), it carries on with the same draft, keeping what the user fixed by hand in Chrome.
  async bs(run) {
    const upload = trackUpload(run, (await loadSettings()) ?? DEFAULT_SETTINGS)
    const bs = (run.bs ??= { browser: null, draft: {} })
    const draft = bs.draft.url // set when an earlier try got as far as making the draft
    const browser = await beatStarsWindow(bs)
    const log: string[] = draft ? ['Carried on with the same draft'] : []
    const progress = (line: string) => log.push(line)
    try {
      if (draft) await completeTrack(browser.page, upload, bs.draft, progress)
      else await fillInTrack(browser.page, upload, bs.draft, progress)
    } catch (error) {
      throw new Error(firstLine(error)) // Playwright's messages go on for lines; the Chrome window stays open to look at
    }
    // After trying the collaborators: how BeatStars' collabs section looked, kept in the app's data folder while the
    // collaborator script is new, to check its picks against.
    if (bs.draft.collabSnapshot) {
      const file = join(app.getPath('userData'), 'beatstars-collabs.html')
      if (await writeFile(file, bs.draft.collabSnapshot).then(() => true, () => false)) log.push(`Saved how the collabs section looked: ${file}`)
      bs.draft.collabSnapshot = undefined
    }
    return [`Title: ${upload.title}`, ...log, 'Waiting for your OK']
  },

  // Publishing, once the user has OK'd the draft: "Publish track", then the link from BeatStars' confirmation. The
  // Chrome window closes after.
  async publish(run) {
    const bs = run.bs
    if (!bs?.draft.url) throw new Error("There's no BeatStars draft to publish yet.")
    const browser = await beatStarsWindow(bs)
    try {
      // Back on the draft, in case the user looked around in the window or it had closed.
      if (browser.page.url() !== bs.draft.url) await openDraft(browser.page, bs.draft.url)
      const link = await publishTrack(browser.page)
      run.link = link
      await browser.close()
      return ['Published on BeatStars', link ? `Link: ${link}` : "BeatStars' confirmation didn't show the track's link"]
    } catch (error) {
      throw new Error(firstLine(error))
    }
  },

  // The YouTube video: the cover over the tagged MP3, 1920×1080, with a blurred copy of the cover or black around it
  // (Settings → Quality). It's made in the run's work folder, so it goes with the temporary files.
  async ytv(run) {
    const started = Date.now()
    const { videoLook } = (await loadSettings()) ?? DEFAULT_SETTINGS
    const out = join(run.job.work, `${project(run)}.mp4`)
    const video = await makeVideo({ cover: run.request.cover, audio: run.files.taggedMp3, out, look: videoLook }, run.abort.signal)
    run.video = out
    return [
      `${basename(run.request.cover)} over ${basename(run.files.taggedMp3)}, ${videoLook === 'blur' ? 'with a blurred background' : 'with black bars'}`,
      `Made a ${video.width}×${video.height} video, ${minutes(video.seconds)} long, in ${took(started)}`,
    ]
  },

  // YouTube: the video goes up with its title, the description from the template (with BeatStars' link), and the tags
  // and category copied in Settings, private until its time: the one picked in the beat details, or the next free day
  // on the channel, worked out now, so it's never stale. Then it joins the latest video's playlists. Retried after
  // the upload went through, only what's left is done, so the video can't go up twice.
  async yts(run) {
    if (!run.video) throw new Error('The video comes from the step before. Start over to make it.')
    const settings = (await loadSettings()) ?? DEFAULT_SETTINGS
    const details = settings.videoDetails
    if (!details) throw new Error('Copy the upload details first (Settings → YouTube → Copy from latest video), then retry.')
    const log: string[] = []
    let uploaded = run.uploaded
    if (!uploaded) {
      const { beatName, artist, bpm, key, collabs } = run.request
      const values = beatValues({ name: beatName, artist, bpm, key, collabs }, settings.producerName, run.link ?? '')
      const title = run.request.videoTitle || videoTitle(settings.videoTitle, values)
      const description = videoDescription(settings.videoDescription, values)
      const problem = videoTextProblem(title, description) ?? creditsProblem(settings.videoDescription, settings.producerName)
      if (problem) throw new Error(problem)
      const time = parseTime(settings.publishTime) ?? { hours: 18, minutes: 0 }
      const slot = uploadSlot(run.request.publishAt, scheduleFrom(await channelVideos(youTubeGet)), new Date(), time)
      if (slot.moved) log.push('The time picked in the beat details was too close or gone, so it goes out on the next free day')
      const started = Date.now()
      const video = await uploadVideo({ file: run.video, title, description, tags: details.tags, categoryId: details.category.id, publishAt: slot.at }, run.abort.signal)
      uploaded = run.uploaded = { ...video, playlists: [] }
      log.push(`Uploaded "${title}" in ${took(started)}`)
      if (!run.link) log.push("BeatStars didn't show the beat's link, so add it to the description in YouTube Studio")
    }
    for (const playlist of details.playlists) {
      if (uploaded.playlists.includes(playlist.id)) continue
      await addToPlaylist(uploaded.id, playlist.id)
      uploaded.playlists.push(playlist.id)
      log.push(`Added to the playlist ${playlist.title}`)
    }
    return [...log, `Goes live ${goesLive(uploaded.publishAt)}`, `In YouTube Studio: https://studio.youtube.com/video/${uploaded.id}/edit`]
  },

  // Everything is out, so the .flp and the cover join the beat folder, the way the user files a finished beat.
  // Anything in the way leaves that file where it is, and the log says why. The run's temporary files go, the video
  // with them.
  async tidy(run) {
    await run.bs?.browser?.close().catch(() => {})
    const { project, cover } = run.request
    const lost = await samplesNextTo(project).catch(() => [])
    const flp = lost.length ? null : await moveInto(project, run.files.folder)
    const art = await moveInto(cover, run.files.folder)
    run.flp = flp && 'path' in flp ? flp.path : project
    run.cover = 'path' in art ? art.path : cover
    await rm(run.job.work, { recursive: true, force: true })
    runs.delete(run.id)
    return [
      flp
        ? movedLine(flp, basename(project))
        : `${basename(project)} stays where it is: FL finds ${lost.join(', ')} next to it, and a move would lose ${lost.length > 1 ? 'them' : 'it'}`,
      movedLine(art, basename(cover)),
      'Cleared the temporary files, the video too',
      `The beat folder: ${run.files.folder}`,
    ]
  },
}

// The run's BeatStars window: the open one, or a new one, shown or out of sight (Settings → Show Chrome).
async function beatStarsWindow(bs: NonNullable<Run['bs']>): Promise<UploadBrowser> {
  if (bs.browser?.isOpen()) return bs.browser
  const { bsShowChrome } = (await loadSettings()) ?? DEFAULT_SETTINGS
  bs.browser = await openUploadBrowser(bsShowChrome).catch((error) => {
    throw new Error(`Couldn't open Chrome for BeatStars. Is its login window from Settings still open? (${firstLine(error)})`)
  })
  return bs.browser
}

// What BeatStars gets: the beat folder's files and the beat details, with the title and key as BeatStars wants them,
// and each collab's BeatStars username when Settings → Collabs remembers one for that spelling.
function trackUpload(run: Run, settings: Settings): TrackUpload {
  const { beatName, artist, bpm, key, cover, bsFile, stems } = run.request
  const title = beatStarsTitle(beatName, artist)
  if (!title) throw new Error(`"${beatName}" makes a title over BeatStars' 60 characters. Shorten the beat name, then run it again.`)
  const parsed = parseKey(key)
  const bsKey = parsed && beatStarsKey(parsed)
  if (!bsKey) throw new Error('BeatStars needs the key with major or minor, like "C# min". Fix it in the beat details, then run it again.')
  return {
    title,
    bpm,
    key: bsKey,
    cover,
    untagged: run.files.wav,
    tagged: bsFile === 'mp3' ? run.files.taggedMp3 : null,
    stems: stems ? (run.archive ?? run.files.stems) : null,
    freeDownload: settings.freeDownload,
    collabs: run.request.collabs.map((name) => ({ name, account: collabAccountFor(name, settings.collabAccounts) })),
  }
}

// The tidy step's line for the .flp or the cover.
function movedLine(moved: Moved, name: string): string {
  switch (moved.status) {
    case 'moved':
      return `Moved ${name} into the beat folder`
    case 'there':
      return `${name} was in the beat folder already`
    case 'taken':
      return `${name} stays where it is: the beat folder already has a file by that name`
    case 'gone':
      return `Couldn't find ${name} where it was, so it's not in the beat folder`
    case 'failed':
      return `Couldn't move ${name} (${moved.error}), so it stays where it is`
  }
}

// Moves a file, also from one drive to another (the work folder is in Windows' temp folder, beat folders can be
// anywhere). A file already at the destination is replaced.
async function move(from: string, to: string): Promise<void> {
  try {
    await rename(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    await copyFile(from, to)
    await unlink(from)
  }
}
