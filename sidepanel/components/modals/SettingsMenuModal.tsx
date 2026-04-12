import { useState } from 'react'
import { Modal } from './Modal'
import { useImraboStore } from '../../store/useImraboStore'
import type { AiProvider } from '../../../utils/types'

export function SettingsMenuModal() {
  const isOpen = useImraboStore((s) => s.isMenuOpen)
  const setMenuOpen = useImraboStore((s) => s.setMenuOpen)
  const aiConfig = useImraboStore((s) => s.aiConfig)
  const updateAiConfig = useImraboStore((s) => s.updateAiConfig)
  const envVars = useImraboStore((s) => s.envVars)
  const securityConfig = useImraboStore((s) => s.securityConfig)
  const settings = useImraboStore((s) => s.settings)
  const updateSecurityConfig = useImraboStore((s) => s.updateSecurityConfig)
  const updateSettings = useImraboStore((s) => s.updateSettings)
  const history = useImraboStore((s) => s.history)
  const [envKey, setEnvKey] = useState('')
  const [envValue, setEnvValue] = useState('')
  const upsertEnvVar = useImraboStore((s) => s.upsertEnvVar)

  return (
    <Modal title="Imrabo Menu" open={isOpen} onClose={() => setMenuOpen(false)}>
      <div className="space-y-3 text-xs">
        <section className="rounded border border-slate-200 p-2">
          <p className="mb-2 font-semibold text-slate-700">AI Provider</p>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={aiConfig.provider}
              onChange={(e) => {
                const provider = e.target.value as AiProvider
                updateAiConfig({
                  provider,
                  baseUrl:
                    provider === 'openai'
                      ? 'https://api.openai.com'
                      : provider === 'lmstudio'
                        ? 'http://localhost:1234'
                        : aiConfig.baseUrl,
                })
              }}
              className="h-8 rounded border border-slate-300 px-2"
            >
              <option value="openai">OpenAI</option>
              <option value="lmstudio">LM Studio</option>
              <option value="custom">Custom</option>
            </select>
            <input
              value={aiConfig.model}
              onChange={(e) => updateAiConfig({ model: e.target.value })}
              className="h-8 rounded border border-slate-300 px-2"
              placeholder="Model"
            />
            <input
              type="password"
              value={aiConfig.apiKey || ''}
              onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
              className="h-8 rounded border border-slate-300 px-2"
              placeholder="API Key"
            />
            <input
              value={aiConfig.baseUrl}
              onChange={(e) => updateAiConfig({ baseUrl: e.target.value })}
              className="h-8 rounded border border-slate-300 px-2"
              placeholder="Base URL (e.g. http://localhost:1234)"
            />
          </div>
        </section>

        <section className="rounded border border-slate-200 p-2">
          <p className="mb-2 font-semibold text-slate-700">Environment Variables</p>
          <div className="mb-2 grid grid-cols-[1fr_1fr_auto] gap-2">
            <input
              value={envKey}
              onChange={(e) => setEnvKey(e.target.value)}
              className="h-8 rounded border border-slate-300 px-2"
              placeholder="KEY"
            />
            <input
              value={envValue}
              onChange={(e) => setEnvValue(e.target.value)}
              className="h-8 rounded border border-slate-300 px-2"
              placeholder="value"
            />
            <button
              type="button"
              onClick={() => {
                if (!envKey.trim()) return
                upsertEnvVar(envKey.trim(), envValue)
                setEnvKey('')
                setEnvValue('')
              }}
              className="rounded border border-slate-300 px-2"
            >
              Add
            </button>
          </div>
          <ul className="max-h-24 space-y-1 overflow-auto">
            {Object.entries(envVars).map(([key, value]) => (
              <li key={key} className="rounded bg-slate-100 px-2 py-1">
                {key} = {value}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded border border-slate-200 p-2">
          <p className="mb-2 font-semibold text-slate-700">Security</p>
          <textarea
            value={securityConfig.allowedDomains.join('\n')}
            onChange={(e) =>
              updateSecurityConfig({
                allowedDomains: e.target.value
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean),
              })
            }
            className="min-h-20 w-full rounded border border-slate-300 p-2"
            placeholder="Allowed domains, one per line (empty = allow all)"
          />
          <label className="mt-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={securityConfig.confirmDangerous}
              onChange={(e) => updateSecurityConfig({ confirmDangerous: e.target.checked })}
            />
            Confirm dangerous methods (DELETE, PUT)
          </label>
          <label className="mt-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={securityConfig.allowLocalhost}
              onChange={(e) => updateSecurityConfig({ allowLocalhost: e.target.checked })}
            />
            Allow localhost (development only)
          </label>
        </section>

        <section className="rounded border border-slate-200 p-2">
          <p className="mb-2 font-semibold text-slate-700">Debug</p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.debugMode}
              onChange={(e) => updateSettings({ debugMode: e.target.checked })}
            />
            Enable debug logs (redacted)
          </label>
        </section>

        <section className="rounded border border-slate-200 p-2">
          <p className="mb-2 font-semibold text-slate-700">API History</p>
          <ul className="max-h-24 space-y-1 overflow-auto">
            {history.length === 0 ? <li className="text-slate-500">No history yet.</li> : null}
            {history.map((item) => (
              <li key={item.id} className="rounded bg-slate-100 px-2 py-1">
                {new Date(item.createdAt).toLocaleTimeString()} - {item.action.type}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded border border-slate-200 p-2">
          <p className="font-semibold text-slate-700">Settings</p>
          <p className="text-slate-500">All API execution is background-only and validated before execution.</p>
        </section>
      </div>
    </Modal>
  )
}
