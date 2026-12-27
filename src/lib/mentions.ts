// "@name" in the text of a post. Names are Latin letters, digits, dot and underscore, 3-20 characters (see lib/account.ts).
// An "@" inside a word is an e-mail address, not a mention.
const MENTION = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,20})(?![A-Za-z0-9_])/g
/** "with @anna." - the dot belongs to the sentence */
const trim = (name: string) => name.replace(/\.+$/, '')

export type Piece = string | { name: string }

/** Cuts a text into plain parts and mentions, for showing them as links */
export function splitMentions(text: string): Piece[] {
  const out: Piece[] = []
  let at = 0
  for (const m of text.matchAll(MENTION)) {
    const name = trim(m[2])
    if (name.length < 3) continue
    const start = m.index + m[1].length
    if (start > at) out.push(text.slice(at, start))
    out.push({ name })
    at = start + 1 + name.length
  }
  if (at < text.length) out.push(text.slice(at))
  return out
}

export const isMentioned = (text: string, username: string) =>
  splitMentions(text).some((p) => typeof p !== 'string' && p.name.toLowerCase() === trim(username).toLowerCase())

/** What is being typed right now: "@an|" gives { from: position of "@", query: "an" } */
export function typedMention(text: string, caret: number): { from: number; query: string } | null {
  const m = /(?:^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{0,20})$/.exec(text.slice(0, caret))
  return m && { from: caret - m[1].length - 1, query: m[1] }
}

/** Puts the chosen name instead of the typed beginning. A space follows, so that the person can go on writing. */
export function putMention(text: string, from: number, caret: number, username: string): { text: string; caret: number } {
  const rest = text.slice(caret)
  const head = `${text.slice(0, from)}@${username}${/^\s/.test(rest) ? '' : ' '}`
  return { text: head + rest, caret: head.length + (/^\s/.test(rest) ? 1 : 0) }
}
