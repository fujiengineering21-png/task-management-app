/**
 * 入力欄の中身が previous から next に変わるときに、上限（max 文字）を超えないようにした中身を返す。
 * 文字数はサーバーと同じく、絵文字も1文字と数える（API設計 3.4）。
 * 超える分は、新しく入れた所を切り詰める（もとからあった文字は消さない R-06）
 */
export function limitInput(previous: string, next: string, max: number): string {
  // [...文字列] は、絵文字を1つの文字として分ける
  const before = [...previous]
  const after = [...next]
  // 上限の中か、長くなっていない（消した・置き換えた）ときは、そのまま
  if (after.length <= max || after.length <= before.length) {
    return next
  }
  // 前と後ろの変わっていない部分を数えて、新しく入れた所を見つける
  const shorter = Math.min(before.length, after.length)
  let head = 0
  while (head < shorter && before[head] === after[head]) {
    head += 1
  }
  let tail = 0
  while (tail < shorter - head && before.at(-1 - tail) === after.at(-1 - tail)) {
    tail += 1
  }
  const room = Math.max(max - head - tail, 0)
  const end = after.length - tail
  return [
    ...after.slice(0, head),
    ...after.slice(head, end).slice(0, room),
    ...after.slice(end),
  ].join('')
}
