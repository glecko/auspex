const SPECIAL: Record<string, string> = {
  þ: 'th', ð: 'd', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ß: 'ss', ı: 'i',
}

export function foldCharacter(char: string): string {
  const lower = char.toLowerCase()
  return SPECIAL[lower] ?? lower.normalize('NFD').replace(/\p{M}/gu, '')
}

export const fold = (name: string): string => Array.from(name, foldCharacter).join('')
