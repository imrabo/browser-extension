import type {
  AIConfig,
  AppSettings,
  BrowserContext,
  ActionPayload,
  ExecutionPipelineResult,
} from '../../utils/types'
import { generatePlanFromAI } from './planner'
import type { MemoryAPI } from './memory'
import type { AgentPlan } from './planner'
import type { AgentExecutor } from './executor'
import { evaluateStepResult } from './evaluator'

export type AgentRunOptions = {
  maxSteps?: number
  stepTimeoutMs?: number
  overallTimeoutMs?: number
  debug?: boolean
  memory?: { shortTerm?: MemoryAPI; longTerm?: MemoryAPI }
}

export type AgentRunResult = {
  plan?: AgentPlan
  executedSteps: ExecutionPipelineResult[]
  completed: boolean
  cancelled?: boolean
  reason?: string
  memory?: { shortTerm?: MemoryAPI; longTerm?: MemoryAPI }
}

const DEFAULTS: Required<AgentRunOptions> = {
  maxSteps: 8,
  stepTimeoutMs: 15000,
  overallTimeoutMs: 60000,
  debug: false,
  memory: { shortTerm: undefined, longTerm: undefined },
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('step_timeout')), ms)
    p.then((v) => {
      clearTimeout(id)
      resolve(v)
    }).catch((err) => {
      clearTimeout(id)
      reject(err)
    })
  })
}

export async function runAgentLoopFromInput(
  input: string,
  config: AIConfig,
  environment: Record<string, string>,
  settings: AppSettings,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  browserContext: BrowserContext | null,
  executor: AgentExecutor,
  opts?: AgentRunOptions,
): Promise<AgentRunResult> {
  const options = { ...DEFAULTS, ...(opts || {}) }
  const start = Date.now()

  const plan = await generatePlanFromAI(input, config, messages, browserContext, options.debug, options.memory)
  const executedSteps: ExecutionPipelineResult[] = []

  if (!plan.steps || plan.steps.length === 0) {
    return { plan, executedSteps, completed: true }
  }

  const maxSteps = Math.min(plan.steps.length, options.maxSteps)

  for (let i = 0; i < maxSteps; i++) {
    const elapsed = Date.now() - start
    if (elapsed > options.overallTimeoutMs) {
      return { plan, executedSteps, completed: false, cancelled: true, reason: 'overall_timeout' }
    }

    const step = plan.steps[i]
    let action: ActionPayload = step.action

    try {
      const execPromise = executor.executeAction(action, {
        environment,
        settings,
        debug: options.debug,
      })

      const result = await withTimeout(execPromise, options.stepTimeoutMs)
      executedSteps.push(result)

      // update short-term memory with action and result
      try {
        await options.memory?.shortTerm?.addMemory('action', { action, result })
      } catch {
        // ignore memory write errors
      }

      // persist important facts to long-term memory when found
      try {
        if (result.executed && result.response && (result.response.ok || result.response.body)) {
          const bodyPreview = String(JSON.stringify(result.response.body || '')).slice(0, 2000)
          await options.memory?.longTerm?.addMemory('fact', { action: action.type, summary: bodyPreview })
        }
      } catch {
        // ignore long-term memory errors
      }

      const evalRes = evaluateStepResult(result)
      if (!evalRes.shouldContinue) {
        return { plan, executedSteps, completed: false, cancelled: result.cancelled ?? false, reason: evalRes.reason }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      executedSteps.push({ action, executed: false, userMessage: message } as ExecutionPipelineResult)
      return { plan, executedSteps, completed: false, cancelled: true, reason: 'step_error:' + message }
    }
  }

  return { plan, executedSteps, completed: true }
}
