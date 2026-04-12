export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export type ApiExecutePayload = {
  method: HttpMethod
  url: string
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
  retries?: number
}

export type ActionPayload = {
  type: 'EXECUTE_API' | 'UPLOAD_FILE' | 'USE_ENV' | 'CUSTOM'
  payload: unknown
}

export type ChatState = 'idle' | 'thinking' | 'executing' | 'error'

export interface SecurityConfig {
  allowedDomains: string[]
  confirmDangerous: boolean
  allowLocalhost: boolean
}

export interface AppSettings {
  debugMode: boolean
}

export interface ApiResponseData {
  ok: boolean
  status: number
  statusText: string
  elapsedMs: number
  headers: Record<string, string>
  body: unknown
  rawBody: string
  requestId: string
}

export interface ApiHistoryItem {
  id: string
  createdAt: number
  action: ActionPayload
  response?: ApiResponseData
  error?: string
}

export type Message =
  | { id: string; role: 'user' | 'assistant'; type: 'text'; content: string }
  | { id: string; type: 'api'; content: ApiResponseData }
  | { id: string; type: 'file'; file: File }
  | { id: string; type: 'image'; url: string }
  | { id: string; type: 'action'; action: ActionPayload }

export type AiProvider = 'openai' | 'lmstudio' | 'custom'

export interface AIConfig {
  provider: AiProvider
  baseUrl: string
  model: string
  apiKey?: string
}

export interface NormalizedAIResponse {
  action?: ActionPayload
  message?: string
}

export type AIResponse = NormalizedAIResponse

export interface ExecuteActionMessage {
  type: 'EXECUTE_ACTION'
  payload: {
    action: ActionPayload
    environment: Record<string, string>
    security: SecurityConfig
    settings: AppSettings
  }
}

export interface AiProcessMessage {
  type: 'AI_PROCESS'
  payload: {
    input: string
    config: AIConfig
    environment: Record<string, string>
    settings: AppSettings
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  }
}

export type RuntimeMessage = ExecuteActionMessage | AiProcessMessage

export interface RuntimeSuccess<T> {
  ok: true
  data: T
}

export interface RuntimeFailure {
  ok: false
  error: string
}

export type RuntimeResult<T> = RuntimeSuccess<T> | RuntimeFailure

export interface ExecutionPipelineResult {
  action: ActionPayload
  planSummary?: string
  risk?: 'low' | 'medium' | 'high'
  executed: boolean
  cancelled?: boolean
  userMessage?: string
  response?: ApiResponseData | null
}

export interface PersistedImraboState {
  messages: Array<
    | { id: string; role: 'user' | 'assistant'; type: 'text'; content: string }
    | { id: string; type: 'api'; content: ApiResponseData }
    | { id: string; type: 'action'; action: ActionPayload }
    | { id: string; type: 'image'; url: string }
  >
  envVars: Record<string, string>
  aiConfig: AIConfig
  securityConfig: SecurityConfig
  settings: AppSettings
  history: ApiHistoryItem[]
}
