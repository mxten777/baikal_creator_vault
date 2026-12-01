export type Project = {
  id: string
  name: string
  created_at?: string
}

export type Asset = {
  id: string
  name: string
  asset_type: string
  storage_path: string | null
  created_at: string
}

export type CreationEvent = {
  id: string
  asset_id: string
  event_type: string
  created_at: string
}

export type AssetRelation = {
  id: string
  from_asset_id: string
  to_asset_id: string
  relation_type: string
  created_at: string
}

export type PassportData = {
  statement: string | null
  license: string | null
}

export type Passport = {
  id: string
  asset_id: string
  public_id: string
  is_public: boolean
  published_at: string | null
  data: PassportData
  updated_at: string
}
