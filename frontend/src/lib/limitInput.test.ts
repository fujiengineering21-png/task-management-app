import { describe, expect, it } from 'vitest'
import { limitInput } from './limitInput'

describe('limitInput（入力欄の文字数の上限。サーバーと同じく、絵文字も1文字と数える）', () => {
  it('上限までは、そのまま', () => {
    expect(limitInput('ab', 'abc', 3)).toBe('abc')
    expect(limitInput('', '😀😀😀', 3)).toBe('😀😀😀')
  })

  it('上限に達したら、それ以上は入らない（R-06）', () => {
    expect(limitInput('abc', 'abcd', 3)).toBe('abc')
    expect(limitInput('abc', 'zabc', 3)).toBe('abc')
    expect(limitInput('aaa', 'aaaa', 3)).toBe('aaa')
  })

  it('途中に貼り付けたときは、後ろの文字を残して、貼り付けた分を切り詰める', () => {
    expect(limitInput('ad', 'abcd', 3)).toBe('abd')
    expect(limitInput('', '😀😀😀😀', 3)).toBe('😀😀😀')
  })

  it('選んだ範囲を置き換えたときは、空いた分だけ入る', () => {
    expect(limitInput('abc', 'aXYZ', 3)).toBe('aXY')
  })

  it('消す操作は、いつでもできる', () => {
    expect(limitInput('abcd', 'abc', 2)).toBe('abc')
  })
})
