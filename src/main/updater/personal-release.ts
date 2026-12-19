import { app } from 'electron'
import { verify } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import type { UpdateInfo } from 'electron-updater'

type Channel = { repository: string; publicKey: string }

export function personalChannel(): Channel | null {
  if (app.getName?.() !== 'Orca Personal' || !process.resourcesPath) {
    return null
  }
  const file = join(process.resourcesPath, 'personal-channel.json')
  if (!existsSync(file)) {
    return null
  }
  const channel = JSON.parse(readFileSync(file, 'utf8'))
  if (
    !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(channel.repository) ||
    channel.repository.toLowerCase() === 'stablyai/orca' ||
    typeof channel.publicKey !== 'string'
  ) {
    return null
  }
  return channel
}

export function personalFeed(): string | null {
  const channel = personalChannel()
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
  const channel = personalChannel()
  if (!channel || !trustedPersonalRelease(info, channel)) {
    return 'Orca Personal update signature rejected'
  }
  return null
}
