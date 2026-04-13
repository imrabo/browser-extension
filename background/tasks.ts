import type { AIConfig, AppSettings, BrowserContext } from '../utils/types'
import type { AgentPlan } from '../core/agent/planner'
import type { ExecutionPipelineResult } from '../utils/types'
import type { MemoryEntry } from '../core/agent/memory'

export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
export type TaskStepStatus = 'pending' | 'running' | 'completed' | 'failed'

export interface TaskStepState {
  id: string
  status: TaskStepStatus
  attempts: number
  lastError?: string | null
}

export interface TaskMemorySnapshot {
  shortTerm: MemoryEntry[]
  longTerm: MemoryEntry[]
}

export interface BackgroundTask {
  id: string
  status: TaskStatus
  input: string
  config: AIConfig
  environment: Record<string, string>
  settings: AppSettings
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  browserContext: BrowserContext | null
  plan?: AgentPlan
  stepStates: TaskStepState[]
  memorySnapshot: TaskMemorySnapshot
  resourceBindings: Record<string, unknown>
  currentStepIndex: number
  executedSteps: ExecutionPipelineResult[]
  createdAt: number
  updatedAt: number
  lastError?: string | null
}

const TASK_PREFIX = 'imrabo.task.'
const LOCK_PREFIX = 'imrabo.task.lock.'

export interface TaskLock {
  taskId: string
  ownerId: string
  expiresAt: number
}

function stepStatesFromPlan(plan?: AgentPlan): TaskStepState[] {
  const steps = plan?.steps ?? []
  return steps.map((step, index) => ({
    id: step.id || `step-${index + 1}`,
    status: 'pending',
    attempts: 0,
    lastError: null,
  }))
}

export async function createTask(
  data: Omit<BackgroundTask, 'id' | 'status' | 'stepStates' | 'memorySnapshot' | 'resourceBindings' | 'currentStepIndex' | 'executedSteps' | 'createdAt' | 'updatedAt' | 'lastError'> & {
    memorySnapshot?: TaskMemorySnapshot
  },
): Promise<BackgroundTask> {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random()}`
  const task: BackgroundTask = {
    id,
    status: 'pending',
    stepStates: stepStatesFromPlan(data.plan),
    memorySnapshot: data.memorySnapshot ?? { shortTerm: [], longTerm: [] },
    resourceBindings: {},
    currentStepIndex: 0,
    executedSteps: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastError: null,
    ...data,
  } as BackgroundTask

  await chrome.storage.local.set({ [TASK_PREFIX + id]: task })
  return task
}

export async function getTask(id: string): Promise<BackgroundTask | null> {
  const key = TASK_PREFIX + id
  const result = await chrome.storage.local.get(key)
  return (result[key] as BackgroundTask | undefined) ?? null
}

export async function updateTask(id: string, patch: Partial<BackgroundTask>): Promise<BackgroundTask> {
  const existing = await getTask(id)
  if (!existing) throw new Error('task_not_found')
  const updated: BackgroundTask = { ...existing, ...patch, updatedAt: Date.now() }
  await chrome.storage.local.set({ [TASK_PREFIX + id]: updated })
  return updated
}

export async function claimTaskLock(taskId: string, ownerId: string, leaseMs: number): Promise<boolean> {
  const key = LOCK_PREFIX + taskId
  const now = Date.now()
  const lockResult = await chrome.storage.local.get(key)
  const existing = lockResult[key] as TaskLock | undefined

  if (existing && existing.expiresAt > now && existing.ownerId !== ownerId) {
    return false
  }

  const lock: TaskLock = {
    taskId,
    ownerId,
    expiresAt: now + leaseMs,
  }

  await chrome.storage.local.set({ [key]: lock })
  const confirm = await chrome.storage.local.get(key)
  const current = confirm[key] as TaskLock | undefined
  return Boolean(current && current.ownerId === ownerId)
}

export async function releaseTaskLock(taskId: string, ownerId: string): Promise<void> {
  const key = LOCK_PREFIX + taskId
  const lockResult = await chrome.storage.local.get(key)
  const existing = lockResult[key] as TaskLock | undefined
  if (!existing) return
  if (existing.ownerId !== ownerId) return
  await chrome.storage.local.remove(key)
}

export async function listTasks(): Promise<BackgroundTask[]> {
  const all = await chrome.storage.local.get(null)
  return Object.keys(all)
    .filter((k) => k.startsWith(TASK_PREFIX))
    .map((k) => all[k] as BackgroundTask)
}

export async function findActiveTasks(): Promise<BackgroundTask[]> {
  const tasks = await listTasks()
  return tasks.filter((t) => t.status === 'pending' || t.status === 'running')
}

export async function removeTask(id: string): Promise<void> {
  await chrome.storage.local.remove(TASK_PREFIX + id)
}

export default {}
