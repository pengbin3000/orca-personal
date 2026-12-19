import { app, nativeImage } from 'electron'
import { createDefaultLinuxLauncherBadge, type LinuxLauncherBadge } from './linux-launcher-badge'

import { fullAppWindows } from '../window/app-window-registry'

let unreadCount = 0
let linuxLauncherBadge: LinuxLauncherBadge | null = null

function supportsDockBadge(): boolean {
  return (
    process.platform === 'win32' || process.platform === 'darwin' || process.platform === 'linux'
  )
}

// 3x5 glyphs stay legible at the taskbar's 16px overlay size without a renderer or system font.
const glyphs: Record<string, string> = {
  '0': '75557',
  '1': '26227',
  '2': '71747',
  '3': '71717',
  '4': '55711',
  '5': '74717',
  '6': '74757',
  '7': '71122',
  '8': '75757',
  '9': '75717',
  '+': '02720'
}

function taskbarBadge(count: number): Electron.NativeImage | null {
  if (!count) {
    return null
  }
  const label = count > 99 ? '99+' : String(count)
  const pixels = Buffer.alloc(32 * 32 * 4)
  const scale = label.length === 3 ? 2 : label.length === 2 ? 3 : 4
  const left = Math.floor((32 - (4 * label.length - 1) * scale) / 2)
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      if (Math.hypot(x - 15.5, y - 15.5) > 16) {
        continue
      }
      const col = Math.floor((x - left) / scale)
      const row = Math.floor((y - Math.floor((32 - 5 * scale) / 2)) / scale)
      const bits = Number(glyphs[label[Math.floor(col / 4)]]?.[row] ?? 0)
      const ink = bits & (4 >> (col % 4))
      pixels.writeUInt32LE(ink ? 0xffffffff : 0xffdc2626, (y * 32 + x) * 4)
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: 32, height: 32 })
}

function applyDockBadge(): void {
  if (process.platform === 'win32') {
    const icon = taskbarBadge(unreadCount)
    for (const entry of fullAppWindows()) {
      entry.window.setOverlayIcon(icon, icon ? `${unreadCount} unread completions` : '')
    }
    return
  }
  if (process.platform === 'darwin') {
    const label = unreadCount === 0 ? '' : unreadCount > 99 ? '99+' : String(unreadCount)
    app.dock?.setBadge(label)
    return
  }
  if (process.platform === 'linux') {
    linuxLauncherBadge ??= createDefaultLinuxLauncherBadge()
    linuxLauncherBadge.setCount(unreadCount)
  }
}

export function setUnreadDockBadgeCount(count: number): void {
  if (!supportsDockBadge()) {
    return
  }

  unreadCount = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0

  applyDockBadge()
}

/** Quit path: lets the Linux helper hide the badge and exit instead of being orphaned. */
export function disposeUnreadDockBadge(): void {
  linuxLauncherBadge?.dispose()
  linuxLauncherBadge = null
}
