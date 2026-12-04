import { describe, expect, it } from 'vitest'
import { makeTask } from '../test/fixtures'
import { groupByStatus } from './groupByStatus'
import { moveTaskInList } from './moveTask'

describe('groupByStatus（3つのカラムに分ける）', () => {
  it('カラムの中は position の順、同じなら番号の順に並べ、元の一覧は変えない', () => {
    const tasks = [
      makeTask({ id: 1, title: 'A', position: 2 }),
      makeTask({ id: 2, title: 'B', position: 0 }),
      makeTask({ id: 4, title: 'D', position: 1 }),
      makeTask({ id: 3, title: 'C', position: 1 }),
    ]

    expect(groupByStatus(tasks).todo.map((t) => t.id)).toEqual([2, 3, 4, 1])
    expect(tasks.map((t) => t.id)).toEqual([1, 2, 4, 3])
  })

  it('移動の計算をした直後でも、新しい順に並ぶ（R-24）', () => {
    const tasks = [
      makeTask({ id: 1, title: 'A', position: 0 }),
      makeTask({ id: 2, title: 'B', position: 1 }),
    ]

    const moved = moveTaskInList(tasks, 2, 'todo', 0)

    expect(groupByStatus(moved).todo.map((t) => t.id)).toEqual([2, 1])
  })

  it('status ごとに分ける', () => {
    const tasks = [
      makeTask({ id: 1, title: 'A', status: 'todo' }),
      makeTask({ id: 2, title: 'B', status: 'doing' }),
      makeTask({ id: 3, title: 'C', status: 'todo' }),
      makeTask({ id: 4, title: 'D', status: 'done' }),
    ]

    const grouped = groupByStatus(tasks)

    expect(grouped.todo.map((t) => t.id)).toEqual([1, 3])
    expect(grouped.doing.map((t) => t.id)).toEqual([2])
    expect(grouped.done.map((t) => t.id)).toEqual([4])
  })

  it('タスクがないカラムは空の一覧にする', () => {
    const grouped = groupByStatus([])

    expect(grouped).toEqual({ todo: [], doing: [], done: [] })
  })
})
