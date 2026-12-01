import { supabase } from './supabase'
import type { Asset } from './types'

export const ASSET_BUCKET = 'creator-assets'
const PREVIEW_URL_TTL_SECONDS = 600

export type AssetKind = 'image' | 'audio' | 'text' | 'document' | 'other'

export const ASSET_KIND_LABEL: Record<AssetKind, string> = {
  image: '이미지',
  text: '텍스트',
  document: '문서',
  audio: '음원',
  other: '기타 자료',
}

export const ASSET_KIND_ORDER: AssetKind[] = ['image', 'text', 'document', 'audio', 'other']

const EXTENSION_KINDS: Record<string, AssetKind> = {
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', gif: 'image', avif: 'image',
  mp3: 'audio', wav: 'audio', flac: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio',
  txt: 'text', md: 'text', rtf: 'text',
  pdf: 'document', doc: 'document', docx: 'document', hwp: 'document', hwpx: 'document',
  ppt: 'document', pptx: 'document', xls: 'document', xlsx: 'document',
}

export function getStorageFileName(path: string | null): string | null {
  return path ? (path.split('/').pop() ?? null) : null
}

// The kind only drives presentation (icon, grouping); the registered asset_type text is always shown as-is.
export function classifyAsset(asset: Pick<Asset, 'asset_type' | 'storage_path'>): AssetKind {
  const fileName = getStorageFileName(asset.storage_path)
  const extension = fileName && fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : ''
  if (extension in EXTENSION_KINDS) return EXTENSION_KINDS[extension]

  const type = asset.asset_type.toLowerCase()
  if (/image|photo|picture|이미지|사진|그림|일러스트/.test(type)) return 'image'
  if (/audio|music|sound|song|suno|음원|음악|녹음|연주|반주/.test(type)) return 'audio'
  if (/doc|pdf|문서|보고서|악보/.test(type)) return 'document'
  if (/text|lyric|poem|txt|가사|텍스트|원고|원작시|시$/.test(type)) return 'text'
  return 'other'
}

export function sortAssetsByCreation<T extends { created_at: string; id: string }>(assets: T[]): T[] {
  return [...assets].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
}

// Prefer an uploaded original image; otherwise the earliest uploaded image.
export function pickCoverAsset(assets: Asset[]): Asset | null {
  const images = sortAssetsByCreation(assets).filter(
    (asset) => asset.storage_path && classifyAsset(asset) === 'image',
  )
  return images.find((asset) => /원작|원본|original/i.test(`${asset.asset_type} ${asset.name}`)) ?? images[0] ?? null
}

// Short-lived signed URLs for on-screen previews of the owner's private images. Failures simply yield no preview.
export async function createPreviewUrls(assets: Asset[]): Promise<Record<string, string>> {
  const targets = assets.filter((asset) => asset.storage_path && classifyAsset(asset) === 'image')
  if (targets.length === 0) return {}

  const { data, error } = await supabase.storage
      .from(ASSET_BUCKET)
      .createSignedUrls(targets.map((asset) => asset.storage_path as string), PREVIEW_URL_TTL_SECONDS)
      .catch(() => ({ data: null, error: new Error('preview request failed') }))
  if (error || !data) return {}

  const urlsByPath = new Map(data.filter((item) => item.signedUrl).map((item) => [item.path, item.signedUrl]))
  const urlsByAssetId: Record<string, string> = {}
  for (const asset of targets) {
    const url = urlsByPath.get(asset.storage_path as string)
    if (url) urlsByAssetId[asset.id] = url
  }
  return urlsByAssetId
}
