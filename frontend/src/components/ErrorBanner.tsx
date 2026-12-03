interface ErrorBannerProps {
  /** 出す文。null なら何も出さない */
  message: string | null
  /** 「閉じる」を押したとき */
  onDismiss: () => void
}

/**
 * 画面の上に出す赤い文（R-25）。D&D の保存に失敗したときなど、小窓の外で起きたエラーに使う。
 * 読み上げソフトがすぐ読むように role="alert" にする。数秒で消すのは、呼んだ側で行う
 */
export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  if (message === null) {
    return null
  }
  return (
    <div
      role="alert"
      className="mx-4 mt-3 flex items-center gap-3 rounded-lg bg-danger-bg px-4 py-2 text-sm font-bold text-danger shadow"
    >
      <p className="m-0 flex-1">{message}</p>
      <button
        type="button"
        aria-label="閉じる"
        onClick={onDismiss}
        className="rounded-md px-2 py-1 text-lg leading-none hover:bg-black/5"
      >
        ×
      </button>
    </div>
  )
}
