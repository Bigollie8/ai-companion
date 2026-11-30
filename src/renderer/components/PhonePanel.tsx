import React, { useEffect, useRef, useState } from 'react'
import { phoneApi, codeCountdown, alertsLabel, type PhoneStatus } from '../lib/phone'

export function PhonePanel({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<PhoneStatus | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [now, setNow] = useState(Date.now())
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    const apply = (next: PhoneStatus) => { if (alive) { setStatus(next); setFailure(null) } }
    const poll = () => { phoneApi.status().then(apply).catch(e => { if (alive) setFailure(String(e)) }) }
    poll()
    const timer = window.setInterval(poll, 2000)
    const off = phoneApi.onStatus(apply)
    return () => { alive = false; window.clearInterval(timer); off() }
  }, [])
  const ticking = status?.codeExpiresAt != null
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [ticking])
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    sheet.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { closeRef.current(); return }
      if (event.key !== 'Tab' || !sheet.current) return
      const items = Array.from(sheet.current.querySelectorAll<HTMLElement>('button, input, [href], [tabindex]:not([tabindex="-1"])')).filter(el => !el.hasAttribute('disabled'))
      if (!items.length) { event.preventDefault(); return }
      const first = items[0], last = items[items.length - 1]
      const active = document.activeElement
      if (!sheet.current.contains(active) || active === sheet.current) { event.preventDefault(); (event.shiftKey ? last : first).focus() }
      else if (event.shiftKey && active === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); opener?.focus() }
  }, [])

  const run = (action: () => Promise<PhoneStatus>) => {
    action().then(next => { setStatus(next); setFailure(null) }).catch(e => setFailure(String(e)))
  }
  const error = status?.error ?? failure
  const addr = (ip: string | null) => ip ? `${ip}:${status?.port}` : null

  return <div className="phone-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="phone-sheet" role="dialog" aria-modal="true" aria-labelledby="phone-title" tabIndex={-1} ref={sheet}>
      <header className="phone-head">
        <h2 id="phone-title">Phone</h2>
        <button className="phone-close" aria-label="Close Phone panel" onClick={onClose}>×</button>
      </header>
      {error && <p role="alert" className="phone-error">{error}</p>}
      {!status ? <p className="phone-note">Reading phone access…</p> : <>
        <label className="phone-switch">
          <span>Phone access</span>
          <input type="checkbox" role="switch" checked={status.enabled} onChange={e => run(() => phoneApi.setEnabled(e.target.checked))} />
        </label>
        {status.enabled && <>
          <div className="phone-pair">
            {status.qrSvg
              ? <img className="phone-qr" alt="QR code to pair your phone" src={'data:image/svg+xml;utf8,' + encodeURIComponent(status.qrSvg)} />
              : <div className="phone-qr phone-qr-empty">No QR code yet</div>}
            <div className="phone-code-block">
              <span className="eyebrow">Pairing code</span>
              <strong className="phone-code">{status.code ?? '—'}</strong>
              {status.codeExpiresAt != null && <span className="phone-countdown">Expires in {codeCountdown(status.codeExpiresAt, now)}</span>}
              <button className="phone-button" onClick={() => run(phoneApi.newCode)}>New code</button>
            </div>
          </div>
          <ul className="phone-addresses" aria-label="Addresses">
            <li><span>Home network</span><code>{addr(status.lan) ?? 'Not connected'}</code></li>
            <li><span>Tailscale</span>{status.tailscale ? <code>{addr(status.tailscale)}</code> : <em>Tailscale not running</em>}</li>
          </ul>
          <p className="phone-paired">{alertsLabel(status.pairedPhones)}</p>
          <label className="phone-switch">
            <span>Start with Windows</span>
            <input type="checkbox" role="switch" checked={status.startWithWindows} onChange={e => run(() => phoneApi.setAutostart(e.target.checked))} />
          </label>
          <div className="phone-reset">
            {!confirmReset
              ? <button className="phone-button" onClick={() => setConfirmReset(true)}>Reset pairing</button>
              : <><span>Sign out every paired phone?</span>
                <button className="phone-button phone-danger" onClick={() => { setConfirmReset(false); run(phoneApi.reset) }}>Confirm reset</button>
                <button className="phone-button" onClick={() => setConfirmReset(false)}>Cancel</button></>}
          </div>
        </>}
        <div className="phone-notes">
          <p>Your phone talks to this PC over your home network or Tailscale. Home-network traffic is not encrypted; Tailscale traffic is.</p>
          <p>Push alerts go through Expo and Apple and say only which provider needs you.</p>
          <p>Windows may ask to allow AI Companion through the firewall — allow it on private networks.</p>
        </div>
      </>}
    </div>
  </div>
}
