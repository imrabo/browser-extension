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
  ChatSession,
  ChatState,
  Message,
  PersistedImraboState,
  ProjectSession,
  SecurityConfig,
} from '../../utils/types'

type ImraboState = {
  messages: Message[]
  projects: ProjectSession[]
  activeProjectId: string
  aiConfig: AIConfig
  envVars: Record<string, string>
  securityConfig: SecurityConfig
  settings: AppSettings
  history: ApiHistoryItem[]
  chatState: ChatState
  isHydrated: boolean
  isDrawerOpen: boolean
  isMenuOpen: boolean
  isManualApiModalOpen: boolean
  addMessage: (message: Message) => void
  addAssistantMessage: (content: string) => void
  addPlannedAction: (action: ActionPayload) => void
  addApiResult: (action: ActionPayload, response: ApiResponseData) => void
  addActionError: (action: ActionPayload, error: string) => void
  createProject: () => void
  createChat: () => void
  setActiveProject: (projectId: string) => void
  setActiveChat: (chatId: string) => void
  updateAiConfig: (config: Partial<AIConfig>) => void
  updateSecurityConfig: (config: Partial<SecurityConfig>) => void
  updateSettings: (settings: Partial<AppSettings>) => void
  upsertEnvVar: (key: string, value: string) => void
  setDrawerOpen: (open: boolean) => void
  setMenuOpen: (open: boolean) => void
  setManualApiModalOpen: (open: boolean) => void
  setChatState: (state: ChatState) => void
  hydrate: () => Promise<void>
}

const STARTER_MESSAGE_CONTENT = 'Chat-first mode enabled. Ask me to run APIs or use [+] to trigger actions.'

function createStarterMessage(): Message {
  return {
    id: crypto.randomUUID(),
    role: 'assistant',
    type: 'text',
    content: STARTER_MESSAGE_CONTENT,
  }
}

function createChat(title: string): ChatSession {
  const now = Date.now()

  return {
    id: crypto.randomUUID(),
    title,
    messages: [createStarterMessage()],
    chatState: 'idle',
    createdAt: now,
    updatedAt: now,
  }
}

function createProject(name: string): ProjectSession {
  const now = Date.now()
  const chat = createChat('Chat 1')

  return {
    id: crypto.randomUUID(),
    name,
    chats: [chat],
    activeChatId: chat.id,
    envVars: {},
    history: [],
    createdAt: now,
    updatedAt: now,
  }
}

function isChatState(value: unknown): value is ChatState {
  return value === 'idle' || value === 'thinking' || value === 'executing' || value === 'error'
}

function isPersistedMessage(message: Message): boolean {
  return message.type !== 'file'
}

function normalizeChat(chat: Partial<ChatSession>, index: number): ChatSession {
  const now = Date.now()
  const messages = Array.isArray(chat.messages)
    ? chat.messages.filter(isPersistedMessage)
    : []

  return {
    id: chat.id || crypto.randomUUID(),
    title: chat.title?.trim() || `Chat ${index + 1}`,
    messages: messages.length > 0 ? messages : [createStarterMessage()],
    chatState: isChatState(chat.chatState) ? chat.chatState : 'idle',
    createdAt: chat.createdAt ?? now,
    updatedAt: chat.updatedAt ?? now,
  }
}

function normalizeProject(project: Partial<ProjectSession>, index: number): ProjectSession {
  const now = Date.now()
  const chats = Array.isArray(project.chats) && project.chats.length > 0
    ? project.chats.map((chat, chatIndex) => normalizeChat(chat, chatIndex))
    : [createChat('Chat 1')]
  const activeChatId =
    typeof project.activeChatId === 'string' && chats.some((chat) => chat.id === project.activeChatId)
      ? project.activeChatId
      : chats[0].id

  return {
    id: project.id || crypto.randomUUID(),
    name: project.name?.trim() || `Project ${index + 1}`,
    chats,
    activeChatId,
    envVars: project.envVars ?? {},
    history: project.history ?? [],
    createdAt: project.createdAt ?? now,
    updatedAt: project.updatedAt ?? now,
  }
}

function getActiveProject(projects: ProjectSession[], activeProjectId: string): ProjectSession {
  return projects.find((project) => project.id === activeProjectId) ?? projects[0] ?? createProject('Project 1')
}

function getActiveChat(project: ProjectSession): ChatSession {
  return project.chats.find((chat) => chat.id === project.activeChatId) ?? project.chats[0] ?? createChat('Chat 1')
}

function deriveView(projects: ProjectSession[], activeProjectId: string) {
  const activeProject = getActiveProject(projects, activeProjectId)
  const activeChat = getActiveChat(activeProject)

  return {
    activeProjectId: activeProject.id,
    messages: activeChat.messages,
    chatState: activeChat.chatState,
    envVars: activeProject.envVars,
    history: activeProject.history,
  }
}

function updateActiveProject(
  state: ImraboState,
  updater: (project: ProjectSession) => ProjectSession,
): Pick<ImraboState, 'projects' | 'activeProjectId' | 'messages' | 'chatState' | 'envVars' | 'history'> {
  const projects = state.projects.map((project) =>
    project.id === state.activeProjectId ? updater(project) : project,
  )

  return {
    projects,
    ...deriveView(projects, state.activeProjectId),
  }
}

function toPersistedState(state: ImraboState): PersistedImraboState {
  return {
    projects: state.projects.map((project) => ({
      ...project,
      chats: project.chats.map((chat) => ({
        ...chat,
        messages: chat.messages.filter(isPersistedMessage),
      })),
    })),
    activeProjectId: state.activeProjectId,
    aiConfig: state.aiConfig,
    securityConfig: state.securityConfig,
    settings: state.settings,
  }
}

async function persistState(state: ImraboState): Promise<void> {
  await savePersistedImraboState(toPersistedState(state))
}

function createStateFromLegacyPersistedState(
  persisted: Partial<PersistedImraboState> & {
    messages?: Message[]
    envVars?: Record<string, string>
    history?: ApiHistoryItem[]
    chatState?: ChatState
  },
): Pick<ImraboState, 'projects' | 'activeProjectId' | 'messages' | 'chatState' | 'envVars' | 'history'> {
  const project = createProject('Project 1')
  const chat = getActiveChat(project)

  const migratedChat: ChatSession = {
    ...chat,
    messages:
      Array.isArray(persisted.messages) && persisted.messages.length > 0
        ? persisted.messages.filter(isPersistedMessage)
        : chat.messages,
    chatState: isChatState(persisted.chatState) ? persisted.chatState : chat.chatState,
  }

  const migratedProject: ProjectSession = {
    ...project,
    chats: [migratedChat],
    activeChatId: migratedChat.id,
    envVars: persisted.envVars ?? {},
    history: persisted.history ?? [],
  }

  return {
    projects: [migratedProject],
    activeProjectId: migratedProject.id,
    messages: migratedChat.messages,
    chatState: migratedChat.chatState,
    envVars: migratedProject.envVars,
    history: migratedProject.history,
  }
}

function createDefaultState(): Pick<ImraboState, 'projects' | 'activeProjectId' | 'messages' | 'chatState' | 'envVars' | 'history'> {
  const project = createProject('Project 1')
  const chat = getActiveChat(project)

  return {
    projects: [project],
    activeProjectId: project.id,
    messages: chat.messages,
    chatState: chat.chatState,
    envVars: project.envVars,
    history: project.history,
  }
}

export const useImraboStore = create<ImraboState>((set) => {
  const defaultState = createDefaultState()

  return {
    messages: defaultState.messages,
    projects: defaultState.projects,
    activeProjectId: defaultState.activeProjectId,
    aiConfig: DEFAULT_AI_CONFIG,
    envVars: defaultState.envVars,
    securityConfig: DEFAULT_SECURITY_CONFIG,
    settings: DEFAULT_APP_SETTINGS,
    history: defaultState.history,
    chatState: defaultState.chatState,
    isHydrated: false,
    isDrawerOpen: false,
    isMenuOpen: false,
    isManualApiModalOpen: false,
    addMessage: (message) =>
      set((state) => {
        const nextState = updateActiveProject(state, (project) => {
          const activeChat = getActiveChat(project)
          const nextMessages = [...activeChat.messages, message]
          const nextChat: ChatSession = {
            ...activeChat,
            messages: nextMessages,
            title:
              message.type === 'text' && message.role === 'user' && activeChat.title.startsWith('Chat ')
                ? message.content.trim().slice(0, 40) || activeChat.title
                : activeChat.title,
            updatedAt: Date.now(),
          }

          return {
            ...project,
            chats: project.chats.map((chat) => (chat.id === activeChat.id ? nextChat : chat)),
            updatedAt: Date.now(),
          }
        })

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    addAssistantMessage: (content) =>
      set((state) => {
        const assistantMessage: Message = {
          id: crypto.randomUUID(),
          role: 'assistant',
          type: 'text',
          content,
        }

        const nextState = updateActiveProject(state, (project) => {
          const activeChat = getActiveChat(project)
          const nextChat: ChatSession = {
            ...activeChat,
            messages: [...activeChat.messages, assistantMessage],
            updatedAt: Date.now(),
          }

          return {
            ...project,
            chats: project.chats.map((chat) => (chat.id === activeChat.id ? nextChat : chat)),
            updatedAt: Date.now(),
          }
        })

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    addPlannedAction: (action) =>
      set((state) => {
        const plannedMessage: Message = { id: crypto.randomUUID(), type: 'action', action }

        const nextState = updateActiveProject(state, (project) => {
          const activeChat = getActiveChat(project)
          const nextChat: ChatSession = {
            ...activeChat,
            messages: [...activeChat.messages, plannedMessage],
            updatedAt: Date.now(),
          }

          return {
            ...project,
            chats: project.chats.map((chat) => (chat.id === activeChat.id ? nextChat : chat)),
            updatedAt: Date.now(),
          }
        })

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    addApiResult: (action, response) =>
      set((state) => {
        const historyItem: ApiHistoryItem = {
          id: crypto.randomUUID(),
          createdAt: Date.now(),
          action,
          response,
        }

        const nextState = updateActiveProject(state, (project) => {
          const activeChat = getActiveChat(project)
          const nextChat: ChatSession = {
            ...activeChat,
            messages: [...activeChat.messages, { id: crypto.randomUUID(), type: 'api', content: response }],
            updatedAt: Date.now(),
          }

          return {
            ...project,
            chats: project.chats.map((chat) => (chat.id === activeChat.id ? nextChat : chat)),
            history: [historyItem, ...project.history].slice(0, 100),
            updatedAt: Date.now(),
          }
        })

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    addActionError: (action, error) =>
      set((state) => {
        const historyItem: ApiHistoryItem = {
          id: crypto.randomUUID(),
          createdAt: Date.now(),
          action,
          error,
        }

        const nextState = updateActiveProject(state, (project) => {
          const activeChat = getActiveChat(project)
          const nextChat: ChatSession = {
            ...activeChat,
            messages: [
              ...activeChat.messages,
              {
                id: crypto.randomUUID(),
                role: 'assistant',
                type: 'text',
                content: 'Request failed. Please review settings or try again.',
              },
            ],
            updatedAt: Date.now(),
          }

          return {
            ...project,
            chats: project.chats.map((chat) => (chat.id === activeChat.id ? nextChat : chat)),
            history: [historyItem, ...project.history].slice(0, 100),
            updatedAt: Date.now(),
          }
        })

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    createProject: () =>
      set((state) => {
        const nextProject = createProject(`Project ${state.projects.length + 1}`)
        const projects = [...state.projects, nextProject]
        const nextState = {
          projects,
          ...deriveView(projects, nextProject.id),
        }

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    createChat: () =>
      set((state) => {
        const nextChat = createChat(`Chat ${getActiveProject(state.projects, state.activeProjectId).chats.length + 1}`)
        const projects = state.projects.map((project) => {
          if (project.id !== state.activeProjectId) {
            return project
          }

          return {
            ...project,
            chats: [...project.chats, nextChat],
            activeChatId: nextChat.id,
            updatedAt: Date.now(),
          }
        })
        const nextState = {
          projects,
          ...deriveView(projects, state.activeProjectId),
        }

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    setActiveProject: (projectId) =>
      set((state) => {
        const projectExists = state.projects.some((project) => project.id === projectId)
        const nextState = {
          ...deriveView(state.projects, projectExists ? projectId : state.activeProjectId),
        }

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    setActiveChat: (chatId) =>
      set((state) => {
        const projects = state.projects.map((project) => {
          if (project.id !== state.activeProjectId) {
            return project
          }

          const chatExists = project.chats.some((chat) => chat.id === chatId)
          if (!chatExists) {
            return project
          }

          return {
            ...project,
            activeChatId: chatId,
            updatedAt: Date.now(),
          }
        })
        const nextState = {
          projects,
          ...deriveView(projects, state.activeProjectId),
        }

        void persistState({ ...state, ...nextState })
        return nextState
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
        const nextState = updateActiveProject(state, (project) => ({
          ...project,
          envVars: {
            ...project.envVars,
            [key]: value,
          },
          updatedAt: Date.now(),
        }))

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    setDrawerOpen: (open) => set(() => ({ isDrawerOpen: open })),
    setMenuOpen: (open) => set(() => ({ isMenuOpen: open })),
    setManualApiModalOpen: (open) => set(() => ({ isManualApiModalOpen: open })),
    setChatState: (chatState) =>
      set((state) => {
        const nextState = updateActiveProject(state, (project) => {
          const activeChat = getActiveChat(project)
          const nextChat: ChatSession = {
            ...activeChat,
            chatState,
            updatedAt: Date.now(),
          }

          return {
            ...project,
            chats: project.chats.map((chat) => (chat.id === activeChat.id ? nextChat : chat)),
            updatedAt: Date.now(),
          }
        })

        void persistState({ ...state, ...nextState })
        return nextState
      }),
    hydrate: async () => {
      const persisted = await getPersistedImraboState()

      if (!persisted) {
        const defaultState = createDefaultState()
        set(() => ({
          ...defaultState,
          aiConfig: DEFAULT_AI_CONFIG,
          securityConfig: DEFAULT_SECURITY_CONFIG,
          settings: DEFAULT_APP_SETTINGS,
          isHydrated: true,
        }))
        return
      }

      const persistedAiConfig = persisted.aiConfig ?? DEFAULT_AI_CONFIG
      const migratedAiConfig = {
        ...persistedAiConfig,
        baseUrl:
          persistedAiConfig.baseUrl ||
          (persistedAiConfig as unknown as { endpoint?: string }).endpoint ||
          DEFAULT_AI_CONFIG.baseUrl,
      }

      const migratedSecurityConfig = {
        ...DEFAULT_SECURITY_CONFIG,
        ...persisted.securityConfig,
      }

      const migratedSettings = persisted.settings || DEFAULT_APP_SETTINGS

      const legacyState = createStateFromLegacyPersistedState({
        ...persisted,
        messages: (persisted as Partial<PersistedImraboState> & { messages?: Message[] }).messages,
        envVars: (persisted as Partial<PersistedImraboState> & { envVars?: Record<string, string> }).envVars,
        history: (persisted as Partial<PersistedImraboState> & { history?: ApiHistoryItem[] }).history,
        chatState: (persisted as Partial<PersistedImraboState> & { chatState?: ChatState }).chatState,
      })

      const normalizedProjects =
        Array.isArray((persisted as Partial<PersistedImraboState> & { projects?: unknown }).projects) &&
        (persisted as Partial<PersistedImraboState> & { projects: unknown[] }).projects.length > 0
          ? (persisted as Partial<PersistedImraboState> & { projects: Partial<ProjectSession>[] }).projects.map(
              (project, index) => normalizeProject(project, index),
            )
          : legacyState.projects

      const activeProjectId =
        (persisted as Partial<PersistedImraboState> & { activeProjectId?: string }).activeProjectId ||
        legacyState.activeProjectId ||
        normalizedProjects[0].id

      const activeView = deriveView(normalizedProjects, activeProjectId)

      set(() => ({
        projects: normalizedProjects,
        ...activeView,
        aiConfig: migratedAiConfig,
        securityConfig: migratedSecurityConfig,
        settings: migratedSettings,
        isHydrated: true,
      }))
    },
  }
})
