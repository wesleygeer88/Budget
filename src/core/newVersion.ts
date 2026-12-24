import { useEffect, useState } from 'react'

/** The app's script is named after what's in it, so an updated app asks for another one. */
const SCRIPT = /<script[^>]*type="module"[^>]*src="([^"]+)"/
const mine = document.querySelector('script[type="module"][src]')?.getAttribute('src')
const EVERY = 10 * 60_000
/** Coming back to the app looks too, but not each time you switch back and forth. */
const AT_MOST_EVERY = 60_000

/** Whether the app was updated since this page was opened (on a phone it can stay open for days). */
export function useNewVersion(): boolean {
  const [newer, setNewer] = useState(false)
  useEffect(() => {
    if (!mine || newer) return
    let looked = 0
    const look = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - looked < AT_MOST_EVERY) return
      looked = Date.now()
      try {
        // Signed out, it leads to the sign-in page: that says nothing about the version.
        const r = await fetch('/', { cache: 'no-store', redirect: 'manual' })
        const theirs = r.ok ? SCRIPT.exec(await r.text())?.[1] : undefined
        if (theirs && theirs !== mine) setNewer(true)
      } catch {
        // No connection. Next time.
      }
    }
    const timer = setInterval(look, EVERY)
    document.addEventListener('visibilitychange', look)
    window.addEventListener('focus', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('focus', look)
    }
  }, [newer])
  return newer
}
