// Where a published beat's files go (see CLAUDE.md, "Beat folder"): a folder named after the beat, next to its
// .flp or in the output folder picked in Settings, holding the project and everything rendered from it.
import { constants } from 'node:fs'
import { access, copyFile, mkdir, readdir, rename, unlink } from 'node:fs/promises'
import { win32 as path } from 'node:path'

export interface BeatFiles {
  folder: string // <folder of the .flp>\<beat name>
  flp: string // <project>.flp, moved in once everything is published
  wav: string // <project>.wav, untagged
  taggedMp3: string // <project> TAGGED.mp3, for BeatStars and the YouTube video
  stems: string // <beat name>.rar (.zip without WinRAR)
}

// `project` below is the .flp's file name without ".flp", like "flowers - 140 Em".
export function beatFiles(projectPath: string, beatName: string, outputFolder: string): BeatFiles {
  const name = safeName(beatName) || safeName(projectName(projectPath))
  return filesIn(path.join(outputFolder || path.dirname(projectPath), name), projectPath, name)
}

const projectName = (projectPath: string) => path.basename(projectPath, path.extname(projectPath))

function filesIn(folder: string, projectPath: string, name: string): BeatFiles {
  const project = projectName(projectPath)
  return {
    folder,
    flp: path.join(folder, path.basename(projectPath)),
    wav: path.join(folder, `${project}.wav`),
    taggedMp3: path.join(folder, `${project} TAGGED.mp3`),
    stems: path.join(folder, `${name}.rar`),
  }
}

// Makes the beat folder. A folder by that name that's empty or already holds this project's files (a re-run) is
// used as it is; one holding a different beat is left alone, and this beat goes into "<name> (2)", "<name> (3)"...
export async function createBeatFolder(files: BeatFiles, projectPath: string): Promise<BeatFiles> {
  const project = projectName(projectPath).toLowerCase()
  const name = path.basename(files.stems, path.extname(files.stems))
  for (let n = 1; ; n++) {
    const folder = n === 1 ? files.folder : `${files.folder} (${n})`
    const entries = await readdir(folder).catch(() => null)
    if (entries === null) await mkdir(folder, { recursive: true })
    if (entries === null || entries.length === 0 || entries.some((entry) => entry.toLowerCase().startsWith(project))) {
      return filesIn(folder, projectPath, name)
    }
  }
}

export type Moved =
  | { status: 'moved' | 'there'; path: string } // where the file is now: moved in, or it already was in the folder
  | { status: 'taken' } // the folder already has a file by that name, so this one stayed where it was
  | { status: 'gone' } // it isn't where it was, nor in the folder
  | { status: 'failed'; error: string } // Windows wouldn't move it, so it stayed where it was

const exists = (file: string) => access(file).then(() => true, () => false)

// Moves a file into a folder, keeping its name. It never replaces a file there. To another drive, it copies the file,
// then deletes the original; if the original can't go, the copy goes, so the file is never in both places.
export async function moveInto(file: string, folder: string): Promise<Moved> {
  const to = path.join(folder, path.basename(file))
  if (path.resolve(file).toLowerCase() === path.resolve(to).toLowerCase()) return { status: 'there', path: file }
  const [here, there] = await Promise.all([exists(file), exists(to)])
  // Not where it was, but in the folder: an earlier try moved it.
  if (!here) return there ? { status: 'moved', path: to } : { status: 'gone' }
  if (there) return { status: 'taken' }
  try {
    await rename(file, to)
    return { status: 'moved', path: to }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') return { status: 'failed', error: reason(error) }
  }
  try {
    await copyFile(file, to, constants.COPYFILE_EXCL)
  } catch (error) {
    return { status: 'failed', error: reason(error) }
  }
  try {
    await unlink(file)
    return { status: 'moved', path: to }
  } catch (error) {
    await unlink(to).catch(() => {})
    return { status: 'failed', error: reason(error) }
  }
}

// Why Windows wouldn't move a file, in a few words.
function reason(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') return 'it may be open in another program'
  return error instanceof Error ? error.message : String(error)
}

// A beat name as a Windows folder or file name. The name can be edited in the app, so it may hold characters
// Windows doesn't allow (\ / : * ? " < > |), end in dots or spaces (which Windows drops), or be a name Windows
// keeps for devices (CON, NUL, COM1...).
export function safeName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').trim().replace(/[. ]+$/, '')
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) ? `${cleaned}_` : cleaned
}
