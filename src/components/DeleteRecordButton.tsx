import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useStore, type DeletableKey } from '@/lib/store'
import { Modal } from '@/components/ui'

const NOUN: Record<DeletableKey, string> = {
  applications: 'application',
  progressReports: 'progress report',
  beneficiaries: 'beneficiary record',
  partners: 'partner',
}

/** The text to type; must match what the database checks (name, or the id when there's none). */
export const deleteLabel = (name: string | null | undefined, id: string) => (name ?? '').trim() || id

/** Staff/admin only. Deletes one record after the user types its name exactly. */
export function DeleteRecordButton({
  kind,
  id,
  name,
  onDeleted,
  showText,
}: {
  kind: DeletableKey
  id: string
  name: string | null | undefined
  onDeleted?: () => void
  showText?: boolean
}) {
  const { can } = useAuth()
  const store = useStore()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!can('review')) return null
  const label = deleteLabel(name, id)
  const matches = typed.trim().toLowerCase() === label.toLowerCase()

  const close = () => {
    if (busy) return
    setOpen(false)
    setTyped('')
    setError('')
  }

  const confirm = async () => {
    if (!matches) return
    setBusy(true)
    setError('')
    const err = await store.deleteRecord(kind, id, typed)
    setBusy(false)
    if (err) return setError(err)
    setOpen(false)
    onDeleted?.()
  }

  return (
    <>
      <button
        type="button"
        className="btn-ghost !px-2 !py-1 !text-xs !text-red-700 hover:!border-red-300"
        onClick={() => setOpen(true)}
        aria-label={`Delete ${NOUN[kind]} ${label}`}
        title={`Delete ${NOUN[kind]}`}
      >
        <Trash2 className="h-3.5 w-3.5" /> {showText && 'Delete'}
      </button>
      <Modal open={open} onClose={close} title={`Delete ${NOUN[kind]}`} titleTa="நீக்கு">
        <form
          className="space-y-4 text-sm text-surface-700"
          onSubmit={(e) => {
            e.preventDefault()
            void confirm()
          }}
        >
          <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
            This permanently deletes the {NOUN[kind]} for <strong>{label}</strong>. It can't be undone. The deletion is
            recorded with your name.
            {kind === 'applications' && ' Uploaded documents and any beneficiary record are kept.'}
          </p>
          <label className="block">
            <span className="mb-1.5 block text-surface-600">
              Type <strong className="select-none text-surface-900">{label}</strong> to confirm
            </span>
            <input
              className="input-base"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onPaste={(e) => e.preventDefault()}
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
          </label>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button type="submit" className="btn-danger" disabled={!matches || busy}>
              {busy ? 'Deleting…' : `Delete ${NOUN[kind]}`}
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
