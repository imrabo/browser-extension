import { useEffect, useRef, useState } from 'react'
import type { ActionPayload, ChatState, Message } from '../../../utils/types'
import { useImraboStore } from '../../store/useImraboStore'

type ChatInputProps = {
  onSendText: (text: string) => Promise<void>
  onRunAction: (action: ActionPayload) => void
  disabled: boolean
  chatState: ChatState
}

export function ChatInput({ onSendText, onRunAction, disabled, chatState }: ChatInputProps) {
  const [value, setValue] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const createdObjectUrlsRef = useRef<string[]>([])
  const setManualApiModalOpen = useImraboStore((s) => s.setManualApiModalOpen)
  const upsertEnvVar = useImraboStore((s) => s.upsertEnvVar)
  const history = useImraboStore((s) => s.history)
  const addMessage = useImraboStore((s) => s.addMessage)

  useEffect(() => {
    return () => {
      for (const objectUrl of createdObjectUrlsRef.current) {
        URL.revokeObjectURL(objectUrl)
      }
      createdObjectUrlsRef.current = []
    }
  }, [])

  const submit = async () => {
    if (disabled) {
      return
    }

    const text = value.trim()
    if (!text) {
      return
    }

    setValue('')
    await onSendText(text)
  }

  const addFileMessage = (file: File) => {
    const message: Message = {
      id: crypto.randomUUID(),
      type: 'file',
      file,
    }
    addMessage(message)

    onRunAction({
      type: 'UPLOAD_FILE',
      payload: {
        name: file.name,
        size: file.size,
        mimeType: file.type,
      },
    })
  }

  const addImageMessage = (file: File) => {
    const url = URL.createObjectURL(file)
    createdObjectUrlsRef.current.push(url)

    addMessage({
      id: crypto.randomUUID(),
      type: 'image',
      url,
    })

    onRunAction({
      type: 'CUSTOM',
      payload: {
        label: 'IMAGE_ATTACHED',
        name: file.name,
      },
    })
  }

  const usePreviousRequest = () => {
    const latest = history.find((item) => item.action.type === 'EXECUTE_API')
    if (!latest) {
      addMessage({
        id: crypto.randomUUID(),
        role: 'assistant',
        type: 'text',
        content: 'No previous API request found in history.',
      })
      return
    }

    onRunAction(latest.action)
  }

  const insertEnv = () => {
    upsertEnvVar('BASE_URL', 'https://api.example.com')
    onRunAction({
      type: 'USE_ENV',
      payload: {
        key: 'BASE_URL',
        value: 'https://api.example.com',
      },
    })
  }

  return (
    <footer className="relative border-t border-slate-200 p-3">
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) {
            addFileMessage(file)
          }
          e.currentTarget.value = ''
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) {
            addImageMessage(file)
          }
          e.currentTarget.value = ''
        }}
      />

      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          disabled={disabled}
          className="h-9 w-9 rounded-md border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-100"
        >
          +
        </button>

        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void submit()
            }
          }}
          disabled={disabled}
          placeholder="Type message..."
          className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-slate-500"
        />

        <button
          type="button"
          onClick={() => void submit()}
          disabled={disabled}
          className="h-9 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700"
        >
          {chatState === 'thinking' ? 'Thinking...' : chatState === 'executing' ? 'Executing...' : 'Send'}
        </button>
      </div>

      {menuOpen ? (
        <div className="absolute bottom-14 left-3 z-20 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <MenuItem label="Upload File" onClick={() => fileInputRef.current?.click()} />
          <MenuItem label="Attach Image" onClick={() => imageInputRef.current?.click()} />
          <MenuItem label="Run API (manual trigger)" onClick={() => setManualApiModalOpen(true)} />
          <MenuItem label="Insert Environment Variable" onClick={insertEnv} />
          <MenuItem label="Use Previous Request" onClick={usePreviousRequest} />
        </div>
      ) : null}
    </footer>
  )
}

function MenuItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full rounded-md px-2 py-2 text-left text-xs text-slate-700 hover:bg-slate-100"
    >
      {label}
    </button>
  )
}
