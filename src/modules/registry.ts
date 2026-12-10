import type { LifeModule } from '../core/module'
import { budgetModule } from './budget'
import { tasksModule } from './tasks'
import { routinesModule } from './routines'
import { houseModule } from './house'

/** Register new modules here. */
export const modules: LifeModule[] = [budgetModule, tasksModule, routinesModule, houseModule]
