import { create } from 'zustand'
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_APP_SETTINGS,
  DEFAULT_SECURITY_CONFIG,
} from '../../utils/constants'
import { getPersistedImraboState, savePersistedImraboState } from '../../utils/storage'
import type {
  AIConfig,
  ActionPayload,
  ApiHistoryItem,
  ApiResponseData,
  AppSettings,
  ChatState,
  Message,
  PersistedImraboState,
  SecurityConfig,
} from '../../utils/types'

type ImraboState = {
  messages: Message[]
  aiConfig: AIConfig
  envVars: Record<string, string>
  securityConfig: SecurityConfig
  settings: AppSettings
  history: ApiHistoryItem[]
  chatState: ChatState
  isHydrated: boolean
  isMenuOpen: boolean
  isManualApiModalOpen: boolean
  addMessage: (message: Message) => void
  addAssistantMessage: (content: string) => void
  addPlannedAction: (action: ActionPayload) => void
  addApiResult: (action: ActionPayload, response: ApiResponseData) => void
  addActionError: (action: ActionPayload, error: string) => void
  updateAiConfig: (config: Partial<AIConfig>) => void
  updateSecurityConfig: (config: Partial<SecurityConfig>) => void
  updateSettings: (settings: Partial<AppSettings>) => void
  upsertEnvVar: (key: string, value: string) => void
  setMenuOpen: (open: boolean) => void
  setManualApiModalOpen: (open: boolean) => void
  setChatState: (state: ChatState) => void
  hydrate: () => Promise<void>
}

function toPersistedState(state: ImraboState): PersistedImraboState {
  return {
    messages: state.messages.filter(
      (m): m is PersistedImraboState['messages'][number] =>
        m.type === 'text' || m.type === 'api' || m.type === 'action' || m.type === 'image',
    ),
    envVars: state.envVars,
    aiConfig: state.aiConfig,
    securityConfig: state.securityConfig,
    settings: state.settings,
    history: state.history,
  }
}

async function persistState(state: ImraboState): Promise<void> {
  await savePersistedImraboState(toPersistedState(state))
}

export const useImraboStore = create<ImraboState>((set) => ({
  messages: [
    {
      id: crypto.randomUUID(),
      role: 'assistant',
      type: 'text',
      content: 'Chat-first mode enabled. Ask me to run APIs or use [+] to trigger actions.',
    },
  ],
  aiConfig: DEFAULT_AI_CONFIG,
  envVars: {},
  securityConfig: DEFAULT_SECURITY_CONFIG,
  settings: DEFAULT_APP_SETTINGS,
  history: [],
  chatState: 'idle',
  isHydrated: false,
  isMenuOpen: false,
  isManualApiModalOpen: false,
  addMessage: (message) =>
    set((state) => {
      const nextState = { ...state, messages: [...state.messages, message] }
      void persistState(nextState)
      return { messages: nextState.messages }
    }),
  addAssistantMessage: (content) =>
    set((state) => {
      const assistantMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        type: 'text',
        content,
      }

      const nextState = {
        ...state,
        messages: [...state.messages, assistantMessage],
      }
      void persistState(nextState)
      return { messages: nextState.messages }
    }),
  addPlannedAction: (action) =>
    set((state) => {
      const nextState = {
        ...state,
        messages: [...state.messages, { id: crypto.randomUUID(), type: 'action' as const, action }],
      }
      void persistState(nextState)
      return { messages: nextState.messages }
    }),
  addApiResult: (action, response) =>
    set((state) => {
      const historyItem: ApiHistoryItem = {
        id: crypto.randomUUID(),
        createdAt: Date.now(),
        action,
        response,
      }

      const nextState = {
        ...state,
        messages: [...state.messages, { id: crypto.randomUUID(), type: 'api' as const, content: response }],
        history: [historyItem, ...state.history].slice(0, 100),
      }
      void persistState(nextState)
      return {
        messages: nextState.messages,
        history: nextState.history,
      }
    }),
  addActionError: (action, error) =>
    set((state) => {
      const historyItem: ApiHistoryItem = {
        id: crypto.randomUUID(),
        createdAt: Date.now(),
        action,
        error,
      }

      const nextState = {
        ...state,
        messages: [
          ...state.messages,
          {
            id: crypto.randomUUID(),
            role: 'assistant' as const,
            type: 'text' as const,
            content: 'Request failed. Please review settings or try again.',
          },
        ],
        history: [historyItem, ...state.history].slice(0, 100),
      }
      void persistState(nextState)
      return {
        messages: nextState.messages,
        history: nextState.history,
      }
    }),
  updateAiConfig: (config) =>
    set((state) => {
      const nextState = { ...state, aiConfig: { ...state.aiConfig, ...config } }
      void persistState(nextState)
      return { aiConfig: nextState.aiConfig }
    }),
  updateSecurityConfig: (config) =>
    set((state) => {
      const nextState = {
        ...state,
        securityConfig: {
          ...state.securityConfig,
          ...config,
        },
      }
      void persistState(nextState)
      return { securityConfig: nextState.securityConfig }
    }),
  updateSettings: (settings) =>
    set((state) => {
      const nextState = {
        ...state,
        settings: {
          ...state.settings,
          ...settings,
        },
      }
      void persistState(nextState)
      return { settings: nextState.settings }
    }),
  upsertEnvVar: (key, value) =>
    set((state) => {
      const nextState = {
        ...state,
        envVars: {
          ...state.envVars,
          [key]: value,
        },
      }
      void persistState(nextState)
      return { envVars: nextState.envVars }
    }),
  setMenuOpen: (open) => set(() => ({ isMenuOpen: open })),
  setManualApiModalOpen: (open) => set(() => ({ isManualApiModalOpen: open })),
  setChatState: (chatState) => set(() => ({ chatState })),
  hydrate: async () => {
    const persisted = await getPersistedImraboState()

    if (!persisted) {
      set(() => ({ isHydrated: true }))
      return
    }

    const migratedAiConfig = {
      ...persisted.aiConfig,
      baseUrl:
        persisted.aiConfig.baseUrl ||
        (persisted.aiConfig as unknown as { endpoint?: string }).endpoint ||
        DEFAULT_AI_CONFIG.baseUrl,
    }

    const migratedSecurityConfig = {
      ...DEFAULT_SECURITY_CONFIG,
      ...persisted.securityConfig,
    }
    const migratedSettings = persisted.settings || DEFAULT_APP_SETTINGS

    set(() => ({
      messages: persisted.messages,
      envVars: persisted.envVars,
      aiConfig: migratedAiConfig,
      securityConfig: migratedSecurityConfig,
      settings: migratedSettings,
      history: persisted.history,
      isHydrated: true,
    }))
  },
}))
