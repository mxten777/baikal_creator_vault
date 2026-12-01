import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { BrandLockup, BrandMark } from '../components/AppHeader'
import { EmptyState } from '../components/StateViews'
import { formatDate } from '../lib/format'

type PublicPassport = {
  passport: { statement: string | null; license: string | null }
  asset: { name: string; type: string; created_at: string }
  provenance: {
    relation_type: string
    source: { public_id: string; name: string } | { visibility: 'private' }
  } | null
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-5">
      <h2 className="text-sm font-semibold text-gold-dark">{title}</h2>
      <div className="mt-2 text-base leading-relaxed">{children}</div>
    </section>
  )
}

export default function PublicPassportPage() {
  const { publicId } = useParams()
  const [passport, setPassport] = useState<PublicPassport | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    async function load() {
      if (!publicId) {
        setLoading(false)
        return
      }
      const { data, error } = await supabase.functions.invoke('get-public-passport', { body: { publicId } })
      if (active && !error) setPassport(data as PublicPassport)
      if (active) setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [publicId])

  const provenance = passport?.provenance ?? null

  return (
    <div lang="ko" className="min-h-dvh bg-ivory text-navy [overflow-wrap:anywhere]">
      <header className="on-navy bg-navy text-ivory">
        <div className="mx-auto flex min-h-16 max-w-3xl items-center px-4 py-2 sm:px-8">
          <Link to="/" className="flex min-h-11 items-center gap-3" aria-label="BAIKAL Creator Vault">
            <BrandMark />
            <BrandLockup />
          </Link>
        </div>
        <div aria-hidden="true" className="h-px bg-gold/40" />
      </header>

      <main id="main" className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-14">
        {loading && (
          <div role="status" aria-live="polite" className="space-y-3">
            <span className="sr-only">패스포트를 불러오는 중…</span>
            <div aria-hidden="true" className="skeleton h-72 w-full" />
          </div>
        )}
        {!loading && !passport && (
          <EmptyState
            title="패스포트를 볼 수 없습니다."
            description="링크가 올바르지 않거나, 현재 공개되지 않은 패스포트입니다."
          />
        )}
        {passport && (
          <article
            aria-label="공개 패스포트"
            className="rounded-sm border border-gold-dark bg-white p-2 shadow-sm sm:p-3"
          >
            <div className="rounded-sm border border-line px-5 py-8 sm:px-12 sm:py-12">
              <p className="eyebrow text-center">Public Passport</p>
              <p className="mt-1 text-center text-sm font-semibold text-muted">공개 패스포트</p>
              <h1 className="title-serif mt-6 text-center text-3xl sm:text-4xl">{passport.asset.name}</h1>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <span className="badge badge-gold">{passport.asset.type}</span>
                <span className="text-sm text-muted">등록일 {formatDate(passport.asset.created_at)}</span>
              </div>
              <div aria-hidden="true" className="mx-auto mt-7 h-px w-24 bg-gold" />

              <div className="mt-8 space-y-6">
                <Section title="창작자 설명">
                  <p className="whitespace-pre-wrap font-serif">
                    {passport.passport.statement || '작성된 창작자 설명이 없습니다.'}
                  </p>
                </Section>
                <Section title="이용 조건">
                  <p>{passport.passport.license || '지정된 이용 조건이 없습니다.'}</p>
                </Section>
                {provenance && (
                  <Section title="창작 출처">
                    {'visibility' in provenance.source ? (
                      <p>원본 에셋은 비공개입니다.</p>
                    ) : (
                      <p>
                        <span className="text-muted">
                          {provenance.relation_type === 'derived_from'
                            ? '원본 에셋'
                            : `기타 관계 (${provenance.relation_type})`}
                          {': '}
                        </span>
                        <Link
                          to={`/p/${provenance.source.public_id}`}
                          className="inline-flex min-h-11 items-center font-semibold text-gold-dark underline underline-offset-4"
                        >
                          {provenance.source.name}
                        </Link>
                      </p>
                    )}
                  </Section>
                )}
              </div>

              <p className="mt-10 border-t border-line pt-4 text-center text-sm text-muted">
                BAIKAL Creator Vault에 기록된 공개 패스포트입니다. 창작자 설명과 이용 조건은 창작자가 직접 작성한 내용입니다.
              </p>
            </div>
          </article>
        )}
      </main>
    </div>
  )
}
