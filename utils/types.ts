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
  type:
    | 'EXECUTE_API'
    | 'HTTP_GET'
    | 'HTTP_POST'
    | 'HTTP_PUT'
    | 'HTTP_DELETE'
    | 'UPLOAD_FILE'
    | 'USE_ENV'
    | 'CUSTOM'
    | 'BROWSER_NAVIGATE'
    | 'BROWSER_OPEN_TAB'
    | 'BROWSER_FIND'
    | 'BROWSER_CLICK'
    | 'BROWSER_INPUT'
    | 'BROWSER_SCROLL'
    | 'BROWSER_SELECT'
    | 'BROWSER_HOVER'
    | 'BROWSER_SCREENSHOT'
    | 'BROWSER_GET_DOM'
    | 'BROWSER_GET_TEXT'
    | 'PARSE_PAGE'
    | 'EXTRACT_ENTITIES'
    | 'SUMMARIZE_PAGE'
    | 'BROWSER_OPEN_MULTIPLE_TABS'
    | 'BROWSER_SWITCH_TAB'
    | 'BROWSER_LIST_TABS'
    | 'BROWSER_RELOAD'
    | 'BROWSER_BACK'
    | 'BROWSER_FORWARD'
    | 'BROWSER_CLOSE_TAB'
    | 'DOWNLOAD_FILE'
    | 'READ_FILE'
    | 'WRITE_FILE'
    | 'LIST_FILES'
    | 'PLAN'
    | 'THINK'
    | 'VALIDATE'
    | 'GET_COOKIES'
    | 'SET_COOKIES'
    | 'CLEAR_COOKIES'
    | 'GET_LOCAL_STORAGE'
    | 'WAIT'
    | 'LOG'
    | 'NOTIFY'
  payload: unknown
}

export type ChatState = 'idle' | 'thinking' | 'executing' | 'error'

export interface SecurityConfig {
  allowedDomains: string[]
  confirmDangerous: boolean
  allowLocalhost: boolean
  allowedActions?: string[]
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

export interface BrowserContext {
  url: string
  title: string
  selectionText?: string
  activeElementText?: string
  inputs?: Array<{ id?: string; name?: string; placeholder?: string; type?: string }>
  buttons?: Array<{ text?: string; ariaLabel?: string; role?: string }>
  links?: Array<{ text?: string; href?: string }>
}

export interface ChatSession {
  id: string
  title: string
  messages: Message[]
  chatState: ChatState
  createdAt: number
  updatedAt: number
}

export interface ProjectSession {
  id: string
  name: string
  chats: ChatSession[]
  activeChatId: string
  envVars: Record<string, string>
  history: ApiHistoryItem[]
  createdAt: number
  updatedAt: number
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
  actions?: ActionPayload[]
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
    browserContext?: BrowserContext | null
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  }
}

export interface StartTaskMessage {
  type: 'START_TASK'
  payload: {
    input: string
    config: AIConfig
    environment: Record<string, string>
    settings: AppSettings
    browserContext?: BrowserContext | null
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  }
}

export interface GetTaskStatusMessage {
  type: 'GET_TASK_STATUS'
  payload: { taskId: string }
}

export interface CancelTaskMessage {
  type: 'CANCEL_TASK'
  payload: { taskId: string }
}

export interface TaskUpdateEventMessage {
  type: 'TASK_UPDATE'
  payload: {
    taskId: string
    status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
    currentStep: number
    totalSteps: number
    summary?: string
    error?: string
  }
}

export interface TaskCompleteEventMessage {
  type: 'TASK_COMPLETE'
  payload: {
    taskId: string
    status: 'completed' | 'failed' | 'cancelled'
    totalSteps: number
    executedSteps: number
    error?: string
  }
}

export type RuntimeMessage =
  | ExecuteActionMessage
  | AiProcessMessage
  | StartTaskMessage
  | GetTaskStatusMessage
  | CancelTaskMessage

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
  projects: ProjectSession[]
  activeProjectId: string
  aiConfig: AIConfig
  securityConfig: SecurityConfig
  settings: AppSettings
}
