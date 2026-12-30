import { en, type ErrorKey } from '@workspace/shared/i18n'

export function fail(status: number, code: ErrorKey) {
  return Response.json({ code, error: en[code] }, { status })
}
