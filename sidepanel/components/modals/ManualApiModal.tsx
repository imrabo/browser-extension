import { useState } from 'react'
import type { ActionPayload, HttpMethod } from '../../../utils/types'
import { useImraboStore } from '../../store/useImraboStore'
import { Modal } from './Modal'

type ManualApiModalProps = {
  onSubmitAction: (action: ActionPayload) => void
}

export function ManualApiModal({ onSubmitAction }: ManualApiModalProps) {
  const open = useImraboStore((s) => s.isManualApiModalOpen)
  const setOpen = useImraboStore((s) => s.setManualApiModalOpen)
  const [method, setMethod] = useState<HttpMethod>('GET')
  const [url, setUrl] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')

  const submit = () => {
    if (!url.trim()) {
      setError('URL is required')
      return
    }

    const action: ActionPayload = {
      type: 'EXECUTE_API',
      payload: {
        method,
        url,
        body: body || undefined,
      },
    }
    onSubmitAction(action)
    setError('')
    setOpen(false)
  }

  return (
    <Modal title="Run API" open={open} onClose={() => setOpen(false)}>
      <div className="space-y-2 text-xs">
        <div className="grid grid-cols-[90px_1fr] gap-2">
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as HttpMethod)}
            className="h-8 rounded border border-slate-300 px-2"
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="DELETE">DELETE</option>
          </select>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="h-8 rounded border border-slate-300 px-2"
            placeholder="https://api.example.com/users"
          />
        </div>

        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="min-h-24 w-full rounded border border-slate-300 p-2"
          placeholder="Optional body"
        />

        {error ? <p className="text-red-600">{error}</p> : null}

        <button
          type="button"
          onClick={submit}
          className="rounded bg-slate-900 px-3 py-2 text-xs font-medium text-white"
        >
          Run
        </button>
      </div>
    </Modal>
  )
}
