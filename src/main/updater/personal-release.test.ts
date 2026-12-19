import { generateKeyPairSync, sign } from 'node:crypto'
import { expect, it } from 'vitest'
import { trustedPersonalRelease } from './personal-release'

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
