import { screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { cardName } from '../../test/cardName'
import { renderWithClient } from '../../test/renderWithClient'
import { BoardScreen } from './BoardScreen'

async function openBoard(): Promise<UserEvent> {
  const user = userEvent.setup()
  renderWithClient(<BoardScreen />)
  await screen.findByText('経費の精算を出す')
  return user
}

describe('ドラッグ＆ドロップの準備（F-20・F-21）', () => {
  it('各カードに、キーボードでも動かせる「動かす」ボタンがある（N-19）', async () => {
    await openBoard()

    expect(screen.getAllByRole('button', { name: /」を動かす$/ })).toHaveLength(4)
    expect(screen.getByRole('button', { name: '「経費の精算を出す」を動かす' })).toBeInTheDocument()
  })

  it('動かし方の説明を、日本語で読み上げられるようにしている（R-31）', async () => {
    await openBoard()

    expect(screen.getByText(/スペースキーで持ち上げ/)).toBeInTheDocument()
  })

  it('キーワードで絞り込んでいる間は、「動かす」ボタンを出さない（R-20）', async () => {
    const user = await openBoard()

    await user.type(screen.getByRole('searchbox', { name: 'キーワードで検索' }), 'まとめる')

    expect(screen.queryByRole('button', { name: /」を動かす$/ })).not.toBeInTheDocument()
  })

  it('カードを押すと、今までどおり編集の小窓が開く', async () => {
    const user = await openBoard()

    await user.click(screen.getByRole('button', { name: cardName('会議の資料をまとめる') }))

    expect(screen.getByRole('dialog', { name: 'タスクを編集' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('dialog', { name: 'タスクを編集' })).getByRole('textbox', {
        name: /タイトル/,
      }),
    ).toHaveValue('会議の資料をまとめる')
  })
})
