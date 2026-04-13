export const SENSITIVE_ACTIONS = new Set([
  'SET_COOKIES',
  'CLEAR_COOKIES',
  'WRITE_FILE',
  'READ_FILE',
  'EXECUTE_API',
])

export const DEFAULT_ALLOWED_ACTIONS = new Set<string>([
  // default conservative allowlist: basic browser interactions and reads
  'BROWSER_NAVIGATE',
  'BROWSER_OPEN_TAB',
  'BROWSER_OPEN_MULTIPLE_TABS',
  'BROWSER_SWITCH_TAB',
  'BROWSER_LIST_TABS',
  'BROWSER_RELOAD',
  'BROWSER_BACK',
  'BROWSER_FORWARD',
  'BROWSER_CLOSE_TAB',
  'BROWSER_FIND',
  'BROWSER_CLICK',
  'BROWSER_INPUT',
  'BROWSER_SCROLL',
  'BROWSER_SELECT',
  'BROWSER_HOVER',
  'BROWSER_SCREENSHOT',
  'BROWSER_GET_DOM',
  'BROWSER_GET_TEXT',
  'PARSE_PAGE',
  'EXTRACT_ENTITIES',
  'SUMMARIZE_PAGE',
  'DOWNLOAD_FILE',
  'LIST_FILES',
  'GET_LOCAL_STORAGE',
  'WAIT',
  'LOG',
  'NOTIFY',
  'PLAN',
  'THINK',
  'VALIDATE',
])

// Patterns that indicate unsafe selectors or attempts to access globals
export const UNSAFE_SELECTOR_PATTERNS: RegExp[] = [
  /document\./i,
  /window\./i,
  /eval\s*\(/i,
  /<\s*script/i,
  /javascript:/i,
  /innerHTML/i,
  /outerHTML/i,
]

export const SUSPICIOUS_PAYLOAD_PATTERNS: RegExp[] = [/password|secret|token|api[_-]?key/i]
