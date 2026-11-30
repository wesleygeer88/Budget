import type { ComponentType } from 'react'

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
}
