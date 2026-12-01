import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/useAuth'
import { IconLogout } from './icons'

export function BrandMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="18.5" fill="none" stroke="#c9a961" strokeWidth="1.2" />
      <path
        d="M27.5 9.5c-8 .5-13.5 6-14.5 14.5l-1.7 4.7 1.3.5 2.2-3.8c6.6.3 11.5-4 12.7-11.4z"
        fill="#c9a961"
      />
      <path d="M13 24.5c3-3.5 6.4-6.2 10.5-8.2" fill="none" stroke="#101827" strokeWidth="1.1" />
    </svg>
  )
}

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex flex-col leading-none">
      <span className="font-display text-[0.8125rem] font-semibold tracking-[0.42em] text-gold">BAIKAL</span>
      <span
        className={`font-display font-semibold tracking-[0.06em] text-ivory ${compact ? 'mt-1 text-lg' : 'mt-1 text-xl sm:text-2xl'}`}
      >
        CREATOR VAULT
      </span>
    </span>
  )
}

export default function AppHeader() {
  const { user } = useAuth()

  return (
    <>
      <header className="on-navy workspace-screen sticky top-0 z-30 bg-navy text-ivory">
        <a href="#main" className="skip-link">
          본문으로 건너뛰기
        </a>
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-8">
          <Link to="/projects" className="flex min-h-11 items-center gap-3" aria-label="BAIKAL Creator Vault 프로젝트 목록">
            <BrandMark className="h-9 w-9 flex-none sm:h-12 sm:w-12" />
            <BrandLockup />
          </Link>
          <nav aria-label="주요 메뉴" className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Link
              to="/projects"
              className="hidden min-h-11 items-center px-2 text-[0.9375rem] font-semibold text-ivory hover:text-gold sm:inline-flex"
            >
              프로젝트
            </Link>
            {user?.email && (
              <span className="hidden max-w-[16rem] truncate text-sm text-[#d9d3c4] md:inline" title={user.email}>
                {user.email}
              </span>
            )}
            <button
              type="button"
              onClick={() => void supabase.auth.signOut()}
              className="btn btn-on-navy btn-sm"
            >
              <IconLogout className="h-4 w-4" />
              로그아웃
            </button>
          </nav>
        </div>
        <div aria-hidden="true" className="h-px bg-gold/40" />
      </header>
    </>
  )
}
