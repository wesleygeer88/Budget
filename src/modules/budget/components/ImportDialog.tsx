import { useEffect, useState } from 'react'
import { ReceiptImport } from './ReceiptImport'
import { StatementImport } from '../pages/ImportPage'

type Choice = 'receipt' | 'statement'

/** Opened from the Import button next to "Add transaction": pick a receipt or a card/bank statement. */
export function ImportDialog({ onClose, initial }: { onClose: () => void; initial?: Choice }) {
  const [choice, setChoice] = useState<Choice | null>(initial ?? null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className={`sheet import-sheet ${choice ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label="Import" onClick={(e) => e.stopPropagation()}>
        <div className="import-head">
          {choice && (
            <button type="button" className="ghost icon" aria-label="Back" onClick={() => setChoice(null)}>
              ‹
            </button>
          )}
          <h2 className="sheet-title import-title">{choice === 'receipt' ? 'Import a receipt' : choice === 'statement' ? 'Import a statement' : 'Import'}</h2>
          <button type="button" className="ghost icon" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        {!choice && (
          <div className="import-choices">
            <button type="button" className="import-choice" onClick={() => setChoice('receipt')}>
              <span className="import-icon" aria-hidden>🧾</span>
              <strong>Receipt</strong>
              <span className="muted">A photo of a paper receipt, or a PDF receipt</span>
            </button>
            <button type="button" className="import-choice" onClick={() => setChoice('statement')}>
              <span className="import-icon" aria-hidden>💳</span>
              <strong>Card or bank statement</strong>
              <span className="muted">A CSV or Excel download from your card or bank website</span>
            </button>
          </div>
        )}
        {choice === 'receipt' && <ReceiptImport />}
        {choice === 'statement' && <StatementImport bare />}
      </div>
    </div>
  )
}
