export function obj(value: unknown): Record<string,unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string,unknown> : {}
}
export function array(value:unknown): unknown[] {
  if (!Array.isArray(value)) throw Error('API вернуло неожиданные данные.')
  return value
}
export function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}
export function numberValue(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}
export function positiveId(value: unknown) {
  const num = numberValue(value)
  return Number.isSafeInteger(num) && num > 0 ? num : 0
}
export function mapped<T>(input:unknown, parse:(item:unknown)=>T|undefined): T[] {
  const rows = array(input)
  const result:T[] = []
  for (const row of rows) {
    const item = parse(row)
    if (item!==undefined) result.push(item)
  }
  if (rows.length && !result.length) throw Error('API вернуло неожиданные данные.')
  return result
}
