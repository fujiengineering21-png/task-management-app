import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DemoBanner } from './DemoBanner'

describe('DemoBanner（画面の一番上の案内 F-54）', () => {
  it('学習用の公開であることと、入れてはいけない情報を出す', () => {
    render(<DemoBanner />)

    expect(
      screen.getByText('学習用の公開です。個人情報や本物の予定は入力しないでください'),
    ).toBeInTheDocument()
  })
})
