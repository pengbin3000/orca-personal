import { describe, expect, it } from 'vitest'
import { ensureWindowsAppDataPath } from './windows-app-data-path'

function host(name: string, userDataSwitch = false) {
  const paths: Record<string, string> = { appData: 'D:\\Profiles\\Test\\Roaming' }
  return {
    getPath: (key: 'appData') => paths[key],
    setPath: (key: 'appData' | 'userData', value: string) => {
      paths[key] = value
    },
    getName: () => name,
    commandLine: { hasSwitch: () => userDataSwitch },
    paths
  }
}

describe('ensureWindowsAppDataPath', () => {
  it('keeps the personal display name while sharing the official profile directory', () => {
    const app = host('Orca Personal')

    ensureWindowsAppDataPath(app, {}, 'win32')

    expect(app.paths.userData).toBe('D:\\Profiles\\Test\\Roaming\\Orca')
  })

  it('preserves normal app-specific data directories and explicit profile overrides', () => {
    const official = host('orca')
    ensureWindowsAppDataPath(official, {}, 'win32')
    expect(official.paths.userData).toBe('D:\\Profiles\\Test\\Roaming\\orca')

    const explicit = host('Orca Personal', true)
    ensureWindowsAppDataPath(explicit, {}, 'win32')
    expect(explicit.paths.userData).toBeUndefined()
  })
})
