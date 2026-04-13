import { useImraboStore } from '../../store/useImraboStore'
import { Button } from '../ui/Button'

function IconMenu() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 12h18M3 6h18M3 18h18" />
    </svg>
  )
}

function IconSettings() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06A2 2 0 1 1 2.3 16.88l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09c.7 0 1.28-.42 1.51-1a1.65 1.65 0 0 0-.33-1.82L4.4 3.4A2 2 0 1 1 7.23.57l.06.06a1.65 1.65 0 0 0 1.82.33c.6-.36 1.37-.36 1.97 0 .61.36 1 .9 1 1.51V3a2 2 0 1 1 4 0v.09c0 .61.39 1.15 1 1.51.6.36 1.37.36 1.97 0 .71-.42 1.68-.42 2.39 0l.06.06A2 2 0 1 1 21.7 7.12l-.06.06a1.65 1.65 0 0 0-.33 1.82c.36.6.36 1.37 0 1.97.36.61.9 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.61 0-1.15.39-1.51 1z" />
    </svg>
  )
}

export function TopBar() {
  const activeProject = useImraboStore((s) =>
    s.projects.find((project) => project.id === s.activeProjectId) ?? s.projects[0],
  )
  const setDrawerOpen = useImraboStore((s) => s.setDrawerOpen)
  const setMenuOpen = useImraboStore((s) => s.setMenuOpen)

  return (
    <header className="grid grid-cols-3 items-center px-4 py-3 bg-white/30 dark:bg-black/40 backdrop-blur-md transition-all duration-200">
      <div className="flex items-center">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setDrawerOpen(true)}
          className="p-2 text-slate-800 dark:text-white/90 hover:bg-slate-200/40 dark:hover:bg-white/10 rounded-full"
        >
          <IconMenu />
        </Button>
      </div>

      <div className="flex justify-center pointer-events-none">
        <div>
          <h1 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">Imrabo</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">{activeProject?.name ?? 'Project'}</p>
        </div>
      </div>

      <div className="flex items-center justify-end">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setMenuOpen(true)}
          className="p-2 text-slate-800 dark:text-white/90 hover:bg-slate-200/40 dark:hover:bg-white/10 rounded-full"
        >
          <IconSettings />
        </Button>
      </div>
    </header>
  )
}