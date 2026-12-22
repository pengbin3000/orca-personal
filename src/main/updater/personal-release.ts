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

export function personalFeed(): string | null {
  return channel ? `https://github.com/${channel.repository}/releases/latest/download` : null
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
