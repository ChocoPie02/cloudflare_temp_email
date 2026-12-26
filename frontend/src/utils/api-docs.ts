import { APP_CONFIG } from '../config'

/**
 * Link to the Swagger UI page the frontend serves at /api-docs/.
 * The page finds the worker by itself; ?api= keeps the link working when it
 * is opened from a build whose runtime config differs.
 */
export const getApiDocsUrl = (tab?: 'mailbox' | 'user' | 'admin' | 'public'): string => {
  const params = new URLSearchParams()
  const apiBase = APP_CONFIG.API_BASE.replace(/\/$/, '')
  if (apiBase) params.set('api', apiBase)
  if (tab) params.set('tab', tab)
  const query = params.toString()
  return query ? `/api-docs/?${query}` : '/api-docs/'
}
