import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { z } from 'zod'
import { deleteJson, getJson, isTaskNotFound, postJson, putJson } from './client'
import { moveTaskInList } from '../lib/moveTask'
import {
  boardSchema,
  labelSchema,
  taskSchema,
  type Board,
  type CreateTaskInput,
  type Label,
  type Task,
  type TaskStatus,
} from './schemas'

/** 1つのボードのタスク一覧を覚えておく場所の名前 */
function boardTasksKey(boardId: number | undefined) {
  return ['boards', boardId, 'tasks'] as const
}

/** ボードの一覧（GET /api/boards） */
export function useBoards(): UseQueryResult<Board[]> {
  return useQuery({
    queryKey: ['boards'],
    queryFn: () => getJson('/api/boards', z.array(boardSchema)),
  })
}

/** 1つのボードのタスク全件（GET /api/boards/{boardId}/tasks）。boardId が決まるまでは読み込まない */
export function useBoardTasks(boardId: number | undefined): UseQueryResult<Task[]> {
  return useQuery({
    queryKey: boardTasksKey(boardId),
    queryFn: () => getJson(`/api/boards/${boardId}/tasks`, z.array(taskSchema)),
    enabled: boardId !== undefined,
  })
}

/** 1つのボードのラベル全部（GET /api/boards/{boardId}/labels）。作成の小窓のラベル欄に使う */
export function useBoardLabels(boardId: number): UseQueryResult<Label[]> {
  return useQuery({
    queryKey: ['boards', boardId, 'labels'],
    queryFn: () => getJson(`/api/boards/${boardId}/labels`, z.array(labelSchema)),
  })
}

/**
 * タスクを作る（POST /api/boards/{boardId}/tasks）。
 * 成功したら、そのボードのタスク一覧を読み直し、読み終わってから完了にする
 * （小窓を閉じたときに、新しいカードがもう出ているように。R-24：サーバーの成功を待ってから画面に反映）
 * 失敗したときも読み直す。保存はできたのに返事が読めなかった場合に、作られたタスクを見せて、
 * 押し直しによる重複を防ぐため（こちらは待たない）
 */
export function useCreateTask(boardId: number): UseMutationResult<Task, Error, CreateTaskInput> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTaskInput) =>
      postJson(`/api/boards/${boardId}/tasks`, input, taskSchema),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: boardTasksKey(boardId) }),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: boardTasksKey(boardId) })
    },
  })
}

/** 書き換えるタスクの番号と、新しい中身 */
export interface UpdateTaskVariables {
  taskId: number
  input: CreateTaskInput
}

/**
 * タスクを書き換える（PUT /api/tasks/{taskId}）。作成と同じく、成功したら一覧を読み終わってから完了にする。
 * 失敗したときも一覧を読み直す。ほかの人が削除していた（R-28）ときに、ボードを最新にするため
 */
export function useUpdateTask(
  boardId: number,
): UseMutationResult<Task, Error, UpdateTaskVariables> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, input }: UpdateTaskVariables) =>
      putJson(`/api/tasks/${taskId}`, input, taskSchema),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: boardTasksKey(boardId) }),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: boardTasksKey(boardId) })
    },
  })
}

/**
 * タスクを削除する（DELETE /api/tasks/{taskId}）。成功したら一覧を読み終わってから完了にする。
 * ほかの人がすでに削除していた（TASK_NOT_FOUND）ときは、「削除できた」として扱う（UC-03）。
 * 失敗したときも一覧を読み直す
 */
export function useDeleteTask(boardId: number): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (taskId: number) => {
      try {
        await deleteJson(`/api/tasks/${taskId}`, z.null())
      } catch (error) {
        if (isTaskNotFound(error)) {
          return
        }
        throw error
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: boardTasksKey(boardId) }),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: boardTasksKey(boardId) })
    },
  })
}

/** 動かすタスクの番号と、移動先の置き場所（カラムと、上から何番目か） */
export interface MoveTaskVariables {
  taskId: number
  status: TaskStatus
  position: number
}

/** 続けて動かしている間の、1つのボードの控え。失敗したときの戻し先に使う */
interface MoveSession {
  /** サーバーで確定した並び（保存できた移動だけを反映したもの）。読み込む前に動かしたら undefined */
  confirmed: Task[] | undefined
  /** 途中で1つでも保存に失敗したか */
  failed: boolean
}

// ボードを切り替えても混ざらないよう、データの置き場（QueryClient）とボードの番号ごとに持つ
const moveSessions = new WeakMap<QueryClient, ReadonlyMap<number, MoveSession>>()

function readMoveSession(client: QueryClient, boardId: number): MoveSession | undefined {
  return moveSessions.get(client)?.get(boardId)
}

function writeMoveSession(client: QueryClient, boardId: number, session: MoveSession): void {
  moveSessions.set(client, new Map(moveSessions.get(client)).set(boardId, session))
}

/**
 * タスクの置き場所を変える（PUT /api/tasks/{taskId}/position。D&D）。返すのは「動かす」関数。
 * - 呼んだその場で画面の並びを変え、裏でサーバーに送る（R-24）。手を離した描画で、もう新しい並びになるようにする
 * - 同じボードの保存は、1つずつ順番に送る（同時に送ると、サーバーに届く順が入れ替わることがあるため）
 * - 失敗したら onError で知らせる（続けて動かしても、どの失敗も知らせる）
 * - 順番待ちが全部終わったとき、1つでも失敗していたら、サーバーで確定した並びに戻す（R-25）。
 *   途中で戻すと、順番待ちの移動まで消えて見えるので、最後まで待つ
 * - 最後の移動が終わったら、サーバーの並びを読み直して、画面とずれないようにする
 */
export function useMoveTask(
  boardId: number,
  onError: (error: Error) => void,
): (variables: MoveTaskVariables) => void {
  const queryClient = useQueryClient()
  const queryKey = boardTasksKey(boardId)
  const mutationKey = ['moveTask', boardId]
  const { mutate } = useMutation({
    mutationKey,
    scope: { id: `moveTask-${boardId}` },
    mutationFn: ({ taskId, status, position }: MoveTaskVariables) =>
      putJson(`/api/tasks/${taskId}/position`, { status, position }, taskSchema),
    onSuccess: (_saved, { taskId, status, position }) => {
      const session = readMoveSession(queryClient, boardId)
      if (session?.confirmed) {
        const confirmed = moveTaskInList(session.confirmed, taskId, status, position)
        writeMoveSession(queryClient, boardId, { ...session, confirmed })
      }
    },
    onError: (error) => {
      const session = readMoveSession(queryClient, boardId)
      if (session) {
        writeMoveSession(queryClient, boardId, { ...session, failed: true })
      }
      onError(error)
    },
    onSettled: () => {
      // 自分のほかに順番待ちがあれば、あとの移動に任せる
      if (queryClient.isMutating({ mutationKey }) > 1) {
        return
      }
      const session = readMoveSession(queryClient, boardId)
      if (session?.failed && session.confirmed) {
        queryClient.setQueryData(queryKey, session.confirmed)
      }
      void queryClient.invalidateQueries({ queryKey })
    },
  })

  return (variables) => {
    const current = queryClient.getQueryData<Task[]>(queryKey)
    // 送っている途中の移動がなければ、今の並びを「確定した並び」として控える
    if (queryClient.isMutating({ mutationKey }) === 0) {
      writeMoveSession(queryClient, boardId, { confirmed: current, failed: false })
    }
    // 読み直しの途中なら止める（遅れて届いた古い並びで、上書きされないように）。
    // 止め方は既定（読み直しの前の状態に戻す）。戻すのはこの場ですぐ終わるので、下で変える並びは消えない。
    // 戻さない指定（revert: false）にすると「読み込みの失敗」が記録され、接続エラーの表示が出てしまう
    void queryClient.cancelQueries({ queryKey })
    if (current) {
      queryClient.setQueryData(
        queryKey,
        moveTaskInList(current, variables.taskId, variables.status, variables.position),
      )
    }
    mutate(variables)
  }
}
