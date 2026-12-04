import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ErrorBanner } from './ErrorBanner'

describe('ErrorBanner（画面の上に出す赤い文 R-25）', () => {
  it('文があるときは、読み上げられる形（alert）で出す', () => {
    render(<ErrorBanner message="並び替えを保存できませんでした" onDismiss={() => {}} />)

    expect(screen.getByRole('alert')).toHaveTextContent('並び替えを保存できませんでした')
  })

  it('文がないときは、何も出さない', () => {
    render(<ErrorBanner message={null} onDismiss={() => {}} />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('「閉じる」を押すと、閉じる合図を出す', async () => {
    const onDismiss = vi.fn()
    render(<ErrorBanner message="並び替えを保存できませんでした" onDismiss={onDismiss} />)

    await userEvent.setup().click(screen.getByRole('button', { name: '閉じる' }))

    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('下へスクロールしていても見えるように、画面の上に固定する（R-25）', () => {
    render(<ErrorBanner message="並び替えを保存できませんでした" onDismiss={() => {}} />)

    expect(screen.getByRole('alert')).toHaveClass('fixed')
  })
})
