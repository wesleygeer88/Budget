import type { ComponentType, ReactNode } from 'react'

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
   * Pages inside the module, shown in the sidebar (paths relative to `path`).
   * The shell shows a module's sub-items (`sections` or `Sidebar`) only while the
   * URL is inside `path`; other modules collapse to their name. Modules get this for free.
   */
  sections?: { path: string; label: string }[]
  /** Wraps the whole app, so the module's sidebar and overlays can share its data. */
  Provider?: ComponentType<{ children: ReactNode }>
  /** Custom sidebar content shown under the module's name, instead of `sections`. */
  Sidebar?: ComponentType
  /** The section's part of the Help page. Change it whenever something people see changes. */
  help: HelpTopic[]
}
