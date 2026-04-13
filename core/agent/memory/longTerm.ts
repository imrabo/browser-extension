import type { MemoryAPI, MemoryEntry, MemoryQuery } from './index'

export type LongTermOptions = { maxEntries?: number }

/**
 * In-memory fallback long-term storage. Prefer a background adapter
 * that persists using chrome.storage for real persistence.
 */
export class InMemoryLongTerm implements MemoryAPI {
  private entries: MemoryEntry[] = []
  private maxEntries: number

  constructor(opts: LongTermOptions = {}) {
    this.maxEntries = opts.maxEntries ?? 1000
  }

  async addMemory(type: string, data: unknown, opts?: { tags?: string[] }): Promise<MemoryEntry> {
    const entry: MemoryEntry = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random()}`,
      type,
      data,
      tags: opts?.tags,
      createdAt: Date.now(),
    }

    this.entries.push(entry)
    this.prune()
    return entry
  }

  async getMemory(query: MemoryQuery = {}): Promise<MemoryEntry[]> {
    const { type, since, limit = 50, text } = query
    let results = this.entries.slice().reverse()

    if (type) results = results.filter((e) => e.type === type)
    if (typeof since === 'number') results = results.filter((e) => e.createdAt >= since)
    if (text) {
      const lower = text.toLowerCase()
      results = results.filter((e) => JSON.stringify(e.data).toLowerCase().includes(lower))
    }

    return results.slice(0, limit)
  }

  async clearMemory(): Promise<void> {
    this.entries = []
  }

  private prune() {
    while (this.entries.length > this.maxEntries) {
      this.entries.shift()
    }
  }
}

export default InMemoryLongTerm
