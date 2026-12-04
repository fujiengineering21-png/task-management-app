import type { DndContextProps, DragEndEvent, UniqueIdentifier } from '@dnd-kit/core'
import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import { describe, expect, it, vi } from 'vitest'
import { tasksByBoard } from '../../test/fixtures'
import { fail, ok } from '../../test/handlers'
import { renderWithClient } from '../../test/renderWithClient'
import { server } from '../../test/server'
import { BoardScreen } from './BoardScreen'

// jsdom には画面の大きさがなく、本物のドラッグは再現できない。
// DndContext に渡した合図の受け口を覚えておき、テストから呼ぶ（部品そのものは本物を使う）
const dnd = vi.hoisted(() => ({ props: null as DndContextProps | null }))

vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>()
  const { createElement } = await import('react')
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      Object.assign(dnd, { props })
      return createElement(actual.DndContext, props)
    },
  }
})

/** つかんでいるカード（activeId）と、その下にあるもの（overId）を伝える合図 */
function dragEvent(activeId: number, overId: UniqueIdentifier | null): DragEndEvent {
  return {
    active: { id: activeId },
    over: overId === null ? null : { id: overId },
  } as unknown as DragEndEvent
}

function props(): DndContextProps {
  if (dnd.props === null) {
    throw new Error('DndContext がまだ表示されていません')
  }
  return dnd.props
}

/** つかんで、overId の上を通り、endOverId の上で離す（ふつうは同じ場所） */
function drag(
  activeId: number,
  overId: UniqueIdentifier | null,
  endOverId: UniqueIdentifier | null = overId,
): void {
  act(() => props().onDragStart?.(dragEvent(activeId, activeId)))
  act(() => props().onDragOver?.(dragEvent(activeId, overId)))
  act(() => props().onDragEnd?.(dragEvent(activeId, endOverId)))
}

/** カラムの中のカードの文字を、上から順に返す */
function cardsIn(column: string): string[] {
  const list = screen.getByRole('list', { name: `${column}のタスク` })
  return within(list)
    .queryAllByRole('listitem')
    .map((item) => item.textContent ?? '')
}

/** PUT を受け付けて、送られた中身を覚える。返事は返さないでおく */
function watchPut(): unknown[] {
  const sent: unknown[] = []
  server.use(
    http.put('*/api/tasks/:taskId/position', async ({ params, request }) => {
      sent.push({ taskId: Number(params.taskId), ...((await request.json()) as object) })
      return new Promise<Response>(() => {})
    }),
  )
  return sent
}

async function openBoard(): Promise<void> {
  renderWithClient(<BoardScreen />)
  await screen.findByText('経費の精算を出す')
}

describe('ドラッグ＆ドロップの動き（F-20・F-21・R-24）', () => {
  it('同じカラムで並び替えると、返事を待たずに新しい順で見える', async () => {
    const sent = watchPut()
    await openBoard()

    drag(2, 1)

    await waitFor(() => expect(cardsIn('未着手')[0]).toContain('週次レポートを書く'))
    expect(cardsIn('未着手')[1]).toContain('経費の精算を出す')
    await waitFor(() => expect(sent).toEqual([{ taskId: 2, status: 'todo', position: 0 }]))
  })

  it('別のカラムのカードの上に置くと、その位置に入って見える', async () => {
    const sent = watchPut()
    await openBoard()

    // 作業中のカードの上に来ると、その場でカードが移る。離すときは、移った自分の上にある
    drag(1, 3, 1)

    await waitFor(() => expect(cardsIn('作業中')).toHaveLength(2))
    expect(cardsIn('作業中')[0]).toContain('経費の精算を出す')
    expect(cardsIn('作業中')[1]).toContain('会議の資料をまとめる')
    await waitFor(() => expect(sent).toEqual([{ taskId: 1, status: 'doing', position: 0 }]))
  })

  it('カラムの外で離したときと、元の場所に置いたときは、何も送らない（R-15）', async () => {
    const sent = watchPut()
    await openBoard()

    drag(1, null)
    drag(1, 1)

    expect(cardsIn('未着手')[0]).toContain('経費の精算を出す')
    expect(sent).toEqual([])
  })

  it('取りやめると、元の並びのままになる', async () => {
    await openBoard()

    act(() => props().onDragStart?.(dragEvent(1, 1)))
    act(() => props().onDragOver?.(dragEvent(1, 'column:done')))
    expect(cardsIn('完了')).toHaveLength(2)
    act(() => props().onDragCancel?.(dragEvent(1, null)))

    expect(cardsIn('完了')).toHaveLength(1)
    expect(cardsIn('未着手')[0]).toContain('経費の精算を出す')
  })

  it('保存に失敗したら、画面の上に赤い文を出して元に戻す（R-25）', async () => {
    server.use(http.put('*/api/tasks/2/position', () => HttpResponse.error()))
    await openBoard()

    drag(2, 1)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '並び替えを保存できませんでした（サーバーに接続できません）',
    )
    await waitFor(() => expect(cardsIn('未着手')[0]).toContain('経費の精算を出す'))
  })

  it('ほかの人が削除したカードを動かしたら、削除されていることを知らせる（R-28）', async () => {
    server.use(
      http.put('*/api/tasks/2/position', () =>
        fail(404, 'TASK_NOT_FOUND', 'タスクが見つかりません'),
      ),
    )
    await openBoard()
    server.use(
      http.get('*/api/boards/1/tasks', () => ok(tasksByBoard[1].filter((task) => task.id !== 2))),
    )

    drag(2, 1)

    expect(await screen.findByRole('alert')).toHaveTextContent('このタスクはすでに削除されています')
    await waitFor(() => expect(screen.queryByText('週次レポートを書く')).not.toBeInTheDocument())
  })

  it('動かす途中を、日本語で読み上げられるようにしている（R-31）', async () => {
    await openBoard()
    const announcements = props().accessibility?.announcements
    const over = dragEvent(1, 3)
    const column = dragEvent(1, 'column:doing')
    const outside = dragEvent(1, null)

    expect(announcements?.onDragStart({ active: over.active })).toBe(
      '「経費の精算を出す」を持ち上げました。',
    )
    expect(announcements?.onDragOver(over)).toContain(
      '「会議の資料をまとめる」の位置に動かしました',
    )
    expect(announcements?.onDragOver(column)).toContain('「作業中」のカラムに動かしました')
    expect(announcements?.onDragOver(outside)).toContain('置ける場所の外にあります')
    expect(announcements?.onDragEnd(over)).toContain('置きました')
    expect(announcements?.onDragEnd(outside)).toContain('元の場所に戻しました')
    expect(announcements?.onDragCancel(outside)).toContain('並び替えを取りやめました')
  })
})
