import { Button } from '../ui/Button'
import { cn } from '../../lib/cn'
import { useImraboStore } from '../../store/useImraboStore'

export function ProjectDrawer() {
  const isOpen = useImraboStore((s) => s.isDrawerOpen)
  const setDrawerOpen = useImraboStore((s) => s.setDrawerOpen)
  const projects = useImraboStore((s) => s.projects)
  const activeProjectId = useImraboStore((s) => s.activeProjectId)
  const setActiveProject = useImraboStore((s) => s.setActiveProject)
  const setActiveChat = useImraboStore((s) => s.setActiveChat)
  const createProject = useImraboStore((s) => s.createProject)
  const createChat = useImraboStore((s) => s.createChat)

  const activeProject =
    projects.find((project) => project.id === activeProjectId) ?? projects[0]

  return (
    <>
      <button
        type="button"
        aria-label="Close projects drawer"
        onClick={() => setDrawerOpen(false)}
        className={cn(
          'fixed inset-0 z-20 bg-slate-950/30 transition-opacity',
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 flex w-[min(20rem,88vw)] flex-col border-r border-slate-200 bg-white/95 shadow-2xl backdrop-blur transition-transform duration-200 ease-out',
          isOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Workspace</p>
            <h2 className="text-sm font-semibold text-slate-900">Projects and chats</h2>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-auto px-4 py-4">
          <section>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Projects</p>
              <Button
                type="button"
                className="h-8 px-2 py-1 text-xs"
                onClick={() => createProject()}
              >
                New project
              </Button>
            </div>
            <div className="space-y-2">
              {projects.map((project) => {
                const isActive = project.id === activeProjectId

                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => setActiveProject(project.id)}
                    className={cn(
                      'w-full rounded-xl border px-3 py-3 text-left transition',
                      isActive
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{project.name}</p>
                      <span className={cn('rounded-full px-2 py-0.5 text-[11px]', isActive ? 'bg-white/15' : 'bg-slate-100')}>
                        {project.chats.length} chats
                      </span>
                    </div>
                    <p className={cn('mt-1 text-xs', isActive ? 'text-slate-300' : 'text-slate-500')}>
                      {project.history.length} history items
                    </p>
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chats</p>
              <Button
                type="button"
                className="h-8 px-2 py-1 text-xs"
                onClick={() => createChat()}
                disabled={!activeProject}
              >
                New chat
              </Button>
            </div>

            <div className="space-y-2">
              {activeProject?.chats.map((chat) => {
                const isActive = chat.id === activeProject.activeChatId

                return (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => setActiveChat(chat.id)}
                    className={cn(
                      'w-full rounded-xl border px-3 py-3 text-left transition',
                      isActive
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50',
                    )}
                  >
                    <p className="text-sm font-semibold">{chat.title}</p>
                    <p className={cn('mt-1 text-xs', isActive ? 'text-indigo-700' : 'text-slate-500')}>
                      {chat.messages.length} messages
                    </p>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      </aside>
    </>
  )
}
