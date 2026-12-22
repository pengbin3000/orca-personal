import { createHash, sign, verify } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const {
  PERSONAL_SIGNING_KEY: key,
  PERSONAL_PUBLIC_KEY: pub,
  GITHUB_REPOSITORY: repo,
  VERSION: version
} = process.env
assert(/^\d+\.\d+\.\d+$/.test(version))
const url = `Orca-Personal-${version}-x64.exe`
const bytes = readFileSync(url)
assert.equal(bytes.subarray(0, 2).toString(), 'MZ')
const sha512 = createHash('sha512').update(bytes).digest('base64')
const message = Buffer.from([repo, version, url, sha512].join('\n'))
const signature = sign(null, message, key)
assert(verify(null, message, pub, signature))
const protocol = Number(readFileSync('protocol.txt', 'utf8').trim())
assert(Number.isSafeInteger(protocol) && protocol > 0)
const releaseNotes = readFileSync('summary.txt', 'utf8')
assert(releaseNotes.length > 0 && releaseNotes.length <= 1200)
const notesSignature = sign(
  null,
  Buffer.from([repo, version, sha512, releaseNotes].join('\n')),
  key
)
const info = {
  releaseNotes,
  notesSignature: notesSignature.toString('base64'),
  version,
  files: [{ url, sha512, size: bytes.length }],
  path: url,
  sha512,
  releaseDate: new Date().toISOString(),
  vendor: { daemonProtocolVersion: protocol },
  signature: signature.toString('base64')
}
writeFileSync('stable.yml', `${JSON.stringify(info)}\n`)
