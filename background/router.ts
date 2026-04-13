/**
 * Background router placeholder.
 *
 * Current background listener remains in `background/service-worker.ts`.
 * This file is a prepared location to move/centralize message routing
 * in the future. For now the AI/business logic has been moved to
 * `core/agent/ai.ts` and the service worker imports that module.
 */

export async function handleMessage(_message: unknown) {
  throw new Error('Router not yet wired. Use background/service-worker.ts handleMessage.')
}
