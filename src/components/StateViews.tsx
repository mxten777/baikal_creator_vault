import type { ReactNode } from 'react'
import { IconAlert } from './icons'

export function LoadingBlock({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="skeleton h-16 w-full" />
      ))}
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#cfc7b4] bg-white/60 px-6 py-10 text-center">
      <p className="title-serif text-lg">{title}</p>
      {description && <p className="mx-auto mt-2 max-w-md text-[0.9375rem] text-muted">{description}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl border border-[#e3b9b6] bg-danger-soft px-5 py-4 text-danger sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex min-w-0 items-start gap-3 text-[0.9375rem]">
        <IconAlert className="mt-0.5 h-5 w-5 flex-none" />
        <span className="min-w-0">{message}</span>
      </p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-danger btn-sm flex-none">
          다시 시도
        </button>
      )}
    </div>
  )
}
