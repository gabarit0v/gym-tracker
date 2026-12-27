import { expect, it } from 'vitest'
import { toCloudError } from './errors'

it('tells apart what to retry and what to show', () => {
  const kind = (e: unknown) => toCloudError(e).kind
  // texts of Chrome, Safari and Firefox when there is no network
  for (const m of ['TypeError: Failed to fetch', 'TypeError: Load failed', 'NetworkError when attempting to fetch resource.', 'FetchError: ']) expect(kind({ message: m, code: '' })).toBe('offline')
  expect(kind({ message: 'x', status: 503 })).toBe('offline')
  expect(kind({ code: 'PGRST301', message: 'JWT expired' })).toBe('offline')
  expect(kind({ code: '23505', message: 'duplicate key' })).toBe('taken')
  expect(kind({ message: 'The resource already exists', status: 400, statusCode: '409' })).toBe('taken')
  expect(kind({ code: 'PGRST205', message: "Could not find the table 'public.post_cards'" })).toBe('setup')
  expect(kind({ code: 'PGRST202', message: 'Could not find the function' })).toBe('setup')
  expect(kind({ message: 'Bucket not found', status: 400, statusCode: '404' })).toBe('setup')
  expect(kind({ code: '42501', message: 'row-level security' })).toBe('refused')
  expect(kind({ code: '23503', message: 'foreign key', status: 409 })).toBe('refused')
  expect(kind(null)).toBe('refused')
})
