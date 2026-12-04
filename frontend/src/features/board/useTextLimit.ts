import { useRef, type ChangeEvent, type CompositionEvent } from 'react'
import { limitInput } from '../../lib/limitInput'

type TextElement = HTMLInputElement | HTMLTextAreaElement

/**
 * 上限を超えた分を切って、欄の中身を返す。切ったときは、欄の中身とカーソルの場所を先に直しておく。
 * 描き直しに任せると、カーソルが末尾へ飛んでしまうため
 */
function applyLimit(element: TextElement, previous: string, max: number): string {
  const typed = element.value
  const limited = limitInput(previous, typed, max)
  if (limited !== typed) {
    // 打った（貼った）文字はカーソルの前にあるので、切った長さだけ手前に戻す
    const removed = typed.length - limited.length
    const caret = Math.max((element.selectionStart ?? typed.length) - removed, 0)
    element.value = limited
    element.setSelectionRange(caret, caret)
  }
  return limited
}

/** 入力欄（input・textarea）にそのまま渡すもの */
interface TextLimitProps {
  value: string
  onChange: (event: ChangeEvent<TextElement>) => void
  onCompositionStart: () => void
  onCompositionEnd: (event: CompositionEvent<TextElement>) => void
}

/**
 * 文字を打つ欄に、文字数の上限を付ける。HTML の maxLength は絵文字を2文字と数えるので使わない。
 * 日本語の変換（IME）の間は切らず、確定したときに切る（変換の途中で中身を書き換えると、変換が壊れるため）
 */
export function useTextLimit(
  value: string,
  max: number,
  onChange: (next: string) => void,
): TextLimitProps {
  // 変換している間だけ、変換を始める前の中身を覚えておく
  const beforeComposingRef = useRef<string | null>(null)
  return {
    value,
    onChange: (event) => {
      const element = event.currentTarget
      const composing = beforeComposingRef.current !== null
      onChange(composing ? element.value : applyLimit(element, value, max))
    },
    onCompositionStart: () => {
      beforeComposingRef.current = value
    },
    onCompositionEnd: (event) => {
      const before = beforeComposingRef.current ?? value
      beforeComposingRef.current = null
      onChange(applyLimit(event.currentTarget, before, max))
    },
  }
}
