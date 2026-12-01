import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/useAuth'
import AppHeader, { BrandMark } from '../components/AppHeader'
import { Modal } from '../components/Modal'
import { EmptyState, ErrorState } from '../components/StateViews'
import { IconArrowRight, IconImage, IconNetwork, IconPlus } from '../components/icons'
import { createPreviewUrls, pickCoverAsset } from '../lib/assets'
import { formatDate, splitProjectName } from '../lib/format'
import type { Asset, Project } from '../lib/types'

type ProjectAsset = Asset & { project_id: string }

type Summary = {
  assets: ProjectAsset[]
  relationCount: number
}

function ProjectCard({
  project,
  summary,
  summaryUnavailable,
  coverUrl,
}: {
  project: Project
  summary: Summary | undefined
  summaryUnavailable: boolean
  coverUrl: string | undefined
}) {
  const { code, title } = splitProjectName(project.name)
  const known = !summaryUnavailable && summary !== undefined
  const assetCount = known ? String(summary.assets.length) : '-'
  const relationCount = known ? String(summary.relationCount) : '-'

  return (
    <article className="card group relative flex w-full overflow-hidden transition-shadow hover:shadow-lg sm:flex-col">
      <div className="relative w-28 flex-none overflow-hidden bg-navy sm:aspect-[4/3] sm:w-full">
        {coverUrl ? (
          <img src={coverUrl} alt="" className="h-full w-full object-contain" loading="lazy" />
        ) : (
          <div className="flex h-full min-h-28 w-full items-center justify-center bg-navy-soft">
            <BrandMark className="h-14 w-14 opacity-60" />
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
        {code && <p className="eyebrow">{code}</p>}
        <h2 className="title-serif mt-1 text-xl sm:text-2xl">
          <Link
            to={`/projects/${project.id}`}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-offset-[-4px]"
          >
            {title}
          </Link>
        </h2>
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.9375rem] text-muted">
          <div className="flex items-center gap-1.5">
            <IconImage className="h-4 w-4 text-gold-dark" />
            <dt>에셋</dt>
            <dd className="font-semibold text-navy">{assetCount}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <IconNetwork className="h-4 w-4 text-gold-dark" />
            <dt>관계</dt>
            <dd className="font-semibold text-navy">{relationCount}</dd>
          </div>
        </dl>
        <div className="mt-auto flex items-center justify-between gap-3 pt-4 sm:border-t sm:border-line sm:pt-4">
          <p className="text-sm text-muted">등록일 {formatDate(project.created_at)}</p>
          <span
            aria-hidden="true"
            className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-gold text-navy"
          >
            <IconArrowRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </article>
  )
}

export default function ProjectListPage() {
  const { user } = useAuth()
  const [projects, setProjects] = useState<Project[]>([])
  const [summaries, setSummaries] = useState<Record<string, Summary>>({})
  const [summaryUnavailable, setSummaryUnavailable] = useState(false)
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    async function loadProjects() {
      setLoading(true)
      setFetchError(null)
      setSummaryUnavailable(false)

      const { data, error } = await supabase
        .from('projects')
        .select('id, name, created_at')
        .order('created_at', { ascending: false })

      if (!active) return

      if (error) {
        setFetchError(`프로젝트를 불러오지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
        setLoading(false)
        return
      }

      setProjects(data)
      setLoading(false)
      if (data.length === 0) return

      // Counts come from the real assets/relations rows; if either query fails the counts are shown as unknown.
      const projectIds = data.map((project) => project.id)
      const [assetsResult, relationsResult] = await Promise.all([
        supabase
          .from('assets')
          .select('id, project_id, name, asset_type, storage_path, created_at')
          .in('project_id', projectIds),
        supabase.from('asset_relations').select('id, project_id').in('project_id', projectIds),
      ])

      if (!active) return

      if (assetsResult.error || relationsResult.error) {
        setSummaryUnavailable(true)
        return
      }

      const next: Record<string, Summary> = {}
      for (const id of projectIds) next[id] = { assets: [], relationCount: 0 }
      for (const asset of assetsResult.data) next[asset.project_id]?.assets.push(asset)
      for (const relation of relationsResult.data) {
        if (next[relation.project_id]) next[relation.project_id].relationCount += 1
      }
      setSummaries(next)

      const covers = Object.values(next)
        .map((summary) => pickCoverAsset(summary.assets))
        .filter((asset): asset is ProjectAsset => asset !== null)
      const urls = await createPreviewUrls(covers)
      if (active) setCoverUrls(urls)
    }

    void loadProjects()

    return () => {
      active = false
    }
  }, [reloadKey])

  const closeCreateForm = useCallback(() => {
    setIsCreating(false)
    setName('')
    setCreateError(null)
  }, [])

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedName = name.trim()
    if (!trimmedName || !user || creating) return

    setCreating(true)
    setCreateError(null)

    const { data, error } = await supabase
      .from('projects')
      .insert({ name: trimmedName, owner_id: user.id })
      .select('id, name, created_at')
      .single()

    if (error) {
      setCreateError(`프로젝트를 만들지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
    } else {
      setProjects((currentProjects) => [data, ...currentProjects])
      setSummaries((current) => ({ ...current, [data.id]: { assets: [], relationCount: 0 } }))
      setName('')
      setIsCreating(false)
    }

    setCreating(false)
  }

  const newProjectButton = (
    <button
      type="button"
      onClick={() => {
        setIsCreating(true)
        setCreateError(null)
      }}
      className="btn btn-primary"
    >
      <IconPlus className="h-5 w-5" />새 프로젝트
    </button>
  )

  return (
    <div lang="ko" className="min-h-dvh bg-ivory text-navy [overflow-wrap:anywhere]">
      <AppHeader />
      <main id="main" className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">My Projects</p>
            <h1 className="title-serif mt-1 text-3xl sm:text-4xl">창작 프로젝트</h1>
            <p className="mt-2 max-w-xl text-[0.9375rem] text-muted">
              나의 창작 세계를 프로젝트로 관리하고, 작품과 그 모든 창작 기록을 보관합니다.
            </p>
          </div>
          <div className="flex-none [&>button]:w-full sm:[&>button]:w-auto">{newProjectButton}</div>
        </div>

        <div aria-hidden="true" className="mt-6 h-px bg-line" />

        <div className="mt-6">
          {loading && (
            <div role="status" aria-live="polite" className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <span className="sr-only">프로젝트를 불러오는 중…</span>
              {[0, 1, 2].map((index) => (
                <div key={index} aria-hidden="true" className="skeleton h-40 sm:h-80" />
              ))}
            </div>
          )}
          {fetchError && <ErrorState message={fetchError} onRetry={() => setReloadKey((key) => key + 1)} />}
          {!loading && !fetchError && projects.length === 0 && (
            <EmptyState
              title="아직 프로젝트가 없습니다."
              description="첫 프로젝트를 만들어 작품과 창작 기록을 보관해 보세요."
              action={newProjectButton}
            />
          )}
          {!loading && !fetchError && projects.length > 0 && (
            <>
              <p className="mb-4 text-sm font-semibold text-muted">전체 {projects.length}개</p>
              {summaryUnavailable && (
                <p role="status" className="mb-4 text-sm text-muted">
                  에셋·관계 수를 불러오지 못해 표시하지 않습니다. 새로고침 후 다시 확인해 주세요.
                </p>
              )}
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] sm:gap-6">
                {projects.map((project) => {
                  const summary = summaries[project.id]
                  const cover = summary ? pickCoverAsset(summary.assets) : null
                  return (
                    <li key={project.id} className="flex w-full max-w-[38rem]">
                      <ProjectCard
                        project={project}
                        summary={summary}
                        summaryUnavailable={summaryUnavailable}
                        coverUrl={cover ? coverUrls[cover.id] : undefined}
                      />
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </main>

      {isCreating && (
        <Modal title="새 프로젝트" titleId="new-project-title" onClose={closeCreateForm} busy={creating}>
          <form onSubmit={handleCreate}>
            <label htmlFor="project-name" className="field-label">
              프로젝트 이름
            </label>
            <input
              id="project-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
              autoFocus
              placeholder="프로젝트 이름"
              className="field"
            />
            {createError && (
              <p role="alert" className="mt-3 text-[0.9375rem] text-danger">
                {createError}
              </p>
            )}
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" disabled={creating} onClick={closeCreateForm} className="btn btn-secondary">
                취소
              </button>
              <button type="submit" disabled={creating || !name.trim()} className="btn btn-primary">
                {creating ? '만드는 중…' : '만들기'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
