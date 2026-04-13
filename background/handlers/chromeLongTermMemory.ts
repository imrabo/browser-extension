import type { MemoryAPI, MemoryEntry, MemoryQuery } from '../../core/agent/memory/index'

const STORAGE_KEY = 'imrabo.longMemory'

export function createChromeLongTermMemory(opts?: { maxEntries?: number }) {
  const maxEntries = opts?.maxEntries ?? 2000

  async function readAll(): Promise<MemoryEntry[]> {
    const result = await chrome.storage.local.get(STORAGE_KEY)
    return (result[STORAGE_KEY] as MemoryEntry[] | undefined) ?? []
  }

  async function writeAll(entries: MemoryEntry[]) {
    await chrome.storage.local.set({ [STORAGE_KEY]: entries })
  }

  return {
    async addMemory(type: string, data: unknown, opts?: { tags?: string[] }): Promise<MemoryEntry> {
      const entry: MemoryEntry = {
        id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random()}`,
        type,
        data,
        tags: opts?.tags,
        createdAt: Date.now(),
      }

      const all = await readAll()
      all.push(entry)
      while (all.length > maxEntries) all.shift()
      await writeAll(all)
      return entry
    },

    async getMemory(query: MemoryQuery = {}): Promise<MemoryEntry[]> {
      const { type, since, limit = 50, text } = query
      let results = (await readAll()).slice().reverse()

      if (type) results = results.filter((e) => e.type === type)
      if (typeof since === 'number') results = results.filter((e) => e.createdAt >= since)
      if (text) {
        const lower = text.toLowerCase()
        results = results.filter((e) => JSON.stringify(e.data).toLowerCase().includes(lower))
      }

      return results.slice(0, limit)
    },

    async clearMemory(): Promise<void> {
      await writeAll([])
    },
  } as MemoryAPI
}
