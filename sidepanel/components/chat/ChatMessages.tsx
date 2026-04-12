import type { ChatState, Message } from '../../../utils/types'

type ChatMessagesProps = {
  messages: Message[]
  chatState?: ChatState
}

export function ChatMessages({ messages, chatState }: ChatMessagesProps) {
  return (
    <section className="flex-1 space-y-2 overflow-auto px-3 py-3">
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      {chatState === 'thinking' ? (
        <article className="mr-8 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          Assistant is thinking...
        </article>
      ) : null}
      {chatState === 'executing' ? (
        <article className="mr-8 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          Executing action...
        </article>
      ) : null}
    </section>
  )
}

function MessageBubble({ message }: { message: Message }) {
  if (message.type === 'text') {
    return (
      <article
        className={
          message.role === 'user'
            ? 'ml-8 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white'
            : 'mr-8 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800'
        }
      >
        {message.content}
      </article>
    )
  }

  if (message.type === 'action') {
    return (
      <article className="mr-10 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
        <p className="mb-1 font-semibold">Action: {message.action.type}</p>
        <pre className="overflow-auto whitespace-pre-wrap">{JSON.stringify(message.action.payload, null, 2)}</pre>
      </article>
    )
  }

  if (message.type === 'api') {
    return (
      <article className="mr-10 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
        <p className="mb-1 font-semibold">API Response: {message.content.status}</p>
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap">{JSON.stringify(message.content.body, null, 2)}</pre>
      </article>
    )
  }

  if (message.type === 'image') {
    return (
      <article className="mr-10 rounded-lg border border-slate-200 bg-white p-2">
        <img src={message.url} alt="Attached" className="max-h-56 rounded object-cover" />
      </article>
    )
  }

  return (
    <article className="mr-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800">
      <p className="font-semibold">File Attached</p>
      <p>{message.file.name}</p>
    </article>
  )
}
