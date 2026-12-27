/** Names are compared without case, spaces and the ё/е difference. */
export const nameKey = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()
