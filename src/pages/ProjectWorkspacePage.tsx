import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/useAuth'
import AppHeader, { BrandMark } from '../components/AppHeader'
import { ConfirmDialog, Modal, type ConfirmRequest } from '../components/Modal'
import { EmptyState, ErrorState, LoadingBlock } from '../components/StateViews'
import AssetCard from '../components/workspace/AssetCard'
import PrintReport from '../components/workspace/PrintReport'
import RelationGraph, { RelationLineage } from '../components/workspace/RelationGraph'
import {
  AssetKindIcon,
  IconArrowRight,
  IconCheck,
  IconImage,
  IconLayers,
  IconLink,
  IconNetwork,
  IconPassport,
  IconPencil,
  IconPlus,
  IconPrint,
  IconReport,
} from '../components/icons'
import {
  ASSET_BUCKET,
  ASSET_KIND_LABEL,
  ASSET_KIND_ORDER,
  classifyAsset,
  createPreviewUrls,
  pickCoverAsset,
  sortAssetsByCreation,
} from '../lib/assets'
import { formatDate, formatDateTime, splitProjectName } from '../lib/format'
import { buildAssetGraph, DERIVED_FROM_RELATION_TYPE } from '../lib/graph'
import type { Asset, AssetRelation, CreationEvent, Passport, Project } from '../lib/types'

const ASSET_CREATED_EVENT_TYPE = 'asset_created'
const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024
const SIGNED_URL_TTL_SECONDS = 60
const PASSPORT_PUBLIC_NOTICE = '공개 링크를 아는 사람은 로그인 없이 저장된 창작자 설명·이용 조건과 에셋 이름·유형·등록 시각을 볼 수 있습니다. 원본 관계는 최대 1개가 제공되며, 원본 패스포트가 공개 상태이면 원본 에셋 이름과 공개 식별자가, 비공개이면 비공개 표시만 제공됩니다. 프로젝트 이름과 작업 기록은 공개되지 않습니다.'
const PASSPORT_FILE_NOTICE = '원본 파일은 비공개로 유지되며 패스포트 공개 링크로 열거나 다운로드할 수 없습니다. 소유자가 다운로드 버튼으로 발급한 별도 다운로드 링크는 60초간 유효하므로 공유에 주의해 주세요.'
const COMMON_ASSET_TYPES = ['이미지', '텍스트', '문서', '음원']

const TABS = [
  { id: 'overview', label: '개요', Icon: IconLayers },
  { id: 'assets', label: '에셋', Icon: IconImage },
  { id: 'relations', label: '창작 관계', Icon: IconNetwork },
  { id: 'passports', label: 'Passport', Icon: IconPassport },
  { id: 'report', label: '보고서', Icon: IconReport },
] as const

type TabId = (typeof TABS)[number]['id']

function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file'
  const sanitized = base.replace(/[^a-zA-Z0-9._-]/g, '_')
  return sanitized === '' || sanitized === '.' || sanitized === '..' ? 'file' : sanitized
}

// Provenance is derived on the fly from asset_relations; never copied into passport data.
function getProvenanceSummary(assetId: string, relations: AssetRelation[], assetNamesById: Map<string, string>) {
  const sources = relations
    .filter((relation) => relation.relation_type === DERIVED_FROM_RELATION_TYPE && relation.from_asset_id === assetId)
    .map((relation) => assetNamesById.get(relation.to_asset_id) ?? '알 수 없는 에셋')
  const derivatives = relations
    .filter((relation) => relation.relation_type === DERIVED_FROM_RELATION_TYPE && relation.to_asset_id === assetId)
    .map((relation) => assetNamesById.get(relation.from_asset_id) ?? '알 수 없는 에셋')
  return { sources, derivatives }
}

function PanelHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="title-serif text-xl sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

function CardHeading({ title, onMore, moreLabel }: { title: string; onMore?: () => void; moreLabel?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="title-serif text-lg">{title}</h3>
      {onMore && (
        <button type="button" onClick={onMore} className="btn btn-ghost btn-sm -mr-2 text-gold-dark">
          {moreLabel}
          <IconArrowRight className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

export default function ProjectWorkspacePage() {
  const { projectId } = useParams()
  const { user } = useAuth()
  const [project, setProject] = useState<Project | null>(null)
  const [workspaceLoading, setWorkspaceLoading] = useState(true)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [assets, setAssets] = useState<Asset[]>([])
  const [assetsLoading, setAssetsLoading] = useState(true)
  const [assetsError, setAssetsError] = useState<string | null>(null)
  const [timeline, setTimeline] = useState<CreationEvent[]>([])
  const [timelineLoading, setTimelineLoading] = useState(true)
  const [timelineError, setTimelineError] = useState<string | null>(null)
  const [isAddingAsset, setIsAddingAsset] = useState(false)
  const [assetName, setAssetName] = useState('')
  const [assetType, setAssetType] = useState('')
  const [assetFile, setAssetFile] = useState<File | null>(null)
  const [creatingAsset, setCreatingAsset] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [downloadPendingId, setDownloadPendingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const [relations, setRelations] = useState<AssetRelation[]>([])
  const [relationsLoading, setRelationsLoading] = useState(true)
  const [relationsError, setRelationsError] = useState<string | null>(null)
  const [isAddingRelation, setIsAddingRelation] = useState(false)
  const [derivedAssetId, setDerivedAssetId] = useState('')
  const [sourceAssetId, setSourceAssetId] = useState('')
  const [creatingRelation, setCreatingRelation] = useState(false)
  const [relationCreateError, setRelationCreateError] = useState<string | null>(null)
  const [deletingRelationId, setDeletingRelationId] = useState<string | null>(null)
  const [relationDeleteError, setRelationDeleteError] = useState<string | null>(null)
  const relationDeletePending = useRef(false)
  const [passports, setPassports] = useState<Passport[]>([])
  const [passportsLoading, setPassportsLoading] = useState(true)
  const [passportsError, setPassportsError] = useState<string | null>(null)
  const [editingPassportAssetId, setEditingPassportAssetId] = useState<string | null>(null)
  const [passportStatement, setPassportStatement] = useState('')
  const [passportLicense, setPassportLicense] = useState('')
  const [savingPassport, setSavingPassport] = useState(false)
  const [passportSaveError, setPassportSaveError] = useState<string | null>(null)
  const [savedPassportAssetId, setSavedPassportAssetId] = useState<string | null>(null)
  const [publicLinkCopy, setPublicLinkCopy] = useState<{
    publicId: string
    url: string
    copied: boolean
  } | null>(null)
  const reportDateRef = useRef<HTMLTimeElement | null>(null)
  const [updatingVisibility, setUpdatingVisibility] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({})
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null)
  const confirmResolver = useRef<((accepted: boolean) => void) | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const loadAssets = useCallback(async (active = true) => {
    if (!projectId) return []

    setAssetsLoading(true)
    setAssetsError(null)

    const { data, error } = await supabase
      .from('assets')
      .select('id, name, asset_type, storage_path, created_at')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })

    if (!active) return []

    if (error) {
      setAssetsError(`에셋을 불러오지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
      setAssetsLoading(false)
      return []
    }

    setAssets(data)
    setAssetsLoading(false)
    return data
  }, [projectId])

  const loadTimeline = useCallback(async (currentAssets: Asset[], active = true) => {
    setTimelineLoading(true)
    setTimelineError(null)

    if (currentAssets.length === 0) {
      if (active) {
        setTimeline([])
        setTimelineLoading(false)
      }
      return
    }

    const { data, error } = await supabase
      .from('creation_events')
      .select('id, asset_id, event_type, created_at')
      .in(
        'asset_id',
        currentAssets.map((asset) => asset.id),
      )
      .order('created_at', { ascending: false })

    if (!active) return

    if (error) {
      setTimelineError(`작업 기록을 불러오지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
    } else {
      setTimeline(data)
    }

    setTimelineLoading(false)
  }, [])

  const loadRelations = useCallback(async (active = true) => {
    if (!projectId) return []

    setRelationsLoading(true)
    setRelationsError(null)

    const { data, error } = await supabase
      .from('asset_relations')
      .select('id, from_asset_id, to_asset_id, relation_type, created_at')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })

    if (!active) return []

    if (error) {
      setRelationsError(`원본·파생 관계를 불러오지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
      setRelationsLoading(false)
      return []
    }

    setRelations(data)
    setRelationsLoading(false)
    return data
  }, [projectId])

  const loadPassports = useCallback(async (currentAssets: Asset[], active = true) => {
    setPassportsLoading(true)
    setPassportsError(null)

    if (currentAssets.length === 0) {
      if (active) {
        setPassports([])
        setPassportsLoading(false)
      }
      return
    }

    const { data, error } = await supabase
      .from('passports')
      .select('id, asset_id, public_id, is_public, published_at, data, updated_at')
      .in(
        'asset_id',
        currentAssets.map((asset) => asset.id),
      )

    if (!active) return

    if (error) {
      setPassportsError(`패스포트를 불러오지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
    } else {
      setPassports(data)
    }

    setPassportsLoading(false)
  }, [])

  useEffect(() => {
    let active = true

    async function loadWorkspace() {
      if (!projectId) {
        setWorkspaceError('프로젝트를 사용할 수 없습니다.')
        setWorkspaceLoading(false)
        setAssetsLoading(false)
        setTimelineLoading(false)
        setRelationsLoading(false)
        setPassportsLoading(false)
        return
      }

      setWorkspaceLoading(true)
      setWorkspaceError(null)

      const { data, error } = await supabase
        .from('projects')
        .select('id, name, created_at')
        .eq('id', projectId)
        .maybeSingle()

      if (!active) return

      if (error) {
        setWorkspaceError(`프로젝트를 불러오지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
        setWorkspaceLoading(false)
        setAssetsLoading(false)
        setTimelineLoading(false)
        setRelationsLoading(false)
        setPassportsLoading(false)
        return
      }

      if (!data) {
        setWorkspaceError('프로젝트가 없거나 접근 권한이 없습니다.')
        setWorkspaceLoading(false)
        setAssetsLoading(false)
        setTimelineLoading(false)
        setRelationsLoading(false)
        setPassportsLoading(false)
        return
      }

      setProject(data)
      setWorkspaceLoading(false)

      const currentAssets = await loadAssets(active)
      await loadTimeline(currentAssets, active)
      await loadRelations(active)
      await loadPassports(currentAssets, active)
    }

    void loadWorkspace()

    return () => {
      active = false
    }
  }, [loadAssets, loadTimeline, loadRelations, loadPassports, projectId, reloadKey])

  useEffect(() => {
    function updateReportDate() {
      const now = new Date()
      if (reportDateRef.current) {
        reportDateRef.current.dateTime = now.toISOString()
        reportDateRef.current.textContent = formatDateTime(now.toISOString())
      }
    }
    window.addEventListener('beforeprint', updateReportDate)
    return () => window.removeEventListener('beforeprint', updateReportDate)
  }, [])

  useEffect(() => {
    let active = true
    void createPreviewUrls(assets).then((urls) => {
      if (active) setPreviewUrls(urls)
    })
    return () => {
      active = false
    }
  }, [assets])

  function requestConfirm(request: ConfirmRequest): Promise<boolean> {
    return new Promise((resolve) => {
      confirmResolver.current = resolve
      setConfirmRequest(request)
    })
  }

  function answerConfirm(accepted: boolean) {
    confirmResolver.current?.(accepted)
    confirmResolver.current = null
    setConfirmRequest(null)
  }

  async function refreshAssetsAndTimeline() {
    const currentAssets = await loadAssets()
    await loadTimeline(currentAssets)
    await loadPassports(currentAssets)
  }

  function closeAssetForm() {
    setIsAddingAsset(false)
    setAssetName('')
    setAssetType('')
    setAssetFile(null)
    setCreateError(null)
  }

  function closeRelationForm() {
    setIsAddingRelation(false)
    setDerivedAssetId('')
    setSourceAssetId('')
    setRelationCreateError(null)
  }

  async function handleCreateAsset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!projectId || !user || creatingAsset) return

    const trimmedName = assetName.trim()
    const trimmedType = assetType.trim()
    if (!trimmedName || !trimmedType || !assetFile) return

    if (trimmedName.length > 200 || trimmedType.length > 100) return
    if (assetFile.size > MAX_FILE_SIZE_BYTES) return
    if (!assetFile.name) return

    setCreatingAsset(true)
    setCreateError(null)

    // 1) asset metadata insert (id needed to build the storage path)
    const { data: newAsset, error: assetError } = await supabase
      .from('assets')
      .insert({ project_id: projectId, name: trimmedName, asset_type: trimmedType })
      .select('id')
      .single()

    if (assetError) {
      setCreateError(`에셋을 등록하지 못했습니다. 다시 시도해 주세요. (상세: ${assetError.message})`)
      setCreatingAsset(false)
      return
    }

    // 2) upload the file to the private bucket
    const storagePath = `${user.id}/${projectId}/${newAsset.id}/${sanitizeFilename(assetFile.name)}`
    const { error: uploadError } = await supabase.storage
      .from(ASSET_BUCKET)
      .upload(storagePath, assetFile, { cacheControl: '3600' })

    if (uploadError) {
      // cleanup the asset row created above so no empty asset is left behind
      await supabase.from('assets').delete().eq('id', newAsset.id)
      setCreateError(`파일을 업로드하지 못했습니다. 다시 시도해 주세요. (상세: ${uploadError.message})`)
      setCreatingAsset(false)
      return
    }

    // 3) record the storage path on the asset row
    const { error: pathError } = await supabase
      .from('assets')
      .update({ storage_path: storagePath })
      .eq('id', newAsset.id)

    if (pathError) {
      setCreateError(
        `파일은 업로드되었지만 파일 경로를 저장하지 못했습니다. 업로드된 파일이 에셋에 연결되지 않았을 수 있습니다. (상세: ${pathError.message})`,
      )
      setCreatingAsset(false)
      return
    }

    // 4) creation event
    const { error: eventError } = await supabase.from('creation_events').insert({
      asset_id: newAsset.id,
      event_type: ASSET_CREATED_EVENT_TYPE,
      payload: {},
    })

    await refreshAssetsAndTimeline()

    if (eventError) {
      setCreateError(`에셋은 등록되었지만 작업 기록을 저장하지 못했습니다. (상세: ${eventError.message})`)
      setCreatingAsset(false)
      return
    }

    setAssetName('')
    setAssetType('')
    setAssetFile(null)
    setIsAddingAsset(false)
    setCreatingAsset(false)
  }

  async function handleOpenAssetFile(asset: Asset) {
    if (!asset.storage_path || downloadPendingId) return

    setDownloadPendingId(asset.id)
    setDownloadError(null)

    try {
      const filename = asset.storage_path.split('/').pop() ?? ''
      const { data, error } = await supabase.storage
        .from(ASSET_BUCKET)
        .createSignedUrl(asset.storage_path, SIGNED_URL_TTL_SECONDS, { download: filename })

      if (error) {
        setDownloadError(`"${asset.name}" 파일을 다운로드하지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
        return
      }

      const link = document.createElement('a')
      link.href = data.signedUrl
      link.download = filename
      link.rel = 'noopener noreferrer'
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch (error) {
      const message = error instanceof Error ? error.message : '다시 시도해 주세요.'
      setDownloadError(`"${asset.name}" 파일을 다운로드하지 못했습니다. (상세: ${message})`)
    } finally {
      setDownloadPendingId(null)
    }
  }

  async function handleCreateRelation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!projectId || creatingRelation) return
    if (!derivedAssetId || !sourceAssetId || derivedAssetId === sourceAssetId) return

    setCreatingRelation(true)
    setRelationCreateError(null)

    const { error } = await supabase.from('asset_relations').insert({
      project_id: projectId,
      from_asset_id: derivedAssetId,
      to_asset_id: sourceAssetId,
      relation_type: DERIVED_FROM_RELATION_TYPE,
    })

    if (error) {
      if (error.code === '23505') {
        setRelationCreateError('이미 등록된 원본·파생 관계입니다.')
      } else if (error.code === '23514') {
        setRelationCreateError('같은 에셋을 원본과 파생 대상으로 지정할 수 없습니다.')
      } else if (error.message.includes('same project')) {
        setRelationCreateError('같은 프로젝트의 에셋끼리만 관계를 만들 수 있습니다.')
      } else {
        setRelationCreateError(`원본·파생 관계를 만들지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
      }
      setCreatingRelation(false)
      return
    }

    await loadRelations()

    setDerivedAssetId('')
    setSourceAssetId('')
    setIsAddingRelation(false)
    setCreatingRelation(false)
  }

  async function handleDeleteRelation(relation: AssetRelation) {
    if (!projectId || relationDeletePending.current || relation.relation_type !== DERIVED_FROM_RELATION_TYPE) return

    setRelationDeleteError(null)
    const derivedAsset = assets.find((asset) => asset.id === relation.from_asset_id)
    const sourceAsset = assets.find((asset) => asset.id === relation.to_asset_id)
    if (!derivedAsset || !sourceAsset) {
      setRelationDeleteError('관계의 에셋 정보를 확인할 수 없습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.')
      return
    }

    relationDeletePending.current = true
    try {
      const accepted = await requestConfirm({
        title: '원본·파생 관계를 삭제하시겠습니까?',
        confirmLabel: '관계 삭제',
        tone: 'danger',
        body: (
          <>
            <p className="rounded-lg bg-ivory px-3 py-2 text-navy">
              <span className="block">{`파생 에셋: ${derivedAsset.name}`}</span>
              <span className="block">{`원본 에셋: ${sourceAsset.name}`}</span>
            </p>
            <p>관계만 삭제됩니다. 에셋·파일·패스포트·작업 기록은 유지되지만 창작 출처 표시는 변경됩니다.</p>
          </>
        ),
      })
      if (!accepted) return

      setDeletingRelationId(relation.id)
      const { data, error } = await supabase
        .from('asset_relations')
        .delete()
        .eq('id', relation.id)
        .eq('project_id', projectId)
        .eq('relation_type', DERIVED_FROM_RELATION_TYPE)
        .select('id')

      if (error) {
        setRelationDeleteError(`관계를 삭제하지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
        return
      }
      if (!data || data.length !== 1 || data[0].id !== relation.id) {
        setRelationDeleteError('삭제된 관계를 확인하지 못했습니다. 이미 삭제되었거나 삭제 권한이 없을 수 있습니다. 페이지를 새로고침한 뒤 다시 확인해 주세요.')
        return
      }

      setRelations((current) => current.filter((item) => item.id !== relation.id))
      await loadRelations()
    } catch (error) {
      const message = error instanceof Error ? error.message : '알 수 없는 오류'
      setRelationDeleteError(`관계 삭제 결과를 확인하지 못했습니다. 페이지를 새로고침한 뒤 다시 확인해 주세요. (상세: ${message})`)
    } finally {
      relationDeletePending.current = false
      setDeletingRelationId(null)
    }
  }

  function handleOpenPassportEditor(passport: Passport) {
    setEditingPassportAssetId(passport.asset_id)
    setPassportStatement(passport.data.statement ?? '')
    setPassportLicense(passport.data.license ?? '')
    setPassportSaveError(null)
    setSavedPassportAssetId(null)
  }

  async function handleSavePassport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!editingPassportAssetId || savingPassport) return

    setSavingPassport(true)
    setPassportSaveError(null)
    setSavedPassportAssetId(null)

    const trimmedStatement = passportStatement.trim()
    const trimmedLicense = passportLicense.trim()

    // Passport row is guaranteed by the assets_create_passport_trigger; UPDATE only, never upsert.
    const { error } = await supabase
      .from('passports')
      .update({
        data: {
          statement: trimmedStatement === '' ? null : trimmedStatement,
          license: trimmedLicense === '' ? null : trimmedLicense,
        },
      })
      .eq('asset_id', editingPassportAssetId)

    if (error) {
      setPassportSaveError(`패스포트를 저장하지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
      setSavingPassport(false)
      return
    }

    await loadPassports(assets)

    setSavedPassportAssetId(editingPassportAssetId)
    setEditingPassportAssetId(null)
    setSavingPassport(false)
  }

  async function handleSetPassportVisibility(passport: Passport, isPublic: boolean) {
    if (updatingVisibility) return
    if (isPublic) {
      const accepted = await requestConfirm({
        title: '패스포트를 공개하시겠습니까?',
        confirmLabel: '공개하기',
        body: (
          <>
            <p>{PASSPORT_PUBLIC_NOTICE}</p>
            <p>{PASSPORT_FILE_NOTICE}</p>
            <p className="font-semibold text-navy">
              창작자 설명·이용 조건에 개인정보나 공개하면 안 되는 내용이 없는지 확인해 주세요. 저장된 내용으로 패스포트를 공개하시겠습니까?
            </p>
          </>
        ),
      })
      if (!accepted) return
    }

    setUpdatingVisibility(true)
    const { error } = await supabase
      .from('passports')
      .update({ is_public: isPublic, published_at: isPublic ? new Date().toISOString() : null })
      .eq('asset_id', passport.asset_id)
    if (error) {
      setPassportsError(`패스포트 공개 상태를 변경하지 못했습니다. 다시 시도해 주세요. (상세: ${error.message})`)
      setUpdatingVisibility(false)
      return
    }
    await loadPassports(assets)
    setUpdatingVisibility(false)
  }

  async function handleCopyPublicLink(publicId: string) {
    const url = `${window.location.origin}/p/${publicId}`
    setPublicLinkCopy(null)
    try {
      await navigator.clipboard.writeText(url)
      setPublicLinkCopy({ publicId, url, copied: true })
    } catch {
      setPublicLinkCopy({ publicId, url, copied: false })
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const targets: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: TABS.length - 1,
    }
    if (!(event.key in targets)) return
    event.preventDefault()
    const next = TABS[(targets[event.key] + TABS.length) % TABS.length].id
    setActiveTab(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  const sortedAssets = sortAssetsByCreation(assets)
  const assetNamesById = new Map(assets.map((asset) => [asset.id, asset.name]))
  const passportsByAssetId = new Map(passports.map((passport) => [passport.asset_id, passport]))
  const reportLoading = workspaceLoading || assetsLoading || timelineLoading || relationsLoading || passportsLoading
  const reportError = workspaceError || assetsError || timelineError || relationsError || passportsError
  const reportIncomplete = assets.some((asset) => !passportsByAssetId.has(asset.id)) ||
    relations.some((relation) => !assetNamesById.has(relation.from_asset_id) || !assetNamesById.has(relation.to_asset_id))
  const reportBusy = creatingAsset || creatingRelation || deletingRelationId !== null || savingPassport || updatingVisibility
  const canPrintReport = !!user && project?.id === projectId && !!project &&
    !reportLoading && !reportError && !reportIncomplete && !reportBusy
  const reportStatus = reportLoading
    ? '보고서 데이터를 불러오는 중에는 인쇄할 수 없습니다.'
    : reportError || reportIncomplete
      ? '보고서 조회 오류 또는 누락된 데이터가 있습니다. 새로고침 후 다시 시도해 주세요.'
      : reportBusy
        ? '저장 작업이 끝난 뒤 인쇄해 주세요.'
        : '소유자용 전체 보고서에는 비공개 Passport도 포함됩니다. 외부 공유에 주의해 주세요. 저장된 데이터만 출력하며, 파일 URL과 저장 경로는 포함하지 않습니다.'

  const assetsReady = !assetsLoading && !assetsError
  const relationsReady = !relationsLoading && !relationsError
  const passportsReady = !passportsLoading && !passportsError
  const publicPassportCount = passports.filter((passport) => passport.is_public).length
  const audioCount = assets.filter((asset) => classifyAsset(asset) === 'audio').length
  const coverAsset = pickCoverAsset(assets)
  const coverUrl = coverAsset ? previewUrls[coverAsset.id] : undefined
  const graphModel = buildAssetGraph(assets, relations)
  const assetGroups = ASSET_KIND_ORDER
    .map((kind) => ({ kind, items: sortedAssets.filter((asset) => classifyAsset(asset) === kind) }))
    .filter((group) => group.items.length > 0)
  const dialogOpen = confirmRequest !== null || isAddingAsset || isAddingRelation
  const nameParts = project ? splitProjectName(project.name) : null
  const tabCounts: Partial<Record<TabId, number | null>> = {
    assets: assetsReady ? assets.length : null,
    relations: relationsReady ? relations.length : null,
  }
  const stats = [
    { label: '에셋', value: assetsReady ? String(assets.length) : '-' },
    { label: '창작 관계', value: relationsReady ? String(relations.length) : '-' },
    { label: '음원', value: assetsReady ? String(audioCount) : '-' },
    { label: '공개 Passport', value: passportsReady ? `${publicPassportCount}/${passports.length}` : '-' },
  ]
  const panel = (id: TabId) => ({
    role: 'tabpanel' as const,
    id: `panel-${id}`,
    'aria-labelledby': `tab-${id}`,
    hidden: activeTab !== id,
  })

  function renderRelationRow(relation: AssetRelation) {
    const isDerived = relation.relation_type === DERIVED_FROM_RELATION_TYPE
    const fromName = assetNamesById.get(relation.from_asset_id) ?? '알 수 없는 에셋'
    const toName = assetNamesById.get(relation.to_asset_id) ?? '알 수 없는 에셋'
    return (
      <li key={relation.id} className="card p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gold-dark">{isDerived ? '원본' : '에셋'}</p>
              <p className="title-serif">{isDerived ? toName : fromName}</p>
            </div>
            <IconArrowRight className="h-5 w-5 rotate-90 text-gold-dark sm:rotate-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gold-dark">{isDerived ? '파생' : '관련 에셋'}</p>
              <p className="title-serif">{isDerived ? fromName : toName}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
            <p className="text-sm text-muted">등록일 {formatDateTime(relation.created_at)}</p>
            {!isDerived && <span className="badge">{`기타 관계 (${relation.relation_type})`}</span>}
            {isDerived && (
              <button
                type="button"
                disabled={deletingRelationId !== null || creatingRelation || assetsLoading || assetsError !== null}
                onClick={() => void handleDeleteRelation(relation)}
                className="btn btn-danger btn-sm"
              >
                {deletingRelationId === relation.id ? '삭제 중…' : '관계 삭제'}
              </button>
            )}
          </div>
        </div>
      </li>
    )
  }

  function renderPassportCard(asset: Asset) {
    const passport = passportsByAssetId.get(asset.id)
    const editing = editingPassportAssetId === asset.id
    const { sources, derivatives } = getProvenanceSummary(asset.id, relations, assetNamesById)
    return (
      <article key={asset.id} className="card p-5" data-passport-card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-ivory-deep text-gold-dark">
              <AssetKindIcon kind={classifyAsset(asset)} className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <h3 className="title-serif text-lg">{asset.name}</h3>
              <p className="text-sm text-muted">{asset.asset_type}</p>
            </div>
          </div>
          {passport && (
            <span className={passport.is_public ? 'badge badge-success' : 'badge'}>
              {passport.is_public ? '공개 중' : '비공개'}
            </span>
          )}
        </div>

        {savedPassportAssetId === asset.id && (
          <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-success">
            <IconCheck className="h-4 w-4" />
            패스포트가 저장되었습니다.
          </p>
        )}

        {!editing && (
          <div className="mt-4 space-y-3 text-[0.9375rem]">
            <div>
              <p className="text-xs font-semibold text-gold-dark">창작자 설명</p>
              <p className={`mt-0.5 whitespace-pre-wrap ${passport?.data.statement ? 'font-serif' : 'text-muted'}`}>
                {passport?.data.statement || '작성된 창작자 설명이 없습니다.'}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-gold-dark">이용 조건</p>
              <p className={`mt-0.5 ${passport?.data.license ? '' : 'text-muted'}`}>
                {passport?.data.license || '지정된 이용 조건이 없습니다.'}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-gold-dark">창작 출처</p>
              {sources.length === 0 && derivatives.length === 0 ? (
                <p className="mt-0.5 text-muted">아직 기록된 창작 출처가 없습니다.</p>
              ) : (
                <p className="mt-0.5 text-muted">
                  {sources.length > 0 && `원본 에셋: ${sources.join(', ')}`}
                  {sources.length > 0 && derivatives.length > 0 && ' · '}
                  {derivatives.length > 0 && `파생 에셋: ${derivatives.join(', ')}`}
                </p>
              )}
            </div>
          </div>
        )}

        {!editing && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
            <button
              type="button"
              disabled={!passport}
              onClick={() => {
                if (passport) handleOpenPassportEditor(passport)
              }}
              className="btn btn-secondary btn-sm"
            >
              <IconPencil className="h-4 w-4" />
              패스포트 편집
            </button>
            {passport && (
              <button
                type="button"
                disabled={updatingVisibility}
                className={passport.is_public ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
                onClick={() => void handleSetPassportVisibility(passport, !passport.is_public)}
              >
                {passport.is_public ? '비공개로 전환' : '공개하기'}
              </button>
            )}
            {passport?.is_public && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleCopyPublicLink(passport.public_id)}
                >
                  <IconLink className="h-4 w-4" />
                  공개 링크 복사
                </button>
                <a
                  href={`/p/${passport.public_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-ghost btn-sm"
                >
                  공개 페이지 열기
                </a>
              </>
            )}
          </div>
        )}

        {!editing && passport?.is_public && publicLinkCopy && publicLinkCopy.publicId === passport.public_id && (
          publicLinkCopy.copied ? (
            <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-success">
              <IconCheck className="h-4 w-4" />
              링크가 복사되었습니다
            </p>
          ) : (
            <div className="mt-3 space-y-2 text-sm">
              <p role="alert" className="text-danger">
                링크를 복사하지 못했습니다. 아래 URL을 선택하여 직접 복사하거나 열어 주세요.
              </p>
              <label className="block">
                <span className="field-label">공개 URL</span>
                <input
                  type="text"
                  readOnly
                  value={publicLinkCopy.url}
                  onFocus={(event) => event.currentTarget.select()}
                  className="field"
                />
              </label>
              <a href={publicLinkCopy.url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                공개 링크 열기
              </a>
            </div>
          )
        )}

        {editing && (
          <form onSubmit={handleSavePassport} className="mt-4 space-y-4">
            <div>
              <label htmlFor={`passport-statement-${asset.id}`} className="field-label">
                창작자 설명
              </label>
              <textarea
                id={`passport-statement-${asset.id}`}
                aria-describedby={`passport-statement-help-${asset.id}`}
                value={passportStatement}
                onChange={(event) => setPassportStatement(event.target.value)}
                rows={4}
                className="field"
              />
              <p id={`passport-statement-help-${asset.id}`} className="field-help">
                작품의 창작 의도와 제작 과정을 적어 주세요. 예: "직접 녹음한 빗소리에 피아노 연주를 더해, 조용한 새벽의 분위기를 표현한 곡입니다."
              </p>
            </div>
            <div>
              <label htmlFor={`passport-license-${asset.id}`} className="field-label">
                이용 조건
              </label>
              <input
                id={`passport-license-${asset.id}`}
                aria-describedby={`passport-license-help-${asset.id}`}
                type="text"
                value={passportLicense}
                onChange={(event) => setPassportLicense(event.target.value)}
                placeholder="예: 모든 권리 보유. 사용 전 창작자에게 문의해 주세요."
                className="field"
              />
              <p id={`passport-license-help-${asset.id}`} className="field-help">
                다른 사람이 작품을 사용할 수 있는 조건을 적어 주세요. 예: "개인 감상만 허용하며, 재배포·상업적 이용은 사전 허락이 필요합니다." 본인이 권한을 가진 범위에서 실제 허용할 조건으로 작성해 주세요.
              </p>
            </div>
            <p className="text-sm text-muted">
              저장만으로 비공개 패스포트가 공개되지는 않습니다. 이미 공개 중인 패스포트는 저장한 내용이 공개 링크에 바로 반영됩니다.
            </p>
            {passportSaveError && <p role="alert" className="text-[0.9375rem] text-danger">{passportSaveError}</p>}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={savingPassport}
                onClick={() => {
                  setEditingPassportAssetId(null)
                  setPassportSaveError(null)
                }}
                className="btn btn-secondary"
              >
                취소
              </button>
              <button type="submit" disabled={savingPassport} className="btn btn-primary">
                {savingPassport ? '저장 중…' : '저장'}
              </button>
            </div>
          </form>
        )}
      </article>
    )
  }

  return (
    <div lang="ko" className="project-workspace min-h-dvh bg-ivory text-navy [overflow-wrap:anywhere]">
      <div className="workspace-screen" inert={dialogOpen}>
        <AppHeader />
        <main id="main" className="mx-auto max-w-6xl px-4 pb-20 sm:px-8">
          <nav aria-label="현재 위치" className="flex flex-wrap items-center gap-1 pt-3 text-sm text-muted">
            <Link to="/projects" className="inline-flex min-h-11 items-center gap-1 font-semibold text-gold-dark hover:underline">
              <span aria-hidden="true">←</span> 프로젝트 목록
            </Link>
            {project && !workspaceError && (
              <>
                <span aria-hidden="true">/</span>
                <span aria-current="page" className="min-w-0 font-semibold text-navy">{project.name}</span>
              </>
            )}
          </nav>

          {workspaceLoading && (
            <div className="mt-2 space-y-4">
              <LoadingBlock label="작업 공간을 불러오는 중…" rows={1} />
              <div aria-hidden="true" className="skeleton h-56" />
            </div>
          )}
          {workspaceError && (
            <div className="mt-4">
              <ErrorState message={workspaceError} onRetry={() => setReloadKey((key) => key + 1)} />
            </div>
          )}

          {!workspaceLoading && !workspaceError && project && nameParts && (
            <>
              <section aria-label="프로젝트 요약" className="card mt-2 overflow-hidden">
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                  <div className={`relative aspect-[16/7] bg-navy sm:aspect-[16/9] md:aspect-auto md:min-h-44 ${activeTab !== 'overview' ? 'hidden sm:block' : ''}`}>
                    {coverUrl ? (
                      <img src={coverUrl} alt={`${nameParts.title} 대표 이미지`} className="absolute inset-0 h-full w-full object-contain" />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-navy-soft">
                        <BrandMark className="h-16 w-16 opacity-60" />
                      </div>
                    )}
                  </div>
                  <div className={`flex min-w-0 flex-col p-4 sm:p-5 ${activeTab !== 'overview' ? 'py-3' : ''}`}>
                    {nameParts.code && <p className="eyebrow">{nameParts.code}</p>}
                    <h1 className="title-serif mt-1 text-2xl sm:text-3xl">{nameParts.title}</h1>
                    {project.created_at && <p className={`mt-1 text-sm text-muted ${activeTab !== 'overview' ? 'hidden sm:block' : ''}`}>등록일 {formatDate(project.created_at)}</p>}
                    <dl className={`mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 ${activeTab !== 'overview' ? 'hidden sm:grid' : ''}`}>
                      {stats.map((stat) => (
                        <div key={stat.label} className="flex flex-col-reverse rounded-xl bg-ivory px-2 py-2 text-center">
                          <dt className="text-xs font-semibold text-muted">{stat.label}</dt>
                          <dd className="font-display text-2xl font-semibold leading-none">{stat.value}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className={`mt-3 ${activeTab !== 'overview' ? 'hidden sm:block' : ''}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingAsset(true)
                          setCreateError(null)
                        }}
                        className="btn btn-primary w-full sm:w-auto"
                      >
                        <IconPlus className="h-5 w-5" />
                        에셋 추가
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <div className="sticky top-[65px] z-20 -mx-4 mt-3 border-b border-line bg-ivory/95 px-4 backdrop-blur sm:-mx-8 sm:px-8">
                <div role="tablist" aria-label="프로젝트 작업공간" className="flex overflow-x-auto">
                  {TABS.map((tab, index) => {
                    const count = tabCounts[tab.id]
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={`tab-${tab.id}`}
                        aria-selected={activeTab === tab.id}
                        aria-controls={`panel-${tab.id}`}
                        tabIndex={activeTab === tab.id ? 0 : -1}
                        onClick={() => setActiveTab(tab.id)}
                        onKeyDown={(event) => handleTabKeyDown(event, index)}
                        className="tab"
                      >
                        <tab.Icon className="hidden h-[18px] w-[18px] sm:block" />
                        {tab.label}
                        {typeof count === 'number' && <span className="badge hidden sm:inline-flex">{count}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="mt-6">
                <section {...panel('overview')} className="space-y-6">
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    <div className="card p-5">
                      <CardHeading title="주요 에셋" onMore={() => setActiveTab('assets')} moreLabel="전체 보기" />
                      <div className="mt-4">
                        {assetsLoading && <LoadingBlock label="에셋을 불러오는 중…" rows={2} />}
                        {assetsError && <ErrorState message={assetsError} onRetry={() => void refreshAssetsAndTimeline()} />}
                        {assetsReady && assets.length === 0 && <p className="text-muted">아직 에셋이 없습니다.</p>}
                        {assetsReady && assets.length > 0 && (
                          <ul className="divide-y divide-line">
                            {sortedAssets.slice(0, 4).map((asset) => (
                              <li key={asset.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                                {previewUrls[asset.id] ? (
                                  <img src={previewUrls[asset.id]} alt="" className="h-11 w-11 flex-none rounded-lg object-cover" />
                                ) : (
                                  <span className="flex h-11 w-11 flex-none items-center justify-center rounded-lg bg-ivory-deep text-gold-dark">
                                    <AssetKindIcon kind={classifyAsset(asset)} className="h-5 w-5" />
                                  </span>
                                )}
                                <span className="min-w-0">
                                  <span className="title-serif block truncate text-[0.9375rem]">{asset.name}</span>
                                  <span className="block text-xs text-muted">{asset.asset_type}</span>
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="card p-5">
                      <CardHeading title="창작 관계" onMore={() => setActiveTab('relations')} moreLabel="전체 보기" />
                      <div className="mt-4">
                        {relationsLoading && <LoadingBlock label="원본·파생 관계를 불러오는 중…" rows={2} />}
                        {relationsError && <ErrorState message={relationsError} onRetry={() => void loadRelations()} />}
                        {relationsReady && relations.length === 0 && <p className="text-muted">아직 원본·파생 관계가 없습니다.</p>}
                        {relationsReady && relations.length > 0 && (
                          <ul className="space-y-3">
                            {relations.slice(0, 3).map((relation) => {
                              const isDerived = relation.relation_type === DERIVED_FROM_RELATION_TYPE
                              const fromName = assetNamesById.get(relation.from_asset_id) ?? '알 수 없는 에셋'
                              const toName = assetNamesById.get(relation.to_asset_id) ?? '알 수 없는 에셋'
                              return (
                                <li key={relation.id} className="flex items-center gap-2 text-sm">
                                  <span className="min-w-0 flex-1 truncate font-semibold">{isDerived ? toName : fromName}</span>
                                  <IconArrowRight className="h-4 w-4 flex-none text-gold-dark" />
                                  <span className="min-w-0 flex-1 truncate font-semibold">{isDerived ? fromName : toName}</span>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                        {relationsReady && relations.length > 0 && (
                          <p className="mt-3 text-xs text-muted">원본 → 파생 순서로 표시합니다.</p>
                        )}
                      </div>
                    </div>

                    <div className="card p-5">
                      <CardHeading title="Passport 현황" onMore={() => setActiveTab('passports')} moreLabel="전체 보기" />
                      <div className="mt-4">
                        {passportsLoading && <LoadingBlock label="패스포트를 불러오는 중…" rows={2} />}
                        {passportsError && <ErrorState message={passportsError} onRetry={() => void loadPassports(assets)} />}
                        {passportsReady && passports.length === 0 && <p className="text-muted">에셋을 등록하면 Passport가 만들어집니다.</p>}
                        {passportsReady && passports.length > 0 && (
                          <dl className="grid grid-cols-2 gap-3 text-center">
                            <div className="flex flex-col-reverse rounded-xl bg-ivory px-3 py-3">
                              <dt className="text-xs font-semibold text-muted">공개</dt>
                              <dd className="font-display text-3xl font-semibold leading-none">{publicPassportCount}</dd>
                            </div>
                            <div className="flex flex-col-reverse rounded-xl bg-ivory px-3 py-3">
                              <dt className="text-xs font-semibold text-muted">비공개</dt>
                              <dd className="font-display text-3xl font-semibold leading-none">{passports.length - publicPassportCount}</dd>
                            </div>
                          </dl>
                        )}
                        {passportsReady && publicPassportCount > 0 && (
                          <div className="mt-4">
                            <p className="text-xs font-semibold text-gold-dark">공개 중인 Passport</p>
                            <ul className="mt-2 space-y-1.5 text-sm">
                              {sortedAssets
                                .filter((asset) => passportsByAssetId.get(asset.id)?.is_public)
                                .slice(0, 3)
                                .map((asset) => (
                                  <li key={asset.id} className="flex items-center gap-2">
                                    <IconCheck className="h-4 w-4 flex-none text-success" />
                                    <span className="min-w-0 truncate">{asset.name}</span>
                                  </li>
                                ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="card p-5">
                    <h3 className="title-serif text-lg">작업 기록</h3>
                    <div className="mt-4">
                      {timelineLoading && <LoadingBlock label="작업 기록을 불러오는 중…" rows={2} />}
                      {timelineError && <ErrorState message={timelineError} onRetry={() => void loadTimeline(assets)} />}
                      {!timelineLoading && !timelineError && timeline.length === 0 && (
                        <p className="text-muted">아직 작업 기록이 없습니다.</p>
                      )}
                      {!timelineLoading && !timelineError && timeline.length > 0 && (
                        <ol className="max-h-80 divide-y divide-line overflow-y-auto">
                          {timeline.map((event) => (
                            <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                              <p className="min-w-0">
                                <span className="font-semibold">{assetNamesById.get(event.asset_id) ?? '알 수 없는 에셋'}</span>
                                <span className="ml-2 text-sm text-muted">
                                  {event.event_type === ASSET_CREATED_EVENT_TYPE ? '에셋 등록' : `기타 작업 (${event.event_type})`}
                                </span>
                              </p>
                              <p className="text-sm text-muted">{formatDateTime(event.created_at)}</p>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </div>
                </section>

                <section {...panel('assets')} className="space-y-6">
                  <PanelHeading
                    title="에셋"
                    description="작품과 제작 자료를 유형별로 확인하고 다운로드합니다."
                    action={
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingAsset(true)
                          setCreateError(null)
                        }}
                        className="btn btn-primary"
                      >
                        <IconPlus className="h-5 w-5" />
                        에셋 추가
                      </button>
                    }
                  />
                  {assetsLoading && <LoadingBlock label="에셋을 불러오는 중…" />}
                  {assetsError && <ErrorState message={assetsError} onRetry={() => void refreshAssetsAndTimeline()} />}
                  {assetsReady && assets.length === 0 && (
                    <EmptyState
                      title="아직 에셋이 없습니다."
                      description="작품 이미지, 가사, 문서, 음원 파일을 등록해 창작 기록을 시작해 보세요."
                    />
                  )}
                  {assetsReady && assetGroups.map((group) => (
                    <div key={group.kind}>
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gold-dark">
                        <AssetKindIcon kind={group.kind} className="h-5 w-5" />
                        {ASSET_KIND_LABEL[group.kind]}
                        <span className="badge">{group.items.length}</span>
                      </h3>
                      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {group.items.map((asset) => {
                          const { sources, derivatives } = getProvenanceSummary(asset.id, relations, assetNamesById)
                          return (
                            <li key={asset.id}>
                              <AssetCard
                                asset={asset}
                                previewUrl={previewUrls[asset.id]}
                                passport={passportsByAssetId.get(asset.id)}
                                sources={sources}
                                derivatives={derivatives}
                                downloading={downloadPendingId === asset.id}
                                downloadDisabled={downloadPendingId !== null}
                                onDownload={() => void handleOpenAssetFile(asset)}
                              />
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  ))}
                  {downloadError && <p role="alert" className="text-[0.9375rem] text-danger">{downloadError}</p>}
                </section>

                <section {...panel('relations')} className="space-y-6">
                  <PanelHeading
                    title="창작 관계"
                    description="원본 에셋에서 파생된 에셋으로 이어지는 창작 출처를 보여줍니다."
                    action={
                      assets.length >= 2 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingRelation(true)
                            setRelationCreateError(null)
                          }}
                          className="btn btn-primary"
                        >
                          <IconPlus className="h-5 w-5" />
                          관계 추가
                        </button>
                      ) : undefined
                    }
                  />
                  {assets.length < 2 && !assetsLoading && (
                    <p className="text-muted">관계를 추가하려면 에셋이 2개 이상 필요합니다.</p>
                  )}
                  {(relationsLoading || assetsLoading) && <LoadingBlock label="원본·파생 관계를 불러오는 중…" rows={2} />}
                  {relationsError && <ErrorState message={relationsError} onRetry={() => void loadRelations()} />}
                  {assetsError && <ErrorState message={assetsError} onRetry={() => void refreshAssetsAndTimeline()} />}
                  {relationDeleteError && <ErrorState message={relationDeleteError} />}
                  {relationsReady && assetsReady && relations.length === 0 && (
                    <EmptyState
                      title="아직 원본·파생 관계가 없습니다."
                      description="관계를 추가하면 창작 출처를 관계도로 볼 수 있습니다."
                    />
                  )}
                  {relationsReady && assetsReady && graphModel.edges.length > 0 && (
                    <div>
                      <h3 className="mb-3 text-sm font-semibold text-gold-dark">관계도</h3>
                      {graphModel.cycleDetected && (
                        <p className="mb-3 text-sm text-danger">창작 출처에 순환 관계가 감지되어 가장 아래 단계에 표시했습니다.</p>
                      )}
                      <RelationGraph assets={assets} relations={relations} />
                      <RelationLineage assets={assets} relations={relations} />
                    </div>
                  )}
                  {relationsReady && assetsReady && graphModel.edges.length > 0 && graphModel.unconnectedAssets.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-sm font-semibold text-gold-dark">연결되지 않은 에셋</h3>
                      <ul className="flex flex-wrap gap-2">
                        {graphModel.unconnectedAssets.map((asset) => (
                          <li key={asset.id} className="badge px-3 py-1.5 text-sm">
                            <span className="font-semibold text-navy">{asset.name}</span>
                            <span>{asset.asset_type}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {relationsReady && relations.length > 0 && (
                    <div>
                      <h3 className="mb-3 text-sm font-semibold text-gold-dark">원본 → 파생 목록</h3>
                      <ul className="space-y-3">{relations.map((relation) => renderRelationRow(relation))}</ul>
                    </div>
                  )}
                </section>

                <section {...panel('passports')} className="space-y-6">
                  <PanelHeading
                    title="Passport"
                    description={passportsReady ? `공개 ${publicPassportCount}개 · 비공개 ${passports.length - publicPassportCount}개` : undefined}
                  />
                  <div className="rounded-2xl border border-[#e0cd9f] bg-[#fbf6e8] p-4 text-[0.9375rem]">
                    <p className="font-semibold">공개 전에 확인해 주세요</p>
                    <p className="mt-1 text-muted">
                      패스포트를 공개하면 링크를 아는 사람은 로그인 없이 창작자 설명·이용 조건을 볼 수 있습니다. 원본 파일은 공개되지 않습니다.
                    </p>
                    <details className="mt-2">
                      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-gold-dark">
                        공개 범위 자세히 보기
                      </summary>
                      <div className="space-y-2 pb-1 text-sm text-muted">
                        <p>{PASSPORT_PUBLIC_NOTICE}</p>
                        <p>{PASSPORT_FILE_NOTICE}</p>
                      </div>
                    </details>
                  </div>
                  {passportsLoading && <LoadingBlock label="패스포트를 불러오는 중…" />}
                  {passportsError && <ErrorState message={passportsError} onRetry={() => void loadPassports(assets)} />}
                  {!passportsLoading && assets.length === 0 && !assetsLoading && (
                    <EmptyState title="아직 에셋이 없습니다." description="에셋을 등록하면 에셋별 Passport가 자동으로 만들어집니다." />
                  )}
                  {!passportsLoading && assets.length > 0 && (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{sortedAssets.map((asset) => renderPassportCard(asset))}</div>
                  )}
                </section>

                <section {...panel('report')} className="space-y-6">
                  <PanelHeading title="보고서" description="프로젝트의 현재 저장 내용을 A4 보고서로 출력하거나 PDF로 저장합니다." />
                  <div className="card p-5 sm:p-6">
                    <h3 className="title-serif text-lg">소유자용 전체 보고서</h3>
                    <ul className="mt-3 grid gap-2 text-[0.9375rem] text-muted sm:grid-cols-2">
                      <li>· 표지: 프로젝트 이름, 에셋·관계·공개 Passport 수</li>
                      <li>· 전체 에셋 목록</li>
                      <li>· 원작·파생 관계</li>
                      <li>· 에셋별 Passport (비공개 포함)</li>
                    </ul>
                    <p id="report-status" role="status" className="mt-4 text-sm text-muted">{reportStatus}</p>
                    <p className="mt-1 text-sm text-muted">
                      인쇄창에서 A4와 PDF 저장을 선택하세요. 브라우저 머리글·바닥글은 꺼 주세요. 등록된 원작 이미지가 있으면 표지에 대표 이미지로 포함됩니다.
                    </p>
                    <div className="mt-5">
                      <button
                        type="button"
                        disabled={!canPrintReport}
                        aria-describedby="report-status"
                        onClick={() => {
                          if (canPrintReport) window.print()
                        }}
                        className="btn btn-navy w-full sm:w-auto"
                      >
                        <IconPrint className="h-5 w-5" />
                        전체 보고서 인쇄 / PDF 저장
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}
        </main>
      </div>

      {isAddingAsset && (
        <Modal title="에셋 추가" titleId="add-asset-title" onClose={closeAssetForm} busy={creatingAsset}>
          <form onSubmit={handleCreateAsset} className="space-y-4">
            <div>
              <label htmlFor="asset-name" className="field-label">
                에셋 이름
              </label>
              <input
                id="asset-name"
                type="text"
                value={assetName}
                onChange={(event) => setAssetName(event.target.value)}
                maxLength={200}
                autoFocus
                className="field"
              />
            </div>
            <div>
              <label htmlFor="asset-type" className="field-label">
                에셋 유형
              </label>
              <input
                id="asset-type"
                type="text"
                list="asset-type-options"
                value={assetType}
                onChange={(event) => setAssetType(event.target.value)}
                maxLength={100}
                className="field"
              />
              <datalist id="asset-type-options">
                {[...new Set([...COMMON_ASSET_TYPES, ...assets.map((asset) => asset.asset_type)])].map((type) => (
                  <option key={type} value={type} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="asset-file" className="field-label">
                파일 (최대 100MB)
              </label>
              <input
                id="asset-file"
                type="file"
                onChange={(event) => setAssetFile(event.target.files?.[0] ?? null)}
                className="field file:mr-3 file:min-h-9 file:rounded-lg file:border-0 file:bg-ivory-deep file:px-3 file:font-semibold file:text-navy"
              />
              {assetFile && assetFile.size > MAX_FILE_SIZE_BYTES && (
                <p className="mt-1 text-sm text-danger">파일 크기가 100MB를 초과합니다.</p>
              )}
            </div>
            {createError && <p role="alert" className="text-[0.9375rem] text-danger">{createError}</p>}
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={creatingAsset} onClick={closeAssetForm} className="btn btn-secondary">
                취소
              </button>
              <button
                type="submit"
                disabled={
                  creatingAsset ||
                  !assetName.trim() ||
                  !assetType.trim() ||
                  !assetFile ||
                  assetFile.size > MAX_FILE_SIZE_BYTES
                }
                className="btn btn-primary"
              >
                {creatingAsset ? '업로드 중…' : '에셋 등록'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {isAddingRelation && assets.length >= 2 && (
        <Modal title="관계 추가" titleId="add-relation-title" onClose={closeRelationForm} busy={creatingRelation}>
          <form onSubmit={handleCreateRelation} className="space-y-4">
            <p className="text-sm text-muted">원본 에셋을 바탕으로 만든 파생 에셋을 선택하세요. 관계는 원본 → 파생 방향으로 기록됩니다.</p>
            <div>
              <label htmlFor="source-asset" className="field-label">
                원본 에셋
              </label>
              <select
                id="source-asset"
                value={sourceAssetId}
                onChange={(event) => setSourceAssetId(event.target.value)}
                className="field"
              >
                <option value="">에셋을 선택해 주세요</option>
                {sortedAssets.map((asset) => (
                  <option key={asset.id} value={asset.id} disabled={asset.id === derivedAssetId}>
                    {asset.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-center text-gold-dark" aria-hidden="true">
              <IconArrowRight className="h-5 w-5 rotate-90" />
            </div>
            <div>
              <label htmlFor="derived-asset" className="field-label">
                파생 에셋
              </label>
              <select
                id="derived-asset"
                value={derivedAssetId}
                onChange={(event) => setDerivedAssetId(event.target.value)}
                className="field"
              >
                <option value="">에셋을 선택해 주세요</option>
                {sortedAssets.map((asset) => (
                  <option key={asset.id} value={asset.id} disabled={asset.id === sourceAssetId}>
                    {asset.name}
                  </option>
                ))}
              </select>
            </div>
            {relationCreateError && <p role="alert" className="text-[0.9375rem] text-danger">{relationCreateError}</p>}
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={creatingRelation} onClick={closeRelationForm} className="btn btn-secondary">
                취소
              </button>
              <button
                type="submit"
                disabled={creatingRelation || !derivedAssetId || !sourceAssetId || derivedAssetId === sourceAssetId}
                className="btn btn-primary"
              >
                {creatingRelation ? '만드는 중…' : '관계 만들기'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmRequest && <ConfirmDialog {...confirmRequest} onAnswer={answerConfirm} />}

      <PrintReport
        project={project}
        ready={canPrintReport}
        assets={sortAssetsByCreation(assets)}
        relations={relations}
        passportsByAssetId={passportsByAssetId}
        assetNamesById={assetNamesById}
        coverUrl={coverUrl}
        dateRef={reportDateRef}
      />
    </div>
  )
}
