import type { ClientRect, CollisionDetection } from '@dnd-kit/core'
import { describe, expect, it } from 'vitest'
import { findCollisions, resolvePointerDrop } from './dropPosition'

/** 左上の位置と大きさから、四角を作る */
function rect(left: number, top: number, width: number, height: number): ClientRect {
  return { left, top, width, height, right: left + width, bottom: top + height }
}

// 未着手のカラム（x:0〜300、y:0〜500）に、カード A（y:40〜100）と B（y:110〜170）
// 作業中のカラム（x:320〜620、y:0〜500）は空
const columns = [
  { id: 'column:todo', rect: rect(0, 0, 300, 500) },
  { id: 'column:doing', rect: rect(320, 0, 300, 500) },
]
const cards = [
  { id: 1, rect: rect(10, 40, 280, 60) },
  { id: 2, rect: rect(10, 110, 280, 60) },
]

describe('resolvePointerDrop（マウスで離した場所から、落とし先を決める）', () => {
  it('カードの上で離したら、そのカード', () => {
    expect(resolvePointerDrop({ x: 100, y: 130 }, columns, cards)).toBe(2)
  })

  it('カードとカードのすき間で離したら、近いほうのカード（いちばん下にはしない）', () => {
    expect(resolvePointerDrop({ x: 100, y: 103 }, columns, cards)).toBe(1)
    expect(resolvePointerDrop({ x: 100, y: 108 }, columns, cards)).toBe(2)
  })

  it('カラムの見出し（最初のカードより上）で離したら、いちばん上のカード', () => {
    expect(resolvePointerDrop({ x: 100, y: 10 }, columns, cards)).toBe(1)
  })

  it('最後のカードより下の空いている所で離したら、カラム（いちばん下に入る）', () => {
    expect(resolvePointerDrop({ x: 100, y: 400 }, columns, cards)).toBe('column:todo')
  })

  it('カードのない空のカラムで離したら、そのカラム（R-14）', () => {
    expect(resolvePointerDrop({ x: 400, y: 200 }, columns, cards)).toBe('column:doing')
  })

  it('カラムの外（すき間・右の余白・見出しの帯の外）で離したら、落とし先なし（元の場所に戻す R-15）', () => {
    expect(resolvePointerDrop({ x: 310, y: 200 }, columns, cards)).toBeNull()
    expect(resolvePointerDrop({ x: 900, y: 200 }, columns, cards)).toBeNull()
    expect(resolvePointerDrop({ x: 100, y: 600 }, columns, cards)).toBeNull()
  })
})

/** dnd-kit が落とし先の決め方に渡すもののうち、使う所だけを作る */
function collisionArgs(
  pointer: { x: number; y: number } | null,
): Parameters<CollisionDetection>[0] {
  const areas = [...columns, ...cards]
  return {
    pointerCoordinates: pointer,
    collisionRect: rect(10, 110, 280, 60),
    droppableContainers: areas.map(({ id }) => ({ id })),
    droppableRects: new Map(areas.map((area) => [area.id, area.rect])),
  } as unknown as Parameters<CollisionDetection>[0]
}

describe('findCollisions（D&D の落とし先の決め方）', () => {
  it('マウスのときは、離した場所のカードやカラムにする', () => {
    expect(findCollisions(collisionArgs({ x: 100, y: 130 }))).toEqual([{ id: 2 }])
    expect(findCollisions(collisionArgs({ x: 400, y: 200 }))).toEqual([{ id: 'column:doing' }])
  })

  it('マウスがカラムの外なら、どこにも落とさない（R-15）', () => {
    expect(findCollisions(collisionArgs({ x: 900, y: 200 }))).toEqual([])
  })

  it('キーボードのとき（矢印の位置がない）は、いちばん近いカードにする', () => {
    expect(findCollisions(collisionArgs(null))[0]?.id).toBe(2)
  })
})
