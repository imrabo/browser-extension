import type { PropsWithChildren } from 'react'

type ModalProps = PropsWithChildren<{
  title: string
  open: boolean
  onClose: () => void
}>

export function Modal({ title, open, onClose, children }: ModalProps) {
  if (!open) {
    return null
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 px-3">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-700">{title}</h3>
          <button className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
