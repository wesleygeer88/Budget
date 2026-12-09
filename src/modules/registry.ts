import type { LifeModule } from '../core/module'
import { budgetModule } from './budget'
import { tasksModule } from './tasks'

/** Register new modules here. */
export const modules: LifeModule[] = [budgetModule, tasksModule]
