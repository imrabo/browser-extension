export type MemoryEntry = {
  id: string
  type: string
  data: unknown
  tags?: string[]
  createdAt: number
}

export type MemoryQuery = {
  type?: string
  since?: number
  limit?: number
  text?: string
}

export interface MemoryAPI {
  addMemory(type: string, data: unknown, opts?: { tags?: string[] }): Promise<MemoryEntry>
  getMemory(query?: MemoryQuery): Promise<MemoryEntry[]>
  clearMemory(): Promise<void>
}

export * from './shortTerm'
export * from './longTerm'
