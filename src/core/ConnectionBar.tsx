import { useNewVersion } from './newVersion'
import { useConnection, useSaving } from './server'
import { TRY_AGAIN } from './useServerCopy'

/** A bar across the top while the server can't be reached or the sign-in has run out, or when the app was updated. */
export function ConnectionBar() {
  const connection = useConnection()
  const newer = useNewVersion()
  if (connection === 'ok')
    return newer ? (
      <div className="connection-bar new" role="status">
        <span>There's a new version of the app.</span>
        <button type="button" className="small" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    ) : null
  const out = connection === 'signed-out'
  return (
    <div className="connection-bar" role="alert">
      <span>{out ? "You've been signed out. Sign in again to keep going." : "Can't reach the server. What you change is kept here and saved once you're back online."}</span>
      <button type="button" className="small" onClick={() => (out ? location.reload() : window.dispatchEvent(new Event(TRY_AGAIN)))}>
        {out ? 'Sign in' : 'Try again'}
      </button>
    </div>
  )
}

/** "Saved" once everything is on the server, at the bottom of the sidebar. */
export function SaveSign() {
  const saving = useSaving()
  const ok = useConnection() === 'ok'
  return <div className="sync">{!saving ? 'Saved' : ok ? 'Saving…' : 'Not saved yet'}</div>
}
