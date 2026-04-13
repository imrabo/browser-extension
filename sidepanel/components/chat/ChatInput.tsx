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
    <>
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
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
          const file = e.currentTarget.files?.[0]
          if (file) {
            addImageMessage(file)
          }
          e.currentTarget.value = ''
        }}
      />

      <div className="fixed bottom-4 inset-x-4 z-50">
        <div className="mx-auto max-w-3xl">
          <div className="relative">
            <div className="flex items-center gap-3 bg-white/80 dark:bg-black/60 backdrop-blur-lg rounded-full px-3 py-2 shadow-lg transition-all duration-200">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                disabled={disabled}
                className="h-8 w-8 flex items-center justify-center rounded-full text-slate-700 dark:text-white/90 hover:bg-slate-200/40 dark:hover:bg-white/10 transition"
                aria-label="Open menu"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 5v14M5 12h14" />
                </svg>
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
                className="flex-1 bg-transparent dark:text-white/90 text-[#071028] outline-none text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />

              <button
                type="button"
                onClick={() => void submit()}
                disabled={disabled}
                className="h-8 rounded-full bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700 transition"
                aria-label="Send message"
              >
                {chatState === 'thinking' ? 'Thinking...' : chatState === 'executing' ? 'Executing...' : 'Send'}
              </button>
            </div>

            {menuOpen ? (
              <div className="absolute bottom-full left-3 mb-2 z-20 w-56 rounded-lg bg-white dark:bg-[#071428] p-1 shadow-md">
                <MenuItem
                  label="Upload File"
                  onClick={() => {
                    fileInputRef.current?.click()
                    setMenuOpen(false)
                  }}
                />
                <MenuItem
                  label="Attach Image"
                  onClick={() => {
                    imageInputRef.current?.click()
                    setMenuOpen(false)
                  }}
                />
                <MenuItem
                  label="Run API (manual trigger)"
                  onClick={() => {
                    setManualApiModalOpen(true)
                    setMenuOpen(false)
                  }}
                />
                <MenuItem
                  label="Insert Environment Variable"
                  onClick={() => {
                    insertEnv()
                    setMenuOpen(false)
                  }}
                />
                <MenuItem
                  label="Use Previous Request"
                  onClick={() => {
                    usePreviousRequest()
                    setMenuOpen(false)
                  }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </>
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
