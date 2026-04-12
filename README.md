# Imrabo Browser Extension

Imrabo is a production-ready AI-powered API Workbench Chrome extension built with Manifest V3.

This refactor uses a chat-first interaction model with a minimal side panel UI.

## Stack

- React + Vite + TypeScript
- Tailwind CSS
- shadcn-style reusable UI components
- Zustand for UI/workbench state
- TanStack Query for API mutation/caching
- chrome.runtime + chrome.storage + chrome.sidePanel APIs

## Extension Structure

```
manifest.json
background/
  service-worker.ts
sidepanel/
  index.html
  main.tsx
  App.tsx
  components/
  hooks/
  store/
  lib/
content/
  content-script.ts
utils/
```

## Core Features

- Minimal chat UI:
  - Header: Imrabo + Menu
  - Scrollable chat messages
  - Bottom input row: [+] + input + send
- Unified message model with text/action/api/file/image messages
- Action menu for manual tools and attachments
- Modal-based configuration (AI provider, env vars, history, settings)
- Background API execution engine with retries and timeout guards
- AI service abstraction supporting OpenAI, LM Studio, and custom endpoints
- Strict action validation/sanitization before execution
- chrome.storage persistence for messages, env vars, AI config, and history

## Commands

- `npm run dev` -> run Vite dev server
- `npm run typecheck` -> TypeScript checks
- `npm run lint` -> ESLint
- `npm run build` -> build extension bundle and copy `manifest.json` to `dist/`

## Testing

- Master prompt suite: [docs/imrabo-master-test-matrix.md](docs/imrabo-master-test-matrix.md)
- Run checklist template: [docs/imrabo-test-run-checklist.md](docs/imrabo-test-run-checklist.md)

## Load in Chrome

1. Run `npm run build`
2. Open `chrome://extensions`
3. Enable Developer mode
4. Click "Load unpacked"
5. Select the `dist/` folder
6. Click the extension action icon to open Imrabo in the side panel

## AI Setup

1. Open Imrabo side panel
2. Click Menu (gear)
3. Select provider and set model/API key/base URL
4. Prompt example:

```
Generate a GET request for {{BASE_URL}}/users with bearer auth
```

The AI returns a structured action payload only. Imrabo validates and sanitizes the action before any execution in the background runtime.

## Security Notes

- Secrets are not embedded in source code.
- API calls execute in the background worker, not directly from UI components.
- AI action payloads are validated before request execution.
