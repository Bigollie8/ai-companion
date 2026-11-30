import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export interface PhoneStatus {
  enabled: boolean
  port: number
  lan: string | null
  tailscale: string | null
  pcName: string
  code: string | null
  codeExpiresAt: number | null
  qrSvg: string | null
  pairedPhones: number
  startWithWindows: boolean
  error: string | null
}

export const phoneApi = {
  status: () => invoke<PhoneStatus>('phone_status'),
  setEnabled: (enabled: boolean) => invoke<PhoneStatus>('phone_set_enabled', { enabled }),
  newCode: () => invoke<PhoneStatus>('phone_new_code'),
  reset: () => invoke<PhoneStatus>('phone_reset'),
  setAutostart: (enabled: boolean) => invoke<PhoneStatus>('phone_set_autostart', { enabled }),
  onStatus: (callback: (status: PhoneStatus) => void): (() => void) => {
    let disposed = false
    let off: (() => void) | undefined
    listen<PhoneStatus>('phone:status', e => { if (!disposed) callback(e.payload) }).then(unlisten => {
      if (disposed) unlisten()
      else off = unlisten
    }).catch(error => console.error('phone:status listen failed:', error))
    return () => { disposed = true; off?.() }
  }
}

/** Time left on a pairing code as "m:ss"; "0:00" once expired. */
export function codeCountdown(expiresAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((expiresAt - now) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Phones registered for push alerts (not phones merely paired). */
export function alertsLabel(count: number): string {
  if (count <= 0) return 'No phones receiving alerts yet'
  return `${count} phone${count === 1 ? '' : 's'} receiving alerts`
}
