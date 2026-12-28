import { generateKeyPairSync, sign } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { UpdaterSettings } from './lifecycle/updater-settings'
import { personalChangelog, trustedPersonalRelease } from './personal-release'

vi.mock('electron', () => ({
  app: { getName: () => 'Orca Personal', getVersion: () => '1.4.322' }
}))

it.each(['off', 'notify', 'auto'] as const)(
  'checks and notifies without auto-installing when the shared profile is %s',
  (mode) => {
    const settings = new UpdaterSettings()
    settings.connect({ getAutomaticUpdateMode: () => mode })
    expect(settings.areBackgroundChecksEnabled()).toBe(true)
    expect(settings.isAutomaticDownloadAndInstallEnabled()).toBe(false)
  }
)

it('binds the installer to the personal signing key, version and repository', () => {
  const keys = generateKeyPairSync('ed25519')
  const channel = {
    repository: 'owner/orca-personal',
    publicKey: keys.publicKey.export({ format: 'pem', type: 'spki' }).toString()
  }
  const path = 'Orca-Personal-1.4.314-x64.exe'
  const sha512 = Buffer.alloc(64).toString('base64')
  const signature = sign(
    null,
    Buffer.from([channel.repository, '1.4.314', path, sha512].join('\n')),
    keys.privateKey
  ).toString('base64')
  const info = {
    version: '1.4.314',
    releaseDate: '2026-12-19',
    files: [{ url: path, sha512 }],
    path,
    sha512,
    signature
  }
  expect(trustedPersonalRelease(info, channel)).toBe(true)
  expect(trustedPersonalRelease({ ...info, version: '1.4.315' }, channel)).toBe(false)
  expect(
    trustedPersonalRelease({ ...info, files: [{ url: path, sha512: 'tampered' }] }, channel)
  ).toBe(false)
  expect(trustedPersonalRelease(info, { ...channel, repository: 'other/orca' })).toBe(false)
})

it('binds the popup summary and tagged release link to the personal build', () => {
  const keys = generateKeyPairSync('ed25519')
  const channel = {
    repository: 'owner/orca-personal',
    publicKey: keys.publicKey.export({ format: 'pem', type: 'spki' }).toString()
  }
  const releaseNotes = '\u53d1\u884c\u8bf4\u660e'
  const notesSignature = sign(
    null,
    Buffer.from([channel.repository, '1.4.317', 'checksum', releaseNotes].join('\n')),
    keys.privateKey
  ).toString('base64')
  const info = {
    version: '1.4.317',
    releaseDate: '2026-12-19',
    files: [],
    path: 'installer.exe',
    sha512: 'checksum',
    releaseNotes,
    notesSignature
  }
  const release = personalChangelog(info, channel)?.release
  expect(release).toEqual({
    title: 'Orca Personal v1.4.317',
    description: releaseNotes,
    releaseNotesUrl: 'https://github.com/owner/orca-personal/releases/tag/personal-v1.4.317'
  })
  expect(personalChangelog({ ...info, releaseNotes: 'other' }, channel)?.release.description).toBe(
    ''
  )
  expect(personalChangelog({ ...info, version: '1.4.318' }, channel)?.release.description).toBe('')
  expect(personalChangelog(info, null)).toBeNull()
})
