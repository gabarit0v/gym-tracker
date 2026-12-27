export type NavKind = 'push' | 'pop' | 'tab'

const TAB_ROOTS = ['/', '/programs', '/stats', '/ai', '/settings']

/**
 * Tells where the user is moving, to slide the new screen in from the right side.
 * `stack` is the list of visited paths, last one is the current screen.
 */
export function nextNav(stack: string[], path: string): { kind: NavKind; stack: string[] } {
  if (stack.length > 1 && stack[stack.length - 2] === path) {
    const from = stack[stack.length - 1]
    return { kind: TAB_ROOTS.includes(from) ? 'tab' : 'pop', stack: stack.slice(0, -1) }
  }
  return { kind: TAB_ROOTS.includes(path) ? 'tab' : 'push', stack: [...stack, path] }
}
