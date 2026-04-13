import type { MemoryAPI, MemoryEntry, MemoryQuery } from './index'

export type ShortTermOptions = { maxEntries?: number }

export class ShortTermMemory implements MemoryAPI {
  private entries: MemoryEntry[] = []
  private maxEntries: number

  constructor(opts: ShortTermOptions = {}) {
    this.maxEntries = opts.maxEntries ?? 200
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

export default ShortTermMemory
