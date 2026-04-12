export function resolveEnvironmentVariables(
  raw: string,
  env: Record<string, string>,
): string {
  return raw.replace(/\{\{\s*([A-Z0-9_\-.]+)\s*\}\}/gi, (_, key: string) => {
    return env[key] ?? ''
  })
}
