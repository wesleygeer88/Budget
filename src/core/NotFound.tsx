import { Link } from 'react-router-dom'

/** Shown for an address that doesn't exist (an old bookmark, a typo, something that was deleted). */
export function NotFound({ what = 'page', to = '/', back = 'Go to the start' }: { what?: string; to?: string; back?: string }) {
  return (
    <div className="plain-page">
      <h1>This {what} isn't here</h1>
      <p className="muted">It may have been deleted, or the address has a typo.</p>
      <div>
        <Link to={to} className="button primary">
          {back}
        </Link>
      </div>
    </div>
  )
}
