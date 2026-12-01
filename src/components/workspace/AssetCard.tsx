import { AssetKindIcon, IconDownload } from '../icons'
import { ASSET_KIND_LABEL, classifyAsset, getStorageFileName } from '../../lib/assets'
import { formatDateTime } from '../../lib/format'
import type { Asset, Passport } from '../../lib/types'

const KIND_PANEL: Record<string, string> = {
  image: 'bg-[#efe9db] text-gold-dark',
  audio: 'bg-navy text-gold',
  text: 'bg-ivory-deep text-muted',
  document: 'bg-[#e9edf3] text-muted',
  other: 'bg-ivory-deep text-muted',
}

type AssetCardProps = {
  asset: Asset
  previewUrl: string | undefined
  passport: Passport | undefined
  sources: string[]
  derivatives: string[]
  downloading: boolean
  downloadDisabled: boolean
  onDownload: () => void
}

export default function AssetCard({
  asset,
  previewUrl,
  passport,
  sources,
  derivatives,
  downloading,
  downloadDisabled,
  onDownload,
}: AssetCardProps) {
  const kind = classifyAsset(asset)
  const fileName = getStorageFileName(asset.storage_path)

  return (
    <article className="card flex h-full flex-col overflow-hidden" data-asset-kind={kind}>
      {previewUrl ? (
        <img src={previewUrl} alt={`${asset.name} 미리보기`} loading="lazy" className="h-28 w-full bg-ivory-deep object-contain" />
      ) : (
        <div className={`flex h-28 flex-col items-center justify-center gap-1 ${KIND_PANEL[kind]}`}>
          <AssetKindIcon kind={kind} className="h-9 w-9" />
          <span className="text-xs font-semibold tracking-wide">{ASSET_KIND_LABEL[kind]}</span>
        </div>
      )}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge badge-gold">{asset.asset_type}</span>
          {passport && (
            <span className={passport.is_public ? 'badge badge-success' : 'badge'}>
              Passport {passport.is_public ? '공개' : '비공개'}
            </span>
          )}
        </div>
        <h4 className="title-serif mt-2 text-lg">{asset.name}</h4>
        <dl className="mt-2 space-y-0.5 text-sm text-muted">
          <div className="flex gap-2">
            <dt className="flex-none">등록일</dt>
            <dd>{formatDateTime(asset.created_at)}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="flex-none">파일</dt>
            <dd className="min-w-0 font-medium text-navy">{fileName ?? '첨부 파일이 없습니다.'}</dd>
          </div>
          {sources.length > 0 && (
            <div className="flex gap-2">
              <dt className="flex-none">원본</dt>
              <dd className="min-w-0">{sources.join(', ')}</dd>
            </div>
          )}
          {derivatives.length > 0 && (
            <div className="flex gap-2">
              <dt className="flex-none">파생</dt>
              <dd className="min-w-0">{derivatives.join(', ')}</dd>
            </div>
          )}
        </dl>
        {asset.storage_path && (
          <div className="mt-auto pt-4">
            <button type="button" disabled={downloadDisabled} onClick={onDownload} className="btn btn-secondary btn-sm">
              <IconDownload className="h-4 w-4" />
              {downloading ? '여는 중…' : '다운로드'}
            </button>
          </div>
        )}
      </div>
    </article>
  )
}
