/**
 * カードのボタン（押すと編集の小窓が開く）を、タイトルで探すための条件。
 * 同じタイトルを含む「「…」を動かす」ボタン（D&D の持ち手）は除く。
 * 使い方：screen.getByRole('button', { name: cardName('会議の資料をまとめる') })
 */
export function cardName(title: string): (name: string) => boolean {
  return (name) => name.includes(title) && !name.endsWith('を動かす')
}
