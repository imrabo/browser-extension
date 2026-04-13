import type { AIConfig, AppSettings, SecurityConfig } from './types'

export const STORAGE_KEYS = {
  imraboState: 'imrabo.state',
} as const

export const DEFAULT_AI_CONFIG: AIConfig = {
  provider: 'openai',
  baseUrl: 'https://api.openai.com',
  model: 'gpt-4.1-mini',
}

export const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  allowedDomains: [],
  confirmDangerous: true,
  allowLocalhost: false,
  allowedActions: [],
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  debugMode: false,
}
