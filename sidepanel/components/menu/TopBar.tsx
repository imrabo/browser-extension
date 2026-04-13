import { useImraboStore } from '../../store/useImraboStore'

export function TopBar() {
  const activeProject = useImraboStore((s) =>
    s.projects.find((project) => project.id === s.activeProjectId) ?? s.projects[0],
  )
  const setDrawerOpen = useImraboStore((s) => s.setDrawerOpen)
  const setMenuOpen = useImraboStore((s) => s.setMenuOpen)

  return (
    <header className="flex items-center justify-between border-b border-slate-200/80 bg-white/75 px-3 py-2 backdrop-blur">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          ☰ Projects
        </button>
        <div>
          <h1 className="text-sm font-semibold tracking-tight text-slate-900">Imrabo</h1>
          <p className="text-[11px] text-slate-500">{activeProject?.name ?? 'Project'}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setMenuOpen(true)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
      >
        ⚙ Menu
      </button>
    </header>
  )
}
