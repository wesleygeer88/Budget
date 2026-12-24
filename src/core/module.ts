import type { ComponentType, ReactNode } from 'react'
import type { Findings } from './find'

export interface Page {
  to: string
  label: string
  /** Only highlight on this exact address (for a section's first page). */
  end?: boolean
  /** Tabs on phones: pages opened from this one, which keep it highlighted. */
  holds?: string[]
}

/** One question answered on the Help page. */
export interface HelpTopic {
  /** Short and unique within the section; used in links like /help/tasks#repeat. */
  id: string
  title: string
  body: ReactNode
  /** Extra words that should find this topic in the Help search. */
  words?: string
}

/**
 * A Life App module (Budget, and later others) plugs into the shell by
 * exporting one of these. The shell builds navigation and routes from the
 * registry, so adding a module never requires touching the shell.
 */
export interface LifeModule {
  id: string
  name: string
  icon: string
  /** Base path, e.g. "/budget". Sub-routes are handled inside `Root`. */
  path: string
  Root: ComponentType
  /**
   * The module's pages: in the sidebar (unless it has its own `Sidebar`) and in Search. The shell shows a module's
   * sub-items only while the URL is inside `path`; other modules collapse to their name. Modules get this for free.
   */
  pages: Page[]
  /** Wraps the whole app, so the module's sidebar and overlays can share its data. */
  Provider?: ComponentType<{ children: ReactNode }>
  /** Custom sidebar content shown under the module's name, instead of `pages`. */
  Sidebar?: ComponentType
  /** What Search finds in the section for these words. It's a hook: it can use the section's data, or ask the server. */
  useFind(query: string): Findings
  /** The section's part of the Help page. Change it whenever something people see changes. */
  help: HelpTopic[]
}
