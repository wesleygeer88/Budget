import { useToast } from '../../../core/feedback'
import { needsCategory } from './calc'
import type { Txn } from './model'
import { merchantKey } from './rules'
import { useBudget } from './store'

/** Set a transaction's category. When others on the screen (`list`) from the same store still need one, offer to do those too. */
export function useCategorize(list: Txn[], onAll?: (done: Txn[], categoryId: string) => void) {
  const { data, categorize, categorizeAll } = useBudget()
  const toast = useToast()
  return (t: Txn, categoryId: string) => {
    categorize(t, categoryId)
    const store = merchantKey(t.description)
    const same = store ? list.filter((x) => x.id !== t.id && x.kind === t.kind && needsCategory(x, data.categories) && merchantKey(x.description) === store) : []
    if (!same.length) return
    const name = data.categories.find((c) => c.id === categoryId)?.name
    toast(`${same.length} more from the same store ${same.length === 1 ? 'needs' : 'need'} a category`, {
      seconds: 15,
      action: {
        label: same.length === 1 ? `Put it in ${name} too` : `Put the other ${same.length} in ${name}`,
        run() {
          onAll?.(same, categoryId)
          categorizeAll(same, categoryId)
        },
      },
    })
  }
}
