import { useImraboStore } from '../../store/useImraboStore'

export function TopBar() {
  const setMenuOpen = useImraboStore((s) => s.setMenuOpen)

  return (
    <header className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
      <h1 className="text-base font-semibold tracking-tight text-slate-900">Imrabo</h1>
      <button
        type="button"
        onClick={() => setMenuOpen(true)}
        className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
      >
        ⚙ Menu
      </button>
    </header>
  )
}
