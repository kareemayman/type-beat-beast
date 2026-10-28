import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { beatFiles, createBeatFolder, moveInto, safeName } from './beatFolder'

describe('beatFiles', () => {
  it('puts a solo beat in a folder named after it, next to the .flp', () => {
    expect(beatFiles('F:\\Projects\\Beats 2026\\10\\flowers - 140 Em.flp', 'flowers', '')).toEqual({
      folder: 'F:\\Projects\\Beats 2026\\10\\flowers',
      flp: 'F:\\Projects\\Beats 2026\\10\\flowers\\flowers - 140 Em.flp',
      wav: 'F:\\Projects\\Beats 2026\\10\\flowers\\flowers - 140 Em.wav',
      taggedMp3: 'F:\\Projects\\Beats 2026\\10\\flowers\\flowers - 140 Em TAGGED.mp3',
      stems: 'F:\\Projects\\Beats 2026\\10\\flowers\\flowers.rar',
    })
  })

  it('names the files after the whole project, and the folder and stems after the beat', () => {
    const files = beatFiles('F:\\Beats\\kriko x welcomeCarson - ozempic - 132 Fmin.flp', 'ozempic', '')
    expect(files.folder).toBe('F:\\Beats\\ozempic')
    expect(files.wav).toBe('F:\\Beats\\ozempic\\kriko x welcomeCarson - ozempic - 132 Fmin.wav')
    expect(files.taggedMp3).toBe('F:\\Beats\\ozempic\\kriko x welcomeCarson - ozempic - 132 Fmin TAGGED.mp3')
    expect(files.stems).toBe('F:\\Beats\\ozempic\\ozempic.rar')
  })

  it('uses the output folder from Settings when one is picked', () => {
    expect(beatFiles('F:\\Projects\\8 bit - 151 D#m.flp', '8 bit', 'D:\\Beats\\Exports').folder).toBe('D:\\Beats\\Exports\\8 bit')
  })

  it('falls back to the project name when the beat name is empty', () => {
    expect(beatFiles('F:\\Projects\\untitled 3.flp', '  ', '').folder).toBe('F:\\Projects\\untitled 3')
  })
})

describe('createBeatFolder', () => {
  const folders: string[] = []
  afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })))
  // A month folder in temp holding the project.
  function month(): { dir: string; project: string } {
    const dir = mkdtempSync(join(tmpdir(), 'tbb-'))
    folders.push(dir)
    const project = join(dir, 'flowers - 140 Em.flp')
    writeFileSync(project, 'flp')
    return { dir, project }
  }

  it('makes the folder when it is not there yet', async () => {
    const { dir, project } = month()
    const files = await createBeatFolder(beatFiles(project, 'flowers', ''), project)
    expect(files.folder).toBe(join(dir, 'flowers'))
    expect(existsSync(files.folder)).toBe(true)
  })

  it('uses the folder again when it already holds this beat (a re-run)', async () => {
    const { dir, project } = month()
    mkdirSync(join(dir, 'flowers'))
    writeFileSync(join(dir, 'flowers', 'flowers - 140 Em.wav'), 'wav')
    expect((await createBeatFolder(beatFiles(project, 'flowers', ''), project)).folder).toBe(join(dir, 'flowers'))
  })

  it('leaves a folder holding a different beat alone and picks "<name> (2)"', async () => {
    const { dir, project } = month()
    mkdirSync(join(dir, 'flowers'))
    writeFileSync(join(dir, 'flowers', 'flowers - 150 Gm.wav'), 'another beat')
    const files = await createBeatFolder(beatFiles(project, 'flowers', ''), project)
    expect(files.folder).toBe(join(dir, 'flowers (2)'))
    expect(files.stems).toBe(join(dir, 'flowers (2)', 'flowers.rar'))
    expect(files.wav).toBe(join(dir, 'flowers (2)', 'flowers - 140 Em.wav'))
  })
})

describe('safeName', () => {
  it('replaces characters Windows forbids', () => {
    expect(safeName('what/if: "maybe"?')).toBe('what-if- -maybe--')
  })

  it('drops the trailing dots and spaces Windows would drop', () => {
    expect(safeName('  flowers...  ')).toBe('flowers')
  })

  it('steers clear of device names', () => {
    expect(safeName('con')).toBe('con_')
    expect(safeName('COM1')).toBe('COM1_')
    expect(safeName('console')).toBe('console')
  })
})

describe('moveInto', () => {
  const folders: string[] = []
  afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })))
  // A month folder holding the project, with its beat folder made. `under` puts it somewhere other than temp.
  function month(under = tmpdir()): { project: string; beat: string } {
    const dir = mkdtempSync(join(under, 'tbb-'))
    folders.push(dir)
    const project = join(dir, 'flowers - 140 Em.flp')
    writeFileSync(project, 'flp')
    mkdirSync(join(dir, 'flowers'))
    return { project, beat: join(dir, 'flowers') }
  }

  it('moves a file into the folder under its own name', async () => {
    const { project, beat } = month()
    expect(await moveInto(project, beat)).toEqual({ status: 'moved', path: join(beat, 'flowers - 140 Em.flp') })
    expect(existsSync(project)).toBe(false)
    expect(readFileSync(join(beat, 'flowers - 140 Em.flp'), 'utf8')).toBe('flp')
  })

  it('leaves a file that is already in the folder', async () => {
    const { beat } = month()
    writeFileSync(join(beat, 'Rich amiri.jpg'), 'cover')
    expect(await moveInto(join(beat, 'Rich amiri.jpg'), beat)).toEqual({ status: 'there', path: join(beat, 'Rich amiri.jpg') })
  })

  it('never replaces a file by the same name in the folder', async () => {
    const { project, beat } = month()
    writeFileSync(join(beat, 'flowers - 140 Em.flp'), 'an older save')
    expect(await moveInto(project, beat)).toEqual({ status: 'taken' })
    expect(readFileSync(project, 'utf8')).toBe('flp')
    expect(readFileSync(join(beat, 'flowers - 140 Em.flp'), 'utf8')).toBe('an older save')
  })

  it('counts a file an earlier try moved as moved, and says when it is nowhere', async () => {
    const { project, beat } = month()
    await moveInto(project, beat)
    expect(await moveInto(project, beat)).toEqual({ status: 'moved', path: join(beat, 'flowers - 140 Em.flp') })
    expect(await moveInto(join(beat, '..', 'gone.jpg'), beat)).toEqual({ status: 'gone' })
  })

  // A cover from Downloads (C:) going into a beat folder on F: can't simply be renamed. Only runs where temp and the
  // repo are on different drives; the other side goes in node_modules, which git ignores.
  const otherDrive = parse(tmpdir()).root.toLowerCase() !== parse(process.cwd()).root.toLowerCase()
  it.runIf(otherDrive)('moves a file to another drive', async () => {
    const { beat } = month(join(process.cwd(), 'node_modules'))
    const cover = join(month().beat, 'Rich amiri (1).jpg')
    writeFileSync(cover, 'cover')
    expect(await moveInto(cover, beat)).toEqual({ status: 'moved', path: join(beat, 'Rich amiri (1).jpg') })
    expect(existsSync(cover)).toBe(false)
    expect(readFileSync(join(beat, 'Rich amiri (1).jpg'), 'utf8')).toBe('cover')
  })
})
