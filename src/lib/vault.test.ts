import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeKey, pack, unpack, WrongPassword } from './vault'

const text = JSON.stringify({ app: 'gym-tracker', note: 'Жим лёжа 🏋️', list: Array.from({ length: 5000 }, (_, i) => i % 7) })
const fast = { rounds: 1000, salt: 'c2FsdHNhbHRzYWx0c2FsdA==' }
afterEach(() => vi.unstubAllGlobals())

describe('backup packing', () => {
  it('comes back the same and is smaller', async () => {
    const { payload, crypto } = await pack(text)
    expect(crypto).toBeNull()
    expect(payload.length).toBeLessThan(text.length / 5)
    expect(await unpack(payload, null)).toBe(text)
  })
  it('works without compression in the browser', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    const { payload } = await pack(text)
    vi.unstubAllGlobals()
    expect(await unpack(payload, null)).toBe(text)
  })
})

describe('encryption', () => {
  it('opens with the right password on another phone', async () => {
    const { payload, crypto } = await pack(text, await makeKey('correct horse', fast))
    expect(atob(payload)).not.toContain('gym-tracker')
    expect(await unpack(payload, crypto, await makeKey('correct horse', crypto!))).toBe(text)
  })
  it('a wrong password, no password and a damaged copy do not open', async () => {
    const { payload, crypto } = await pack(text, await makeKey('correct horse', fast))
    await expect(unpack(payload, crypto, await makeKey('Correct horse', crypto!))).rejects.toThrow(WrongPassword)
    await expect(unpack(payload, crypto)).rejects.toThrow(WrongPassword)
    const broken = (payload[40] === 'A' ? 'B' : 'A') + payload.slice(1, 40) + (payload[40] === 'A' ? 'B' : 'A') + payload.slice(41)
    await expect(unpack(broken, crypto, await makeKey('correct horse', crypto!))).rejects.toThrow(WrongPassword)
  })
  it('never repeats the iv, uses a new salt for a new password, and the key cannot be read out', async () => {
    const key = await makeKey('correct horse', fast)
    const [a, b] = [await pack(text, key), await pack(text, key)]
    expect(a.crypto!.iv).not.toBe(b.crypto!.iv)
    expect(a.payload).not.toBe(b.payload)
    const [x, y] = [await makeKey('one'), await makeKey('one')]
    expect(x.salt).not.toBe(y.salt)
    expect(x.rounds).toBeGreaterThanOrEqual(600_000)
    await expect(crypto.subtle.exportKey('raw', x.key)).rejects.toThrow()
  })
  it('the info next to the copy does not contain the password', async () => {
    expect(JSON.stringify((await pack(text, await makeKey('correct horse', fast))).crypto)).not.toContain('correct')
  })
})
