import type { Task, TaskStatus } from '../api/schemas'
import { COLUMNS } from './constants'

/** タスクの置き場所：カラムと、そのカラムで上から何番目か（0 がいちばん上） */
export interface TaskPlace {
  status: TaskStatus
  index: number
}

/** D&D で、カラムそのもの（カードのない所）を落とし先にするときの名前 */
const COLUMN_DROP_PREFIX = 'column:'

/** カラムの落とし先の名前（例：column:doing） */
export function columnDropId(status: TaskStatus): string {
  return `${COLUMN_DROP_PREFIX}${status}`
}

/** 落とし先の名前がカラムなら、そのカラムを返す。カードや知らない名前なら null */
function statusOfColumnDropId(id: string): TaskStatus | null {
  if (!id.startsWith(COLUMN_DROP_PREFIX)) {
    return null
  }
  const status = id.slice(COLUMN_DROP_PREFIX.length)
  return COLUMNS.find((column) => column.status === status)?.status ?? null
}

/** 1つのカラムのタスクを、上から順に並べる（position、同じなら番号の順） */
function columnOf(tasks: readonly Task[], status: TaskStatus): Task[] {
  return tasks
    .filter((task) => task.status === status)
    .sort((a, b) => a.position - b.position || a.id - b.id)
}

/** タスクがどのカラムの何番目にあるか。ないときは null */
export function placeOf(tasks: readonly Task[], taskId: number): TaskPlace | null {
  const task = tasks.find((item) => item.id === taskId)
  if (!task) {
    return null
  }
  return { status: task.status, index: columnOf(tasks, task.status).indexOf(task) }
}

/**
 * タスクを指定の置き場所へ動かしたあとの一覧を返す（サーバーの 3.8 と同じ計算）。
 * 移動元から抜き、移動先の index 番目に差し込み、移動元と移動先を 0 から振り直す。
 * index が大きすぎるときは、いちばん下に置く。元の一覧は変えず、新しい一覧を作って返す
 */
export function moveTaskInList(
  tasks: readonly Task[],
  taskId: number,
  status: TaskStatus,
  index: number,
): Task[] {
  const task = tasks.find((item) => item.id === taskId)
  if (!task) {
    return [...tasks]
  }
  const target = columnOf(tasks, status).filter((item) => item.id !== taskId)
  target.splice(Math.min(Math.max(index, 0), target.length), 0, task)
  const source =
    task.status === status ? [] : columnOf(tasks, task.status).filter((item) => item.id !== taskId)

  const changed = new Map<number, Task>()
  target.forEach((item, position) => changed.set(item.id, { ...item, status, position }))
  source.forEach((item, position) => changed.set(item.id, { ...item, position }))
  return tasks.map((item) => changed.get(item.id) ?? item)
}

/**
 * D&D でどこに落としたかを、置き場所に直す。
 * - カラムそのもの（カードのない所）→ そのカラムのいちばん下
 * - カード → そのカードの位置（同じカラムなら入れ替わり、別のカラムならそのカードの上に入る）
 * - どこにも落とさなかった（カラムの外 R-15）・知らない所 → null（動かさない）
 */
export function findDropTarget(
  tasks: readonly Task[],
  activeId: number,
  overId: string | number | null,
): TaskPlace | null {
  if (overId === null || placeOf(tasks, activeId) === null) {
    return null
  }
  if (typeof overId === 'string') {
    const status = statusOfColumnDropId(overId)
    if (status === null) {
      return null
    }
    const others = columnOf(tasks, status).filter((task) => task.id !== activeId)
    return { status, index: others.length }
  }
  return placeOf(tasks, overId)
}
