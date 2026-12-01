import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import { Shell } from './core/Shell'

// Standalone previews (a single HTML file opened anywhere) can't rely on URL paths.
const Router = import.meta.env.VITE_STANDALONE ? MemoryRouter : BrowserRouter

export default function App() {
  return (
    <Router>
      <Shell />
    </Router>
  )
}
