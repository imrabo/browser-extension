import type { ChatState, Message } from '../../../utils/types'

type ChatMessagesProps = {
  messages: Message[]
  chatState?: ChatState
}

export function ChatMessages({ messages, chatState }: ChatMessagesProps) {
  return (
    <section className="flex-1 overflow-auto px-4 py-3 space-y-4 pb-96 bg-white/90 dark:bg-[#071028]">
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}

      {chatState === 'thinking' ? (
        <div className="flex justify-start">
          <article className="rounded-2xl bg-white/90 dark:bg-[#071028] shadow-sm px-4 py-2 text-xs text-slate-500">
            Assistant is thinking...
          </article>
        </div>
      ) : null}

      {chatState === 'executing' ? (
        <div className="flex justify-start">
          <article className="rounded-2xl bg-emerald-50 shadow-sm px-4 py-2 text-xs text-emerald-900">
            Executing action...
          </article>
        </div>
      ) : null}
    </section>
  )
}

function MessageBubble({ message }: { message: Message }) {
  if (message.type === 'text') {
    const isUser = message.role === 'user'
    return (
      <div className={isUser ? 'flex justify-end' : 'flex justify-start'}>
        <article
          className={
            (isUser
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-900 dark:bg-[#041324] dark:text-white') +
            ' rounded-2xl shadow-sm px-4 py-2 text-sm max-w-[70%]'
          }
        >
          {message.content}
        </article>
      </div>
    )
  }

  if (message.type === 'action') {
    return (
      <div className="flex justify-start">
        <article className="rounded-2xl bg-indigo-50 shadow-sm px-4 py-3 text-sm text-indigo-900 max-w-[80%]">
          <p className="mb-1 font-semibold">Action: {message.action.type}</p>
          <pre className="overflow-auto whitespace-pre-wrap">{JSON.stringify(message.action.payload, null, 2)}</pre>
        </article>
      </div>
    )
  }

  if (message.type === 'api') {
    return (
      <div className="flex justify-start">
        <article className="rounded-2xl bg-emerald-50 shadow-sm px-4 py-3 text-sm text-emerald-900 max-w-[80%]">
          <p className="mb-1 font-semibold">API Response: {message.content.status}</p>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap">{JSON.stringify(message.content.body, null, 2)}</pre>
        </article>
      </div>
    )
  }

  if (message.type === 'image') {
    return (
      <div className="flex justify-start">
        <article className="rounded-2xl bg-white shadow-sm p-2 max-w-[80%]">
          <img src={message.url} alt="Attached" className="max-h-56 rounded object-cover" />
        </article>
      </div>
    )
  }

  return (
    <div className="flex justify-start">
      <article className="rounded-2xl bg-white shadow-sm px-4 py-3 text-sm max-w-[80%]">
        <p className="font-semibold">File Attached</p>
        <p>{message.file.name}</p>
      </article>
    </div>
  )
}
