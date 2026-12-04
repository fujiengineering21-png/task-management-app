// 実装レビューで見つかった画面の不具合が、直ったままになっていることを確かめる
import { focusManager, onlineManager } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { http, HttpResponse } from 'msw/http'
import { afterEach, describe, expect, it } from 'vitest'
import { cardName } from '../../test/cardName'
import { renderWithClient } from '../../test/renderWithClient'
import { server } from '../../test/server'
import { BoardScreen } from './BoardScreen'

afterEach(() => {
  onlineManager.setOnline(true)
  focusManager.setFocused(undefined)
})

async function openBoard(): Promise<UserEvent> {
  const user = userEvent.setup()
  renderWithClient(<BoardScreen />)
  await screen.findByText('経費の精算を出す')
  return user
}

async function openCreate(user: UserEvent): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'タスクを追加（未着手）' }))
  return screen.getByRole('dialog', { name: 'タスクを作成' })
}

async function openEdit(user: UserEvent): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: cardName('経費の精算を出す') }))
  return screen.getByRole('dialog', { name: 'タスクを編集' })
}

describe('オフラインのとき（R-26）', () => {
  it('「作成中…」で止まらず、失敗を出して、閉じられる', async () => {
    server.use(http.post('*/api/boards/1/tasks', () => HttpResponse.error()))
    const user = await openBoard()
    const dialog = await openCreate(user)
    await user.type(within(dialog).getByRole('textbox', { name: /タイトル/ }), 'オフライン')

    act(() => onlineManager.setOnline(false))
    await user.click(within(dialog).getByRole('button', { name: '作成' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('サーバーに接続できません')
    expect(within(dialog).getByRole('button', { name: 'キャンセル' })).toBeEnabled()
  })
})

describe('読み直しに失敗したとき（R-26・F-52）', () => {
  it('表示中のカードは残したまま、「サーバーに接続できません」と「再読み込み」を出す', async () => {
    await openBoard()
    server.use(http.get('*/api/boards/1/tasks', () => HttpResponse.error()))

    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })

    expect(await screen.findByRole('alert')).toHaveTextContent('サーバーに接続できません')
    expect(screen.getByRole('button', { name: '再読み込み' })).toBeInTheDocument()
    expect(screen.getByText('経費の精算を出す')).toBeInTheDocument()
  })
})

describe('読み直しの失敗の表示', () => {
  async function failReload() {
    await openBoard()
    server.use(
      http.get('*/api/boards', () => HttpResponse.error()),
      http.get('*/api/boards/:boardId/tasks', () => HttpResponse.error()),
    )
    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    await screen.findByRole('alert')
  }

  it('ネットがつながり直したら、自分で読み直して、失敗の表示を消す', async () => {
    await failReload()
    server.resetHandlers()

    act(() => {
      onlineManager.setOnline(false)
      onlineManager.setOnline(true)
    })

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('別のボードの読み込みにも失敗したときは、失敗の表示を2つ並べない', async () => {
    await failReload()

    await userEvent.setup().click(screen.getByRole('button', { name: 'プライベート' }))

    await waitFor(() => expect(screen.queryByText('読み込み中')).not.toBeInTheDocument())
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })
})

describe('ラベルの読み込みに失敗したとき', () => {
  it('前に読めた選択肢があれば、読み直しに失敗しても残す', async () => {
    const user = await openBoard()
    const first = await openEdit(user)
    await within(first).findByRole('checkbox', { name: /緊急/ })
    await user.click(within(first).getByRole('button', { name: 'キャンセル' }))
    let asked = 0
    server.use(
      http.get('*/api/boards/1/labels', () => {
        asked += 1
        return HttpResponse.error()
      }),
    )

    const second = await openEdit(user)
    await waitFor(() => expect(asked).toBe(1))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

    expect(within(second).getByRole('checkbox', { name: /緊急/ })).toBeChecked()
  })

  it('編集では、今のラベルのまま保存することを伝える', async () => {
    server.use(http.get('*/api/boards/1/labels', () => HttpResponse.error()))
    const user = await openBoard()

    const dialog = await openEdit(user)

    expect(
      await within(dialog).findByText('ラベルを読み込めませんでした（今のラベルのまま保存します）'),
    ).toBeInTheDocument()
  })
})

describe('作成の二重送信', () => {
  it('結果が出る前にもう一度送っても、1回しか作らない', async () => {
    let posted = 0
    server.use(
      http.post('*/api/boards/1/tasks', () => {
        posted += 1
        return new Promise<Response>(() => {})
      }),
    )
    const user = await openBoard()
    const dialog = await openCreate(user)
    await user.type(within(dialog).getByRole('textbox', { name: /タイトル/ }), '連打')
    const form = within(dialog).getByRole('button', { name: '作成' }).closest('form')
    if (form === null) {
      throw new Error('フォームがありません')
    }

    act(() => {
      fireEvent.submit(form)
      fireEvent.submit(form)
    })

    await waitFor(() => expect(posted).toBeGreaterThan(0))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(posted).toBe(1)
  })
})

describe('入力欄', () => {
  it('絵文字も1文字と数え、100文字まで入る（API設計 3.4・R-06）', async () => {
    const user = await openBoard()
    const dialog = await openCreate(user)
    const title = within(dialog).getByRole('textbox', { name: /タイトル/ })

    fireEvent.change(title, { target: { value: '😀'.repeat(101) } })

    expect(title).toHaveValue('😀'.repeat(100))
  })

  it('上限の文字数で途中に打っても、カーソルは打った場所のまま', async () => {
    const user = await openBoard()
    const dialog = await openCreate(user)
    const title = within(dialog).getByRole<HTMLInputElement>('textbox', { name: /タイトル/ })
    fireEvent.change(title, { target: { value: 'a'.repeat(100) } })

    await user.type(title, 'x', { initialSelectionStart: 3, initialSelectionEnd: 3 })

    expect(title).toHaveValue('a'.repeat(100))
    expect(title.selectionStart).toBe(3)
  })

  it('日本語の変換中は切らずに、確定したところで上限までにする（R-06）', async () => {
    const user = await openBoard()
    const dialog = await openCreate(user)
    const title = within(dialog).getByRole('textbox', { name: /タイトル/ })

    fireEvent.compositionStart(title)
    fireEvent.change(title, { target: { value: 'あ'.repeat(101) } })
    expect(title).toHaveValue('あ'.repeat(101))
    fireEvent.compositionEnd(title)

    expect(title).toHaveValue('あ'.repeat(100))
  })

  it('期限は「消す」ボタンで消せる（F-14・R-11）', async () => {
    const user = await openBoard()
    const dialog = await openEdit(user)
    const due = within(dialog).getByLabelText('期限')
    expect(due).toHaveValue('2026-11-07')

    await user.click(within(dialog).getByRole('button', { name: '期限を消す' }))

    expect(due).toHaveValue('')
    expect(within(dialog).queryByRole('button', { name: '期限を消す' })).not.toBeInTheDocument()
  })
})
