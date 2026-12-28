import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mainHttpFetchMock, netRequestMock } = vi.hoisted(() => ({
  mainHttpFetchMock: vi.fn(),
  netRequestMock: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getName: () => 'Orca Personal' },
  net: { request: netRequestMock }
}))
vi.mock('../../network/http-client', () => ({
  getMainHttpClient: () => ({ fetch: mainHttpFetchMock, proxySession: () => null })
}))

const ORIGINAL_PLATFORM = process.platform
const ORIGINAL_ARCH = process.arch
const RELEASES = 'https://github.com/stablyai/orca/releases'
const HOURLY = '1.4.281-hourly.202611281800'

const LEGS = [
  { platform: 'darwin', arch: 'arm64', manifest: 'latest-mac.yml' },
  { platform: 'win32', arch: 'x64', manifest: 'stable.yml' },
  { platform: 'win32', arch: 'arm64', manifest: 'stable-arm64.yml' },
  { platform: 'linux', arch: 'x64', manifest: 'latest-linux.yml' },
  { platform: 'linux', arch: 'arm64', manifest: 'latest-linux-arm64.yml' }
] as const

type Release = { tag: string; protocol: number | null }

function manifestYaml(version: string, protocol: number | null): string {
  return [
    `version: ${version}`,
    'files:',
    '  - url: orca-installer.bin',
    '    sha512: test',
    'path: orca-installer.bin',
    ...(protocol === null ? [] : ['vendor:', `  daemonProtocolVersion: ${protocol}`])
  ].join('\n')
}

function serveReleases(releases: Release[], manifestName: string, latestStable: string): string[] {
  const manifestUrls: string[] = []
  mainHttpFetchMock.mockImplementation((url: string) => {
    const respond = (status: number, body = '') => Promise.resolve(new Response(body, { status }))
    if (url === `${RELEASES}.atom`) {
      return respond(
        200,
        `<feed>${releases
          .map(({ tag }) => `<entry><link href="${RELEASES}/tag/${tag}"/></entry>`)
          .join('')}</feed>`
      )
    }
    const release = releases.find(
      ({ tag }) => url === `${RELEASES}/download/${tag}/${manifestName}`
    )
    if (release) {
      manifestUrls.push(url)
      return respond(200, manifestYaml(release.tag.slice(1), release.protocol))
    }
    return respond(404)
  })
  netRequestMock.mockImplementation(({ url, redirect }: { url: string; redirect: string }) => {
    const request = Object.assign(new EventEmitter(), {
      abort: () => {},
      end: () => {
        queueMicrotask(() => {
          if (url === `${RELEASES}/latest`) {
            request.emit('redirect', 302, 'GET', `${RELEASES}/tag/${latestStable}`)
          } else if (redirect === 'manual') {
            request.emit('redirect', 302, 'GET', 'https://objects.githubusercontent.com/asset')
          } else {
            request.emit('response', { statusCode: 200 })
          }
        })
      }
    })
    return request
  })
  return manifestUrls
}

function setPlatform(platform: string, arch: string): void {
  Object.defineProperty(process, 'platform', { value: platform })
  Object.defineProperty(process, 'arch', { value: arch })
}

// A release cut before main's protocol bump ranks newer by semver than the hourly it would replace.
describe.each(LEGS)('daemon protocol guard on $platform $arch', ({ platform, arch, manifest }) => {
  beforeEach(() => {
    vi.resetModules()
    mainHttpFetchMock.mockReset()
    netRequestMock.mockReset()
    setPlatform(platform, arch)
  })

  afterEach(() => setPlatform(ORIGINAL_PLATFORM, ORIGINAL_ARCH))

  it.each([63, null])(
    'never offers or falls back to an older-protocol stable (manifest protocol %s)',
    async (protocol) => {
      const urls = serveReleases(
        [
          { tag: 'v1.4.281', protocol },
          { tag: 'v1.4.280', protocol: null }
        ],
        manifest,
        'v1.4.281'
      )
      const { fetchNewerReleaseTagsWithReadiness } = await import('./updater-prerelease-feed')
      const { fetchLatestStableReleaseTag } = await import('./updater-latest-stable-release')

      for (const includePrerelease of [false, true]) {
        await expect(
          fetchNewerReleaseTagsWithReadiness(HOURLY, 2, {
            includePrerelease,
            runningDaemonProtocolVersion: 64
          })
        ).resolves.toEqual({ tags: [], state: 'no-newer', daemonProtocolHeldTag: 'v1.4.281' })
      }
      await expect(fetchLatestStableReleaseTag(HOURLY, 64)).resolves.toEqual({
        tag: null,
        daemonProtocolHeldTag: 'v1.4.281'
      })
      expect(urls.length).toBeGreaterThan(0)
      expect(urls.every((url) => url.endsWith(`/${manifest}`))).toBe(true)
    }
  )

  it('offers the first stable that carries the running protocol', async () => {
    serveReleases(
      [
        { tag: 'v1.4.282', protocol: 64 },
        { tag: 'v1.4.281', protocol: 63 }
      ],
      manifest,
      'v1.4.282'
    )
    const { fetchNewerReleaseTagsWithReadiness } = await import('./updater-prerelease-feed')
    const { fetchLatestStableReleaseTag } = await import('./updater-latest-stable-release')

    await expect(
      fetchNewerReleaseTagsWithReadiness(HOURLY, 2, {
        includePrerelease: true,
        runningDaemonProtocolVersion: 64
      })
    ).resolves.toEqual({ tags: ['v1.4.282'], state: 'ready' })
    await expect(fetchLatestStableReleaseTag(HOURLY, 64)).resolves.toEqual({ tag: 'v1.4.282' })
  })

  it('keeps stable installs upgrading onto releases published before the field', async () => {
    serveReleases(
      [
        { tag: 'v1.4.281', protocol: null },
        { tag: 'v1.4.280', protocol: null }
      ],
      manifest,
      'v1.4.281'
    )
    const { fetchNewerReleaseTagsWithReadiness } = await import('./updater-prerelease-feed')

    await expect(
      fetchNewerReleaseTagsWithReadiness('1.4.280', 1, {
        includePrerelease: false,
        runningDaemonProtocolVersion: 63
      })
    ).resolves.toEqual({ tags: ['v1.4.281'], state: 'ready' })
  })
})

it('uses only published Personal tags for delayed checks and one-off bypasses', async () => {
  vi.resetModules()
  const resources = mkdtempSync(join(tmpdir(), 'personal-channel-'))
  const prior = process.resourcesPath
  try {
    setPlatform('win32', 'x64')
    const personalRepo = 'owner/orca-personal'
    writeFileSync(
      join(resources, 'personal-channel.json'),
      JSON.stringify({ repository: personalRepo, publicKey: 'fixture' })
    )
    Object.defineProperty(process, 'resourcesPath', { value: resources, configurable: true })
    const { loadPersonalChannel } = await import('../personal-release')
    await loadPersonalChannel()
    const { resolveDefaultReleaseFeed } = await import('./resolve-default-release-feed')
    const base = 'https://github.com/owner/orca-personal/releases/download/personal-v1.4.326'
    serveReleases([], 'stable.yml', 'v1.4.999')
    mainHttpFetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('https://api.github.com/repos/owner/orca-personal/releases?')) {
        const entry = { published_at: '2099-01-01T00:00:00Z', assets: [{ name: 'stable.yml' }] }
        return Response.json([
          { ...entry, tag_name: 'v1.4.999' },
          { ...entry, tag_name: 'personal-v1.4.327', draft: true },
          { ...entry, tag_name: 'personal-v1.4.326' }
        ])
      }
      if (url === `${base}/stable.yml`) {
        return new Response(
          manifestYaml('1.4.326', 999).replaceAll(
            'orca-installer.bin',
            'Orca-Personal-1.4.326-x64.exe'
          )
        )
      }
      throw new Error('Unexpected update source')
    })
    const params = {
      personalRepo,
      currentVersion: '1.4.324',
      team: undefined,
      includePrerelease: false,
      memberChannel: null,
      ignoreDelay: false,
      getUpdateDelayDays: () => 3
    }
    await expect(resolveDefaultReleaseFeed(params)).resolves.toMatchObject({
      kind: 'not-available',
      delayedUpdate: { version: '1.4.326', delayDays: 3 }
    })
    await expect(
      resolveDefaultReleaseFeed({ ...params, ignoreDelay: true })
    ).resolves.toMatchObject({
      kind: 'ready',
      url: base,
      tags: ['personal-v1.4.326']
    })
    await expect(
      resolveDefaultReleaseFeed({ ...params, currentVersion: '1.4.326', ignoreDelay: true })
    ).resolves.toMatchObject({ kind: 'not-available' })
  } finally {
    Object.defineProperty(process, 'resourcesPath', { value: prior, configurable: true })
    setPlatform(ORIGINAL_PLATFORM, ORIGINAL_ARCH)
    rmSync(resources, { recursive: true, force: true })
  }
})
