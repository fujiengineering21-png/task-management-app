import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw/http'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { tasksByBoard } from '../test/fixtures'
import { fail, ok } from '../test/handlers'
import { server } from '../test/server'
import { useBoardTasks, useMoveTask } from './queries'
import { createQueryClient } from './queryClient'
import type { Task } from './schemas'

const KEY = ['boards', 1, 'tasks']

function setup(): { client: QueryClient; wrapper: (props: { children: ReactNode }) => ReactNode } {
  const client = createQueryClient({ retry: false })
  client.setQueryData(KEY, tasksByBoard[1])
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

function placeIn(
  client: QueryClient,
  taskId: number,
): Pick<Task, 'status' | 'position'> | undefined {
  const task = client.getQueryData<Task[]>(KEY)?.find((item) => item.id === taskId)
  return task && { status: task.status, position: task.position }
}

/** PUT を受け付け、respond() を呼ぶまで返事を止めておく */
function holdPut(
  taskId: number,
  reply: () => Response,
): { respond: () => void; bodies: unknown[] } {
  const bodies: unknown[] = []
  let release: () => void = () => {}
  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })
  server.use(
    http.put(`*/api/tasks/${taskId}/position`, async ({ request }) => {
      bodies.push(await request.json())
      await waiting
      return reply()
    }),
  )
  return { respond: () => release(), bodies }
}

describe('useMoveTask（D&D の保存。先に画面を変える R-24）', () => {
  it('呼んだその場で画面の並びを変え、置き場所だけを送る', async () => {
    const put = holdPut(2, () => ok({ ...tasksByBoard[1][1], status: 'done', position: 0 }))
    const { client, wrapper } = setup()
    const { result } = renderHook(() => useMoveTask(1, () => {}), { wrapper })

    act(() => result.current({ taskId: 2, status: 'done', position: 0 }))

    // 返事を待たずに、すぐ変わっている
    expect(placeIn(client, 2)).toEqual({ status: 'done', position: 0 })
    expect(placeIn(client, 5)).toEqual({ status: 'done', position: 1 })
    await waitFor(() => expect(put.bodies).toEqual([{ status: 'done', position: 0 }]))
    put.respond()
  })

  it('保存に失敗したら、画面の並びを元に戻し、失敗を知らせる', async () => {
    server.use(
      http.put('*/api/tasks/2/position', () => HttpResponse.error()),
      // 失敗のあとに読み直しても、サーバーの並びは元のまま
      http.get('*/api/boards/1/tasks', () => ok(tasksByBoard[1])),
    )
    const onError = vi.fn()
    const { client, wrapper } = setup()
    const { result } = renderHook(() => useMoveTask(1, onError), { wrapper })

    act(() => result.current({ taskId: 2, status: 'done', position: 0 }))

    await waitFor(() => expect(onError).toHaveBeenCalledOnce())
    expect(placeIn(client, 2)).toEqual({ status: 'todo', position: 1 })
    expect(placeIn(client, 5)).toEqual({ status: 'done', position: 0 })
  })

  it('サーバーが断ったとき（タスクがないなど）も、元に戻して知らせる', async () => {
    server.use(
      http.put('*/api/tasks/2/position', () =>
        fail(404, 'TASK_NOT_FOUND', 'タスクが見つかりません'),
      ),
    )
    const onError = vi.fn()
    const { client, wrapper } = setup()
    const { result } = renderHook(() => useMoveTask(1, onError), { wrapper })

    act(() => result.current({ taskId: 2, status: 'doing', position: 0 }))

    await waitFor(() => expect(onError).toHaveBeenCalledOnce())
    expect(placeIn(client, 2)).toEqual({ status: 'todo', position: 1 })
  })

  it('続けて動かして、先のほうだけ失敗しても、失敗を知らせ、あとの移動は消さない', async () => {
    const first = holdPut(2, () => HttpResponse.error())
    const second = holdPut(5, () => ok({ ...tasksByBoard[1][3], status: 'todo', position: 0 }))
    // 2つとも終わったあとの読み直し：サーバーでは、あとの移動だけが反映されている
    server.use(
      http.get('*/api/boards/1/tasks', () =>
        ok(
          tasksByBoard[1].map((task) =>
            task.id === 5 ? { ...task, status: 'todo' as const, position: 0 } : task,
          ),
        ),
      ),
    )
    const onError = vi.fn()
    const { client, wrapper } = setup()
    // 本物の画面と同じく、タスクの一覧も表示している状態にする（読み直しは、表示中の一覧だけが対象のため）
    const { result } = renderHook(
      () => {
        useBoardTasks(1)
        return useMoveTask(1, onError)
      },
      { wrapper },
    )

    act(() => result.current({ taskId: 2, status: 'done', position: 0 }))
    act(() => result.current({ taskId: 5, status: 'todo', position: 0 }))
    first.respond()

    await waitFor(() => expect(onError).toHaveBeenCalledOnce())
    // あとの移動（5番を未着手の一番上へ）は、まだ送っている途中でも消えていない
    expect(placeIn(client, 5)).toEqual({ status: 'todo', position: 0 })
    second.respond()
    // 2つとも終わったら読み直して、サーバーの並びにそろえる（2番は元の場所、5番は動いたまま）
    await waitFor(() => expect(placeIn(client, 2)).toEqual({ status: 'todo', position: 1 }))
    expect(placeIn(client, 5)).toEqual({ status: 'todo', position: 0 })
  })

  it('前の保存が終わるまで、次の保存は送らない', async () => {
    const first = holdPut(2, () => ok({ ...tasksByBoard[1][1], status: 'done', position: 0 }))
    const second = holdPut(5, () => ok({ ...tasksByBoard[1][3], status: 'todo', position: 0 }))
    const { wrapper } = setup()
    const { result } = renderHook(() => useMoveTask(1, () => {}), { wrapper })

    act(() => result.current({ taskId: 2, status: 'done', position: 0 }))
    act(() => result.current({ taskId: 5, status: 'todo', position: 0 }))
    await waitFor(() => expect(first.bodies).toHaveLength(1))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(second.bodies).toHaveLength(0)

    first.respond()
    await waitFor(() => expect(second.bodies).toHaveLength(1))
    second.respond()
  })

  it('続けて動かして両方失敗し、読み直しもできないときは、最初の移動も残さない', async () => {
    const first = holdPut(2, () => HttpResponse.error())
    const second = holdPut(5, () => HttpResponse.error())
    server.use(http.get('*/api/boards/1/tasks', () => HttpResponse.error()))
    const onError = vi.fn()
    const { client, wrapper } = setup()
    const { result } = renderHook(
      () => {
        useBoardTasks(1)
        return useMoveTask(1, onError)
      },
      { wrapper },
    )

    act(() => result.current({ taskId: 2, status: 'done', position: 0 }))
    act(() => result.current({ taskId: 5, status: 'todo', position: 0 }))
    // 返事の順番を決める（1つ目の失敗が先）
    first.respond()
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    second.respond()

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(placeIn(client, 2)).toEqual({ status: 'todo', position: 1 }))
    expect(placeIn(client, 5)).toEqual({ status: 'done', position: 0 })
  })

  it('読み直しの途中に動かしても、読み込みの失敗にしない（接続エラーを出さない）', async () => {
    server.use(http.get('*/api/boards/1/tasks', () => new Promise<Response>(() => {})))
    const put = holdPut(2, () => ok({ ...tasksByBoard[1][1], status: 'done', position: 0 }))
    const { client, wrapper } = setup()
    const { result } = renderHook(
      () => {
        useBoardTasks(1)
        return useMoveTask(1, () => {})
      },
      { wrapper },
    )
    await waitFor(() => expect(client.getQueryState(KEY)?.fetchStatus).toBe('fetching'))

    act(() => result.current({ taskId: 2, status: 'done', position: 0 }))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    expect(client.getQueryState(KEY)?.status).toBe('success')
    expect(placeIn(client, 2)).toEqual({ status: 'done', position: 0 })
    put.respond()
  })

  it('1つ目が保存でき、2つ目が失敗し、読み直しもできないときは、2つ目だけを戻す', async () => {
    const first = holdPut(2, () => ok({ ...tasksByBoard[1][1], status: 'done', position: 0 }))
    const second = holdPut(5, () => HttpResponse.error())
    server.use(http.get('*/api/boards/1/tasks', () => HttpResponse.error()))
    const onError = vi.fn()
    const { client, wrapper } = setup()
    const { result } = renderHook(
      () => {
        useBoardTasks(1)
        return useMoveTask(1, onError)
      },
      { wrapper },
    )

    act(() => result.current({ taskId: 2, status: 'done', position: 0 }))
    act(() => result.current({ taskId: 5, status: 'todo', position: 0 }))
    first.respond()
    second.respond()

    await waitFor(() => expect(onError).toHaveBeenCalledOnce())
    await waitFor(() => expect(placeIn(client, 5)).toEqual({ status: 'done', position: 1 }))
    expect(placeIn(client, 2)).toEqual({ status: 'done', position: 0 })
  })
})
