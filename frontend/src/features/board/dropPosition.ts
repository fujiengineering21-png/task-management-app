import {
  closestCorners,
  type ClientRect,
  type CollisionDetection,
  type UniqueIdentifier,
} from '@dnd-kit/core'

interface Point {
  x: number
  y: number
}

interface Area<T extends UniqueIdentifier> {
  id: T
  rect: ClientRect
}

function contains(rect: ClientRect, point: Point): boolean {
  return (
    point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
  )
}

function centerY(rect: ClientRect): number {
  return (rect.top + rect.bottom) / 2
}

/**
 * マウスで離した場所から、落とし先（カードの番号か、カラムの名前）を決める。
 * - カラムの外 → null（元の場所に戻す R-15）
 * - カードの上 → そのカード
 * - カードとカードのすき間・見出し → 上下でいちばん近いカード（いちばん下には飛ばさない）
 * - 最後のカードより下の空いている所・空のカラム → カラム（いちばん下に入る R-14）
 */
export function resolvePointerDrop(
  point: Point,
  columns: readonly Area<string>[],
  cards: readonly Area<number>[],
): UniqueIdentifier | null {
  const column = columns.find((item) => contains(item.rect, point))
  if (!column) {
    return null
  }
  const inColumn = cards.filter((card) => {
    const middle = (card.rect.left + card.rect.right) / 2
    return middle >= column.rect.left && middle <= column.rect.right
  })
  const hit = inColumn.find((card) => contains(card.rect, point))
  if (hit) {
    return hit.id
  }
  const lowest = Math.max(...inColumn.map((card) => card.rect.bottom))
  if (inColumn.length === 0 || point.y > lowest) {
    return column.id
  }
  const nearest = inColumn.reduce((best, card) =>
    Math.abs(centerY(card.rect) - point.y) < Math.abs(centerY(best.rect) - point.y) ? card : best,
  )
  return nearest.id
}

/**
 * D&D の落とし先の決め方。
 * マウスのときは resolvePointerDrop で決める（カラムの外で離したら、どこにも落とさない）。
 * キーボードのとき（矢印の位置がない）は、dnd-kit の「いちばん近い角」で決める
 */
export const findCollisions: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) {
    return closestCorners(args)
  }
  const areas = args.droppableContainers.flatMap((container) => {
    const rect = args.droppableRects.get(container.id)
    return rect ? [{ id: container.id, rect }] : []
  })
  const columns = areas.filter((area): area is Area<string> => typeof area.id === 'string')
  const cards = areas.filter((area): area is Area<number> => typeof area.id === 'number')
  const id = resolvePointerDrop(args.pointerCoordinates, columns, cards)
  return id === null ? [] : [{ id }]
}
