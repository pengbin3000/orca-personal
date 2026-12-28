import { getReleaseNotesUrlForVersion } from '#shared/updater/release-channel'
import type { ChangelogData } from '#shared/updater/update-status-types'
import { app } from 'electron'
import { verify } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { UpdateInfo } from 'electron-updater'

type Channel = { repository: string; publicKey: string }

let channel: Channel | null = null

export async function loadPersonalChannel(): Promise<void> {
  if (app.getName?.() !== 'Orca Personal' || !process.resourcesPath) {
    return
  }
  const file = join(process.resourcesPath, 'personal-channel.json')
  const config = JSON.parse(await readFile(file, 'utf8'))
  if (
    !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(config.repository) ||
    config.repository.toLowerCase() === 'stablyai/orca' ||
    typeof config.publicKey !== 'string'
  ) {
    throw new Error('Invalid personal update channel')
  }
  channel = config
}

export function personalFeed(tag?: string): string | null {
  if (!channel) {
    return null
  }
  const base = `https://github.com/${channel.repository}/releases`
  return tag ? `${base}/download/${encodeURIComponent(tag)}` : `${base}/latest/download`
}

export function personalReleaseRepo(): string | undefined {
  return channel?.repository
}

export function trustedPersonalRelease(info: UpdateInfo, channel: Channel): boolean {
  const file = info.files?.[0]
  if (
    !file ||
    info.files.length !== 1 ||
    'packages' in info ||
    !/^\d+\.\d+\.\d+$/.test(info.version) ||
    file.url !== `Orca-Personal-${info.version}-x64.exe` ||
    info.path !== file.url ||
    info.sha512 !== file.sha512 ||
    !('signature' in info) ||
    typeof info.signature !== 'string'
  ) {
    return false
  }
  const payload = [channel.repository, info.version, file.url, file.sha512].join('\n')
  return verify(
    null,
    Buffer.from(payload),
    channel.publicKey,
    Buffer.from(info.signature, 'base64')
  )
}

export function personalReleaseError(info: UpdateInfo): string | null {
  if (app.getName?.() !== 'Orca Personal') {
    return null
  }
  if (!channel || !trustedPersonalRelease(info, channel)) {
    return 'Orca Personal update signature rejected'
  }
  return null
}

export function personalChangelog(info: UpdateInfo, source = channel): ChangelogData | null {
  if (!source) {
    return null
  }
  const releaseNotesUrl = getReleaseNotesUrlForVersion(info.version, source.repository)
  const notes = info.releaseNotes
  // Keep older installers compatible by signing the summary separately from the executable.
  const verified =
    typeof notes === 'string' &&
    notes.length <= 1200 &&
    'notesSignature' in info &&
    typeof info.notesSignature === 'string' &&
    verify(
      null,
      Buffer.from([source.repository, info.version, info.sha512, notes].join('\n')),
      source.publicKey,
      Buffer.from(info.notesSignature, 'base64')
    )
  return {
    release: {
      title: `Orca Personal v${info.version}`,
      description: verified ? notes : '',
      releaseNotesUrl
    },
    releasesBehind: null
  }
}
