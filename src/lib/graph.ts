import type { Asset, AssetRelation } from './types'

export const DERIVED_FROM_RELATION_TYPE = 'derived_from'

export type GraphEdge = {
  id: string
  sourceAssetId: string
  derivedAssetId: string
}

export type GraphNode = {
  asset: Asset
  level: number
  row: number
  sourceIds: string[]
  derivedIds: string[]
}

export type AssetGraphModel = {
  edges: GraphEdge[]
  nodes: GraphNode[]
  nodesByLevel: Map<number, GraphNode[]>
  unconnectedAssets: Asset[]
  cycleDetected: boolean
}

// DB: from_asset_id is the derived asset and to_asset_id is its source.
export function buildAssetGraph(assets: Asset[], relations: AssetRelation[]): AssetGraphModel {
  const assetsById = new Map(assets.map((asset) => [asset.id, asset]))
  const edges: GraphEdge[] = relations
    .filter(
      (relation) =>
        relation.relation_type === DERIVED_FROM_RELATION_TYPE &&
        assetsById.has(relation.from_asset_id) &&
        assetsById.has(relation.to_asset_id),
    )
    .map((relation) => ({
      id: relation.id,
      sourceAssetId: relation.to_asset_id,
      derivedAssetId: relation.from_asset_id,
    }))

  const connectedIds = new Set(edges.flatMap((edge) => [edge.sourceAssetId, edge.derivedAssetId]))
  const connectedAssets = assets.filter((asset) => connectedIds.has(asset.id))
  const unconnectedAssets = assets.filter((asset) => !connectedIds.has(asset.id))

  const childrenBySource = new Map<string, string[]>()
  const incomingEdgeCount = new Map(connectedAssets.map((asset) => [asset.id, 0]))
  for (const edge of edges) {
    childrenBySource.set(edge.sourceAssetId, [...(childrenBySource.get(edge.sourceAssetId) ?? []), edge.derivedAssetId])
    incomingEdgeCount.set(edge.derivedAssetId, (incomingEdgeCount.get(edge.derivedAssetId) ?? 0) + 1)
  }

  const levelsByAssetId = new Map<string, number>()
  const queue = connectedAssets.filter((asset) => incomingEdgeCount.get(asset.id) === 0)
  let queueIndex = 0

  // Kahn traversal terminates even when malformed data contains a provenance cycle.
  while (queueIndex < queue.length) {
    const asset = queue[queueIndex]
    queueIndex += 1
    const level = levelsByAssetId.get(asset.id) ?? 0
    levelsByAssetId.set(asset.id, level)

    for (const childId of childrenBySource.get(asset.id) ?? []) {
      levelsByAssetId.set(childId, Math.max(levelsByAssetId.get(childId) ?? 0, level + 1))
      const remainingIncomingEdges = (incomingEdgeCount.get(childId) ?? 1) - 1
      incomingEdgeCount.set(childId, remainingIncomingEdges)
      if (remainingIncomingEdges === 0) {
        queue.push(assetsById.get(childId)!)
      }
    }
  }

  const cycleDetected = levelsByAssetId.size < connectedAssets.length
  const cycleLevel = Math.max(0, ...levelsByAssetId.values()) + 1
  for (const asset of connectedAssets) {
    if (!levelsByAssetId.has(asset.id)) levelsByAssetId.set(asset.id, cycleLevel)
  }

  const nodesByLevel = new Map<number, GraphNode[]>()
  const nodes: GraphNode[] = []
  for (const asset of connectedAssets) {
    const level = levelsByAssetId.get(asset.id) ?? 0
    const levelNodes = nodesByLevel.get(level) ?? []
    const node: GraphNode = {
      asset,
      level,
      row: levelNodes.length,
      sourceIds: edges.filter((edge) => edge.derivedAssetId === asset.id).map((edge) => edge.sourceAssetId),
      derivedIds: edges.filter((edge) => edge.sourceAssetId === asset.id).map((edge) => edge.derivedAssetId),
    }
    levelNodes.push(node)
    nodesByLevel.set(level, levelNodes)
    nodes.push(node)
  }

  return { edges, nodes, nodesByLevel, unconnectedAssets, cycleDetected }
}

export function levelLabel(level: number): string {
  return level === 0 ? '원본' : `파생 ${level}단계`
}
