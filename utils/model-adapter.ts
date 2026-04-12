import type { AIConfig } from './types'

export type ModelAdapter = {
  normalizationMode: 'strict' | 'tolerant'
  plannerHint: string
}

export function getModelAdapter(config: AIConfig): ModelAdapter {
  const modelName = config.model.trim().toLowerCase()

  if (config.provider === 'openai') {
    return {
      normalizationMode: 'strict',
      plannerHint: 'Keep output strict JSON.',
    }
  }

  if (config.provider === 'lmstudio') {
    const reasoningHeavy =
      modelName.includes('deepseek-r1') ||
      modelName.includes('qwq') ||
      modelName.includes('reason')

    return {
      normalizationMode: reasoningHeavy ? 'tolerant' : 'strict',
      plannerHint: reasoningHeavy
        ? 'Reason briefly, then output one final JSON object only.'
        : 'Output one JSON object only.',
    }
  }

  return {
    normalizationMode: 'tolerant',
    plannerHint: 'Output one JSON object only.',
  }
}