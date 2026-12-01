import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/useAuth'
import { AuthLoading } from '../auth/ProtectedRoute'
import { BrandMark } from '../components/AppHeader'
import { IconAlert, IconEye, IconEyeOff, IconLock, IconMail } from '../components/icons'

type Mode = 'signin' | 'signup'

function ShowcaseArt() {
  return (
    <svg
      viewBox="0 0 1440 520"
      preserveAspectRatio="xMidYMax slice"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] w-full"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="showcase-glow" cx="50%" cy="100%" r="70%">
          <stop offset="0" stopColor="#c9a961" stopOpacity="0.5" />
          <stop offset="1" stopColor="#c9a961" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="520" fill="url(#showcase-glow)" />
      <circle cx="560" cy="338" r="44" fill="#e6cf95" opacity="0.9" />
      <path d="M0 360 160 290 300 340 470 250 640 345 800 300 980 360 1150 280 1300 335 1440 300V520H0z" fill="#1b2638" />
      <path d="M0 410 190 350 360 395 560 330 760 400 960 345 1160 400 1330 360 1440 390V520H0z" fill="#142033" />
      <rect y="440" width="1440" height="80" fill="#0d1523" />
      <g stroke="#c9a961" strokeOpacity="0.35" strokeWidth="1.5">
        <path d="M500 452h120M470 470h180M440 490h240" />
      </g>
    </svg>
  )
}

export default function LoginPage() {
  const { user, loading } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)

    if (!email.trim() || !password) {
      setError('이메일과 비밀번호를 입력해 주세요.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInError) {
          setError(
            signInError.message === 'Invalid login credentials'
              ? '이메일 또는 비밀번호를 확인해 주세요.'
              : '로그인하지 못했습니다. 다시 시도해 주세요.',
          )
        }
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        })
        if (signUpError) {
          setError(`계정을 만들지 못했습니다. 다시 시도해 주세요.${signUpError.message ? ` (상세: ${signUpError.message})` : ''}`)
        } else if (!data.session) {
          setNotice('이메일을 확인하여 계정 인증을 완료해 주세요.')
        }
      }
    } catch {
      setError('네트워크 오류가 발생했습니다. 연결 상태를 확인한 후 다시 시도해 주세요.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <AuthLoading />
  }

  if (user) {
    return <Navigate to="/projects" replace />
  }

  const isSignIn = mode === 'signin'

  return (
    <main
      id="main"
      lang="ko"
      className="on-navy relative min-h-dvh overflow-hidden bg-navy text-ivory [overflow-wrap:anywhere]"
    >
      <ShowcaseArt />
      <div className="relative mx-auto grid min-h-dvh max-w-6xl items-center gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <section className="text-center lg:text-left">
          <div className="flex justify-center lg:justify-start">
            <BrandMark className="h-12 w-12" />
          </div>
          <p className="mt-5 font-display text-lg font-semibold tracking-[0.5em] text-gold sm:text-2xl">BAIKAL</p>
          <h1 className="mt-1 font-display text-4xl font-semibold leading-tight tracking-[0.04em] sm:text-6xl">
            CREATOR VAULT
          </h1>
          <p className="mt-3 font-display text-lg tracking-[0.08em] text-[#d9d3c4] sm:text-xl">
            Creative Heritage &amp; Digital Archive
          </p>
          <div aria-hidden="true" className="mx-auto mt-6 h-px w-28 bg-gold lg:mx-0" />
          <p className="mt-6 font-serif text-lg leading-relaxed text-ivory sm:text-2xl">
            창작의 가치를 기록하고,
            <br />
            작품의 유산을 이어갑니다.
          </p>
        </section>

        <section className="mx-auto w-full max-w-md rounded-2xl bg-ivory p-6 text-navy shadow-xl sm:p-8">
          <h2 className="title-serif text-center text-2xl">{isSignIn ? '로그인' : '계정 만들기'}</h2>
          <p className="mt-2 text-center text-[0.9375rem] text-muted">
            {isSignIn ? 'BAIKAL Creator Vault에 오신 것을 환영합니다.' : '새 계정을 만들어 주세요'}
          </p>

          <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="login-email" className="field-label">
                이메일
              </label>
              <div className="relative">
                <IconMail className="pointer-events-none absolute left-3.5 top-1/2 mt-[3px] h-5 w-5 -translate-y-1/2 text-slate-brand" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field pl-11"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="field-label">
                비밀번호
              </label>
              <div className="relative">
                <IconLock className="pointer-events-none absolute left-3.5 top-1/2 mt-[3px] h-5 w-5 -translate-y-1/2 text-slate-brand" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignIn ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field px-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-pressed={showPassword}
                  aria-label="입력값 표시 전환"
                  className="absolute right-1 top-1/2 mt-[3px] flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:text-navy"
                >
                  {showPassword ? <IconEyeOff /> : <IconEye />}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-danger">
                <IconAlert className="mt-0.5 h-5 w-5 flex-none" />
                <span>{error}</span>
              </p>
            )}
            {notice && (
              <p role="status" className="text-[0.9375rem] text-success">
                {notice}
              </p>
            )}

            <button type="submit" disabled={submitting} className="btn btn-primary w-full">
              {isSignIn ? '로그인' : '계정 만들기'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => {
                setMode(isSignIn ? 'signup' : 'signin')
                setError(null)
                setNotice(null)
              }}
              className="btn btn-ghost btn-sm"
            >
              {isSignIn ? '회원가입' : '로그인으로 돌아가기'}
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
