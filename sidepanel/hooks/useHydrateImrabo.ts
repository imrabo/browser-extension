import { useEffect } from 'react'
import { useImraboStore } from '../store/useImraboStore'

export function useHydrateImrabo(): void {
  const hydrate = useImraboStore((s) => s.hydrate)

  useEffect(() => {
    void hydrate()
  }, [hydrate])
}
