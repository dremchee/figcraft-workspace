import { isErrorKey, type ErrorKey } from '@workspace/shared/i18n'
import { t } from './i18n.ts'
import { FetchError, ofetch, type Fetch } from 'ofetch'
import type { Command, Design, Editor, FigcraftAccess, NotificationFeed } from '@workspace/shared'

export interface Grant {
  access: FigcraftAccess
  expiresAt: string
  joinUrl: string
}

export class ApiError extends Error {
  readonly code: ErrorKey
  constructor(code: ErrorKey) {
    super(t(code))
    this.code = code
  }
}

const endpoint = '/api/workspace'
const api = ofetch.create({
  cache: 'no-store',
  retry: false,
  responseType: 'json',
  onResponse({ response }) {
    const data: unknown = response._data
    if (response.ok && (!data || typeof data !== 'object' || Array.isArray(data))) {
      throw new ApiError('errors.response')
    }
  },
  onRequestError({ error }) {
    if (error.name === 'AbortError') throw new ApiError('errors.cancelled')
    if (error.name === 'TimeoutError') throw new ApiError('errors.timeout')
    throw new ApiError('errors.network')
  },
})

async function execute<T>(send: typeof api, data?: Command | FormData): Promise<T> {
  try {
    return await send<T>(endpoint, data ? { method: 'POST', body: data } : { timeout: 30_000 })
  } catch (error) {
    if (!(error instanceof FetchError)) throw error
    // Login failures belong on the form. Public links also work without a session.
    if (
      error.status === 401 &&
      data &&
      (data instanceof FormData || !['login', 'register', 'lookup', 'guest'].includes(data.action))
    )
      location.reload()
    const code: unknown = error.data?.code
    if (isErrorKey(code)) throw new ApiError(code)
    const detail = error.data?.error
    // eslint-disable-next-line preserve-caught-error -- FetchError can retain credentials and invite tokens.
    if (typeof detail === 'string' && detail) throw Error(detail)
    throw new ApiError('errors.action')
  }
}

export function request<T = { id: string }>(data?: Command | FormData) {
  return execute<T>(api, data)
}

export function notifications(details: boolean, signal: AbortSignal) {
  return api<NotificationFeed>(endpoint, {
    query: { notifications: details ? 'list' : 'count' },
    signal,
    timeout: 10000,
  })
}

export function invite(fileId: string, editor: Editor) {
  return request<Grant>({ action: 'open', fileId, editor })
}

export async function refreshThumbnail(id: string, signal: AbortSignal) {
  try {
    const result = await api<Pick<Design, 'thumbnail'>>(endpoint, {
      query: { thumbnail: id, refresh: 1 },
      signal,
    })
    return result.thumbnail
  } catch (error) {
    if (error instanceof FetchError && [401, 403, 404].includes(error.status ?? 0)) return null
    throw error
  }
}

// Only multipart uploads need XHR's upload progress events. ofetch still handles
// the response, session expiry and errors in the same way as other commands.
function uploadTransport(progress: (value: number) => void, signal: AbortSignal) {
  return (url: RequestInfo | URL, options?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'))
      if (!(options?.body instanceof FormData)) return reject(new TypeError('Expected a multipart upload'))
      const xhr = new XMLHttpRequest()
      const abort = () => xhr.abort()
      xhr.open('POST', String(url))
      xhr.upload.onprogress = e => {
        if (e.lengthComputable) progress(Math.floor((100 * e.loaded) / e.total))
      }
      xhr.upload.onload = () => progress(100)
      xhr.onload = () => {
        if (!xhr.status) return reject(new TypeError('Network error'))
        const body = [204, 205, 304].includes(xhr.status) ? null : xhr.responseText
        resolve(new Response(body, { status: xhr.status }))
      }
      xhr.onerror = () => reject(new TypeError('Network error'))
      xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
      xhr.onloadend = () => signal.removeEventListener('abort', abort)
      signal.addEventListener('abort', abort, { once: true })
      xhr.send(options.body)
    })
}

export async function uploadArchive(
  file: File,
  projectId: string,
  progress: (value: number) => void,
  signal: AbortSignal,
) {
  const body = new FormData()
  body.set('file', file)
  body.set('projectId', projectId)
  const upload = api.create({}, { fetch: uploadTransport(progress, signal) as Fetch })
  const result = await execute<{ id: string }>(upload, body)
  if (!result.id) throw new ApiError('errors.import')
}
