// Turns the backup into one line of text for the server and back: gzip, then (optionally) AES-GCM, then base64.
// The password never leaves the phone and is not stored: only the key made from it is.
export interface CryptoInfo {
  v: 1
  kdf: 'PBKDF2-SHA256'
  rounds: number
  salt: string
  cipher: 'AES-GCM'
  iv: string
}
export type KeyInfo = Pick<CryptoInfo, 'rounds' | 'salt'>
export interface VaultKey extends KeyInfo {
  key: CryptoKey
}
export class WrongPassword extends Error {
  constructor() {
    super('Неверный пароль резервной копии')
  }
}

export const ROUNDS = 600_000
type Bytes = Uint8Array<ArrayBuffer>

export function toBase64(b: Bytes): string {
  let s = ''
  // in pieces: a long list of arguments overflows the stack
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
export function fromBase64(s: string): Bytes {
  const raw = atob(s)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))
const pipe = async (b: Bytes, through: ReadableWritablePair<Uint8Array, BufferSource>) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(through)).arrayBuffer())

/** Makes the key from the password. Slow on purpose, so that passwords cannot be guessed quickly. */
export async function makeKey(password: string, info: KeyInfo = { salt: toBase64(random(16)), rounds: ROUNDS }): Promise<VaultKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(info.salt), iterations: info.rounds },
    base,
    { name: 'AES-GCM', length: 256 },
    false, // cannot be read back, even by the app itself
    ['encrypt', 'decrypt'],
  )
  return { key, salt: info.salt, rounds: info.rounds }
}

/** The first byte tells whether the rest is compressed: old browsers cannot do that. */
export async function pack(text: string, key?: VaultKey): Promise<{ payload: string; crypto: CryptoInfo | null }> {
  const plain = new TextEncoder().encode(text)
  const zip = typeof CompressionStream !== 'undefined'
  const body = zip ? await pipe(plain, new CompressionStream('gzip')) : plain
  const bytes = new Uint8Array(body.length + 1)
  bytes[0] = zip ? 1 : 0
  bytes.set(body, 1)
  if (!key) return { payload: toBase64(bytes), crypto: null }
  const iv = random(12) // a new one every time, the same key and iv must never meet twice
  const secret = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key.key, bytes))
  return { payload: toBase64(secret), crypto: { v: 1, kdf: 'PBKDF2-SHA256', rounds: key.rounds, salt: key.salt, cipher: 'AES-GCM', iv: toBase64(iv) } }
}

/** Throws WrongPassword when the key does not fit; a damaged copy looks the same. */
export async function unpack(payload: string, info: CryptoInfo | null, key?: VaultKey): Promise<string> {
  let bytes = fromBase64(payload)
  if (info) {
    if (info.v !== 1) throw new Error('Копия создана в более новой версии приложения. Обновите приложение')
    if (!key) throw new WrongPassword()
    try {
      bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(info.iv) }, key.key, bytes))
    } catch {
      throw new WrongPassword()
    }
  }
  const body = bytes.slice(1)
  if (bytes[0] === 1 && typeof DecompressionStream === 'undefined') throw new Error('Версия браузера не поддерживает открытие копии. Обновите систему телефона')
  return new TextDecoder().decode(bytes[0] === 1 ? await pipe(body, new DecompressionStream('gzip')) : body)
}
