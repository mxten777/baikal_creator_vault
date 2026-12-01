import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { IconClose } from './icons'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

type ModalProps = {
  title: string
  titleId: string
  onClose: () => void
  busy?: boolean
  role?: 'dialog' | 'alertdialog'
  children: ReactNode
}

export function Modal({ title, titleId, onClose, busy = false, role = 'dialog', children }: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    if (panel && !panel.contains(document.activeElement)) panel.focus()
    return () => previous?.focus()
  }, [])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && !busy) {
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-navy/70 sm:items-center sm:p-6"
      onKeyDown={handleKeyDown}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line bg-white shadow-xl outline-none sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <h2 id={titleId} className="title-serif text-xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="닫기"
            className="btn btn-ghost -mr-2 -mt-1 px-0"
          >
            <IconClose />
          </button>
        </div>
        <div className="px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  )
}

export type ConfirmRequest = {
  title: string
  body: ReactNode
  confirmLabel: string
  tone?: 'primary' | 'danger'
}

type ConfirmDialogProps = ConfirmRequest & {
  onAnswer: (accepted: boolean) => void
}

export function ConfirmDialog({ title, body, confirmLabel, tone = 'primary', onAnswer }: ConfirmDialogProps) {
  return (
    <Modal title={title} titleId="confirm-dialog-title" role="alertdialog" onClose={() => onAnswer(false)}>
      <div className="space-y-3 text-[0.9375rem] text-muted">{body}</div>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" autoFocus className="btn btn-secondary" onClick={() => onAnswer(false)}>
          취소
        </button>
        <button
          type="button"
          className={tone === 'danger' ? 'btn btn-danger' : 'btn btn-primary'}
          onClick={() => onAnswer(true)}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
