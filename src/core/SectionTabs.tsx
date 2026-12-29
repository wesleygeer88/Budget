import { useEffect, useRef, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import type { Page } from './module'
import { AskIcon, useOpenAsk } from './openAsk'
import { SearchIcon, useOpenSearch } from './openSearch'

/**
 * A section's pages as tabs across the top on phones (computers have the sidebar). The tab you're on scrolls into
 * view, and tabs fade out at an edge when there are more past it. Search, Ask Claude, `children` and Help stay put at the right.
 */
export function SectionTabs({ tabs, help, children }: { tabs: Page[]; help: string; children?: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const openSearch = useOpenSearch()
  const openAsk = useOpenAsk()

  useEffect(() => {
    const el = row.current
    if (!el) return
    const fade = () => {
      el.style.setProperty('--fade-l', el.scrollLeft > 2 ? '28px' : '0px')
      el.style.setProperty('--fade-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? '28px' : '0px')
    }
    fade()
    el.addEventListener('scroll', fade, { passive: true })
    const size = new ResizeObserver(fade)
    size.observe(el)
    return () => {
      el.removeEventListener('scroll', fade)
      size.disconnect()
    }
  }, [tabs.length])

  useEffect(() => {
    const el = row.current
    const on = el?.querySelector<HTMLElement>('a.active')
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  }, [pathname])

  return (
    <nav className="section-tabs" aria-label="Pages">
      <div className="tabs-scroll" ref={row}>
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive || t.holds?.some((p) => pathname.startsWith(p)) ? 'active' : undefined)}>
            {t.label}
          </NavLink>
        ))}
      </div>
      <div className="tabs-end">
        <button type="button" className="round-link" aria-label="Search" onClick={openSearch}>
          <SearchIcon />
        </button>
        <button type="button" className="round-link" aria-label="Ask Claude" onClick={openAsk}>
          <AskIcon />
        </button>
        {children}
        <Link to={`/help/${help}`} className="round-link" aria-label="Help">
          ?
        </Link>
      </div>
    </nav>
  )
}
