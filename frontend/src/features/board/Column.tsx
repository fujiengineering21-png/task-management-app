import { useDroppable } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { KeyboardEventHandler, PointerEventHandler } from 'react'
import type { Task, TaskStatus } from '../../api/schemas'
import { columnDropId } from '../../lib/moveTask'
import { TaskCard, type CardDrag } from './TaskCard'

interface ColumnProps {
  status: TaskStatus
  title: string
  tasks: Task[]
  currentYear: number
  /** 絞り込み中だけ渡す、このカラムの全体の件数。渡すと件数を「表示中／全体」で出す（R-21） */
  totalCount?: number
  /** 「＋ タスクを追加」を押したとき。渡さないとボタンを出さない（絞り込み中 R-20） */
  onAdd?: () => void
  /** カードを押したとき（編集の小窓を開く F-11）。絞り込み中も渡す（R-20） */
  onOpenTask: (task: Task) => void
  /** D&D で動かせるか。絞り込み中は false（R-20） */
  sortable: boolean
}

/** カラム。見出しにカラム名と件数を出す（F-05）。0件でも枠は出し、D&D の落とし先にもなる（R-14） */
export function Column({
  status,
  title,
  tasks,
  currentYear,
  totalCount,
  onAdd,
  onOpenTask,
  sortable,
}: ColumnProps) {
  // カラム全体を落とし先にする。カードのない所（空のカラムも）に落とすと、いちばん下に入る
  const { setNodeRef } = useDroppable({ id: columnDropId(status), disabled: !sortable })
  const count = totalCount === undefined ? `${tasks.length}` : `${tasks.length}/${totalCount}`

  const list = (
    <ol aria-label={`${title}のタスク`} className="m-0 flex list-none flex-col gap-2 p-0">
      {tasks.map((task) =>
        sortable ? (
          <SortableTaskCard
            key={task.id}
            task={task}
            currentYear={currentYear}
            onOpen={() => onOpenTask(task)}
          />
        ) : (
          <TaskCard
            key={task.id}
            task={task}
            currentYear={currentYear}
            onOpen={() => onOpenTask(task)}
          />
        ),
      )}
    </ol>
  )

  return (
    <section
      ref={setNodeRef}
      className="flex min-h-24 w-72 shrink-0 flex-col gap-2 rounded-xl bg-column p-2"
    >
      <h2 className="m-0 px-2 pt-1 text-sm font-bold">
        {title} ({count})
      </h2>
      {sortable ? (
        <SortableContext
          items={tasks.map((task) => task.id)}
          strategy={verticalListSortingStrategy}
        >
          {list}
        </SortableContext>
      ) : (
        list
      )}
      {onAdd && (
        <button
          type="button"
          // 3つのカラムのボタンを読み上げで見分けられるように、カラム名を足す（見える文字も含める）
          aria-label={`タスクを追加（${title}）`}
          onClick={onAdd}
          className="rounded-lg px-2 py-1.5 text-left text-sm font-semibold text-subtle hover:bg-black/5"
        >
          ＋ タスクを追加
        </button>
      )}
    </section>
  )
}

interface SortableTaskCardProps {
  task: Task
  currentYear: number
  onOpen: () => void
}

/**
 * D&D で動かせるカード。マウスはカードのどこをつかんでも動かせる。
 * キーボードは、右はしの「動かす」ボタンで Space を押して持ち上げる（カード本体の Enter・Space は編集を開くため）
 */
function SortableTaskCard({ task, currentYear, onOpen }: SortableTaskCardProps) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, attributes: { roleDescription: '並び替えできるカード' } })

  const drag: CardDrag = {
    attachNode: setNodeRef,
    style: { transform: CSS.Translate.toString(transform), transition },
    onPointerDown: listeners?.onPointerDown as PointerEventHandler | undefined,
    handle: (
      <button
        ref={setActivatorNodeRef}
        type="button"
        // どのカードの持ち手か、読み上げで分かるようにタイトルを入れる
        aria-label={`「${task.title}」を動かす`}
        aria-describedby={attributes['aria-describedby']}
        aria-roledescription={attributes['aria-roledescription']}
        aria-pressed={attributes['aria-pressed']}
        onKeyDown={listeners?.onKeyDown as KeyboardEventHandler<HTMLButtonElement> | undefined}
        className="shrink-0 cursor-grab touch-none rounded-r-lg px-1.5 text-subtle hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-primary"
      >
        ⠿
      </button>
    ),
    isDragging,
  }

  return <TaskCard task={task} currentYear={currentYear} onOpen={onOpen} drag={drag} />
}
