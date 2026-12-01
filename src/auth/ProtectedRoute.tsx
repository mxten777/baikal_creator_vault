import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from './useAuth'

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <AuthLoading />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

export function AuthLoading() {
  return (
    <main
      lang="ko"
      className="on-navy flex min-h-dvh flex-col items-center justify-center gap-4 bg-navy text-ivory"
    >
      <p className="font-display text-lg font-semibold tracking-[0.4em] text-gold">BAIKAL</p>
      <p role="status" className="text-sm text-[#d9d3c4]">
        불러오는 중…
      </p>
    </main>
  )
}
