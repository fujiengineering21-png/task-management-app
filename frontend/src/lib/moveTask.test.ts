import { describe, expect, it } from 'vitest'
import type { Task } from '../api/schemas'
import { makeTask } from '../test/fixtures'
import { columnDropId, findDropTarget, moveTaskInList, placeOf } from './moveTask'

/** 未着手：A(0)・B(1)・C(2)。作業中：D(0)・E(1)。完了：なし */
const tasks: Task[] = [
  makeTask({ id: 1, title: 'A', status: 'todo', position: 0 }),
  makeTask({ id: 2, title: 'B', status: 'todo', position: 1 }),
  makeTask({ id: 3, title: 'C', status: 'todo', position: 2 }),
  makeTask({ id: 4, title: 'D', status: 'doing', position: 0 }),
  makeTask({ id: 5, title: 'E', status: 'doing', position: 1 }),
]

/** カラムごとに「番号:position」を、上から順に並べる（結果を読みやすくするため） */
function layout(list: Task[]): Record<string, string[]> {
  const result: Record<string, string[]> = { todo: [], doing: [], done: [] }
  const sorted = [...list].sort((a, b) => a.position - b.position)
  for (const task of sorted) {
    result[task.status].push(`${task.id}:${task.position}`)
  }
  return result
}

describe('moveTaskInList（D&D のあとの並びを計算する）', () => {
  it('同じカラムの中で上へ動かすと、差し込んだ位置から下が1つずつずれる（F-21）', () => {
    expect(layout(moveTaskInList(tasks, 3, 'todo', 0))).toEqual({
      todo: ['3:0', '1:1', '2:2'],
      doing: ['4:0', '5:1'],
      done: [],
    })
  })

  it('同じカラムの中で下へ動かすと、抜けた位置から下が1つずつ詰まる（F-21）', () => {
    expect(layout(moveTaskInList(tasks, 1, 'todo', 2)).todo).toEqual(['2:0', '3:1', '1:2'])
  })

  it('別のカラムへ動かすと、移動先に差し込んで振り直し、移動元も詰める（F-20）', () => {
    expect(layout(moveTaskInList(tasks, 2, 'doing', 1))).toEqual({
      todo: ['1:0', '3:1'],
      doing: ['4:0', '2:1', '5:2'],
      done: [],
    })
  })

  it('空のカラムへ動かせる（R-14）', () => {
    expect(layout(moveTaskInList(tasks, 2, 'done', 0)).done).toEqual(['2:0'])
  })

  it('位置が大きすぎるときは、いちばん下に置く', () => {
    expect(layout(moveTaskInList(tasks, 2, 'doing', 99)).doing).toEqual(['4:0', '5:1', '2:2'])
  })

  it('動かしたタスクのほかの項目と、元の一覧は変えない', () => {
    const moved = moveTaskInList(tasks, 2, 'doing', 0)

    expect(moved.find((task) => task.id === 2)).toMatchObject({ title: 'B', status: 'doing' })
    expect(tasks.find((task) => task.id === 2)).toMatchObject({ status: 'todo', position: 1 })
  })

  it('ない番号を渡したら、元の並びのまま返す', () => {
    expect(layout(moveTaskInList(tasks, 99, 'doing', 0))).toEqual(layout(tasks))
  })
})

describe('placeOf（タスクがどのカラムの何番目にあるか）', () => {
  it('カラムと、上から何番目かを返す。ないときは null', () => {
    expect(placeOf(tasks, 5)).toEqual({ status: 'doing', index: 1 })
    expect(placeOf(tasks, 99)).toBeNull()
  })
})

describe('findDropTarget（どこに落としたか）', () => {
  it('カラムそのもの（空いている所）に落としたら、そのカラムのいちばん下', () => {
    expect(findDropTarget(tasks, 2, columnDropId('doing'))).toEqual({ status: 'doing', index: 2 })
    expect(findDropTarget(tasks, 2, columnDropId('done'))).toEqual({ status: 'done', index: 0 })
  })

  it('同じカラムのほかのカードの上に落としたら、そのカードの位置', () => {
    expect(findDropTarget(tasks, 3, 1)).toEqual({ status: 'todo', index: 0 })
    expect(findDropTarget(tasks, 1, 3)).toEqual({ status: 'todo', index: 2 })
  })

  it('別のカラムのカードの上に落としたら、そのカードの位置（そのカードの上に入る）', () => {
    expect(findDropTarget(tasks, 2, 5)).toEqual({ status: 'doing', index: 1 })
  })

  it('自分の上に落としたら、今の位置のまま', () => {
    expect(findDropTarget(tasks, 2, 2)).toEqual({ status: 'todo', index: 1 })
  })

  it('どこにも落とさなかった（カラムの外）・知らない場所なら null（R-15）', () => {
    expect(findDropTarget(tasks, 2, null)).toBeNull()
    expect(findDropTarget(tasks, 2, 'column:archived')).toBeNull()
    expect(findDropTarget(tasks, 99, 1)).toBeNull()
  })
})
