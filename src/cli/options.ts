/**
 * Apply CLI precedence and SORM_API_KEY fallback.
 *
 * Validation of the resulting values is left to createSheetsAuth.
 */
export function resolvePullAuth(options: {
  credentials?: string
  apiKey?: string
  envApiKey?: string
}): { credentials?: string; apiKey?: string } {
  if (options.credentials !== undefined) {
    return options.apiKey !== undefined
      ? { credentials: options.credentials, apiKey: options.apiKey }
      : { credentials: options.credentials }
  }

  if (options.apiKey !== undefined) {
    return { apiKey: options.apiKey }
  }

  const envApiKey = options.envApiKey?.trim()
  return envApiKey ? { apiKey: envApiKey } : {}
}
