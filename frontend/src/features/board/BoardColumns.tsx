import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useRef, useState } from 'react'
import { errorMessage, isTaskNotFound } from '../../api/client'
import { useMoveTask } from '../../api/queries'
import type { Task, TaskStatus } from '../../api/schemas'
import { ALREADY_DELETED_MESSAGE, COLUMNS } from '../../lib/constants'
import { filterByKeyword, hasKeyword } from '../../lib/filterByKeyword'
import { groupByStatus } from '../../lib/groupByStatus'
import { findDropTarget, moveTaskInList, placeOf } from '../../lib/moveTask'
import { Column } from './Column'
import { findCollisions } from './dropPosition'
import { TaskCard } from './TaskCard'

/** 動かし方の説明（読み上げソフト用。画面には出ない）。dnd-kit の初期値は英語なので、日本語にする（R-31） */
const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    '並び替えるには、スペースキーで持ち上げます。矢印キーで動かし、もう一度スペースキーで置きます。Esc キーで取りやめます。',
}

interface BoardColumnsProps {
  boardId: number
  tasks: Task[]
  keyword: string
  currentYear: number
  /** 「タスクを追加」を押したカラムを知らせる */
  onAddTask: (status: TaskStatus) => void
  /** 押したカードのタスクを知らせる */
  onOpenTask: (task: Task) => void
  /** D&D の保存に失敗したときの文を知らせる（画面の上に出す R-25） */
  onMoveError: (message: string) => void
}

/**
 * 3つのカラムと、D&D での並び替え（F-20・F-21・F-22）。
 * - つかんでいる間：別のカラムの上に来たら、その場でカードを移して見せる。同じカラムの中は、ほかのカードがずれて見せる
 * - 離したとき：すぐに画面の並びを変え、裏でサーバーに保存する。失敗したら元に戻し、画面の上に赤い文を出す（R-24・R-25）
 * - カラムの外で離したら、元の場所に戻す（R-15）。絞り込み中は動かせない（R-20）
 */
export function BoardColumns({
  boardId,
  tasks,
  keyword,
  currentYear,
  onAddTask,
  onOpenTask,
  onMoveError,
}: BoardColumnsProps) {
  const moveTask = useMoveTask(boardId, (error) => onMoveError(moveErrorMessage(error)))
  // つかんでいる間だけ使う、見せるための並び（別のカラムへ移したところを先に見せる）
  const [preview, setPreview] = useState<Task[] | null>(null)
  const previewRef = useRef<Task[] | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  // 離したあとの並び。サーバーからの並び（tasks）が新しくなるまでの間だけ見せる。
  // 離した描画で、カードが一瞬元の場所に戻って見えたり、キーボードのカーソルが外れたりしないようにする
  const [dropped, setDropped] = useState<{ list: Task[]; base: Task[] } | null>(null)
  // 離した直後のクリックで、編集の小窓が開かないようにする
  const justDroppedRef = useRef(false)

  const sensors = useSensors(
    // 5px 動かしてからドラッグを始める。ただのクリックは、今までどおり編集の小窓を開く
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const filtering = hasKeyword(keyword)
  const shown = preview ?? (dropped !== null && dropped.base === tasks ? dropped.list : tasks)
  const visibleTasks = filterByKeyword(shown, keyword)
  const grouped = groupByStatus(visibleTasks)
  const allGrouped = groupByStatus(shown)
  const activeTask = activeId === null ? null : (shown.find((task) => task.id === activeId) ?? null)

  function updatePreview(next: Task[] | null) {
    previewRef.current = next
    setPreview(next)
  }

  function finishDrag() {
    updatePreview(null)
    setActiveId(null)
    justDroppedRef.current = true
    setTimeout(() => {
      justDroppedRef.current = false
    }, 0)
  }

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(Number(active.id))
    updatePreview(tasks)
  }

  // 別のカラムのカードやカラムの上に来たら、その場でカードを移して見せる
  function handleDragOver({ active, over }: DragOverEvent) {
    const current = previewRef.current
    if (current === null || over === null) {
      return
    }
    const id = Number(active.id)
    const target = findDropTarget(current, id, over.id)
    const place = placeOf(current, id)
    if (target === null || place === null || target.status === place.status) {
      return
    }
    updatePreview(moveTaskInList(current, id, target.status, target.index))
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    const current = previewRef.current ?? tasks
    finishDrag()
    const id = Number(active.id)
    const target = findDropTarget(current, id, over?.id ?? null)
    if (target === null) {
      return
    }
    const moved = moveTaskInList(current, id, target.status, target.index)
    const before = placeOf(tasks, id)
    const after = placeOf(moved, id)
    if (
      before === null ||
      after === null ||
      (before.status === after.status && before.index === after.index)
    ) {
      return
    }
    setDropped({ list: moved, base: tasks })
    moveTask({ taskId: id, status: after.status, position: after.index })
  }

  function openTask(task: Task) {
    if (justDroppedRef.current) {
      return
    }
    onOpenTask(task)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={findCollisions}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={finishDrag}
      accessibility={{
        announcements: announcementsFor(shown),
        screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
        // 読み上げ用の場所は、ボードの中ではなくページの最後に置く（ボードの「絞り込み中」の読み上げと分けるため）
        container: document.body,
      }}
    >
      <div className="flex items-start gap-3">
        {COLUMNS.map((column) => (
          <Column
            key={column.status}
            status={column.status}
            title={column.title}
            tasks={grouped[column.status]}
            currentYear={currentYear}
            totalCount={filtering ? allGrouped[column.status].length : undefined}
            // 絞り込み中は作成できない（隠れているタスクとの順番が決められないため R-20）
            onAdd={filtering ? undefined : () => onAddTask(column.status)}
            onOpenTask={openTask}
            sortable={!filtering}
          />
        ))}
      </div>
      {/* つかんでいるカードの写し。影を付けて、少し傾ける（F-22） */}
      <DragOverlay>
        {activeTask && (
          <ul className="m-0 list-none rotate-2 p-0 shadow-xl">
            <TaskCard task={activeTask} currentYear={currentYear} />
          </ul>
        )}
      </DragOverlay>
    </DndContext>
  )
}

/** 並び替えの失敗の文。ほかの人が削除していたカードなら、そう知らせる（R-28） */
function moveErrorMessage(error: Error): string {
  if (isTaskNotFound(error)) {
    return ALREADY_DELETED_MESSAGE
  }
  return `並び替えを保存できませんでした（${errorMessage(error)}）`
}

/** 読み上げソフトに伝える文（D&D の各場面）。dnd-kit の初期値は英語なので、日本語にする（R-31） */
function announcementsFor(tasks: readonly Task[]): Announcements {
  const titleOf = (id: UniqueIdentifier) =>
    tasks.find((task) => task.id === Number(id))?.title ?? 'カード'
  const placeName = (id: UniqueIdentifier) => {
    if (typeof id === 'string') {
      const column = COLUMNS.find((item) => id.endsWith(item.status))
      return `「${column?.title ?? ''}」のカラム`
    }
    return `「${titleOf(id)}」の位置`
  }
  return {
    onDragStart: ({ active }) => `「${titleOf(active.id)}」を持ち上げました。`,
    onDragOver: ({ active, over }) =>
      over
        ? `「${titleOf(active.id)}」を${placeName(over.id)}に動かしました。`
        : `「${titleOf(active.id)}」は、置ける場所の外にあります。`,
    onDragEnd: ({ active, over }) =>
      over
        ? `「${titleOf(active.id)}」を${placeName(over.id)}に置きました。`
        : `「${titleOf(active.id)}」を元の場所に戻しました。`,
    onDragCancel: ({ active }) =>
      `並び替えを取りやめました。「${titleOf(active.id)}」は元の場所に戻りました。`,
  }
}
