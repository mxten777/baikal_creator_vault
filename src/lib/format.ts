const pad = (value: number) => String(value).padStart(2, '0')

export function formatDate(value: string | null | undefined): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return `${formatDate(value)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const WRAPPING_BRACKETS = /^[〈《「『<](.+)[〉》」』>]$/

// Project names are free text. A leading "P02" style code is shown as an eyebrow when present.
export function splitProjectName(name: string): { code: string | null; title: string } {
  const trimmed = name.trim()
  const match = trimmed.match(/^(P\d{1,3})\s*[·:\-–—]?\s*(.+)$/i)
  const code = match ? match[1].toUpperCase() : null
  const rest = match ? match[2].trim() : trimmed
  const unwrapped = rest.match(WRAPPING_BRACKETS)
  return { code, title: unwrapped ? unwrapped[1].trim() : rest }
}
