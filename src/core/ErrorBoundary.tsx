import { Component, type ReactNode } from 'react'

/** If a page breaks, show what to do instead of a blank screen. `resetKey` (the address) clears it when you go elsewhere. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="plain-page" role="alert">
        <h1>Something went wrong on this page</h1>
        <p>Your saved information is safe. Reloading usually fixes it.</p>
        <div className="row-buttons">
          <button className="primary" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
        <p className="hint">If it keeps happening, copy this into the chat: {this.state.error.message}</p>
      </div>
    )
  }
}
