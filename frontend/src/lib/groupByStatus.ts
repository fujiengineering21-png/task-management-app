import type { Task, TaskStatus } from '../api/schemas'

/** カラムの中の並び順：position、同じなら番号の順（サーバーと同じ決まり） */
export function compareInColumn(a: Task, b: Task): number {
  return a.position - b.position || a.id - b.id
}

/** 1つのカラムのタスクを、上から順に並べて返す（元の一覧は変えない） */
export function columnOf(tasks: readonly Task[], status: TaskStatus): Task[] {
  return tasks.filter((task) => task.status === status).sort(compareInColumn)
}

/**
 * タスクを3つのカラムに分ける。カラムの中は、届いた順ではなく position の順に並べる。
 * D&D の直後は、position だけを書き換えて、一覧の並びは変えていないため
 */
export function groupByStatus(tasks: readonly Task[]): Record<TaskStatus, Task[]> {
  return {
    todo: columnOf(tasks, 'todo'),
    doing: columnOf(tasks, 'doing'),
    done: columnOf(tasks, 'done'),
  }
}
