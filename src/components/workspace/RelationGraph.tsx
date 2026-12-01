import { AssetKindIcon, IconArrowDown } from '../icons'
import { classifyAsset } from '../../lib/assets'
import { buildAssetGraph, levelLabel, type GraphNode } from '../../lib/graph'
import type { Asset, AssetRelation } from '../../lib/types'

const NODE_WIDTH = 232
const NODE_HEIGHT = 88
const HORIZONTAL_GAP = 40
const VERTICAL_GAP = 88
const TOP_PADDING = 44
const SIDE_PADDING = 32
const PORT_SPACING = 16

function spread(index: number, count: number) {
  return (index - (count - 1) / 2) * PORT_SPACING
}

function NodeCard({ node }: { node: GraphNode }) {
  const isRoot = node.level === 0
  return (
    <div
      className={`flex h-full items-center gap-3 overflow-hidden rounded-xl border-2 bg-white px-3 shadow-sm ${isRoot ? 'border-gold-dark' : 'border-[#8b98a9]'}`}
    >
      <span
        className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${isRoot ? 'bg-[#f6eed8] text-gold-dark' : 'bg-ivory-deep text-muted'}`}
      >
        <AssetKindIcon kind={classifyAsset(node.asset)} className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="title-serif line-clamp-2 text-[0.9375rem] leading-snug" title={node.asset.name}>
          {node.asset.name}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted" title={node.asset.asset_type}>
          {node.asset.asset_type}
        </span>
      </span>
    </div>
  )
}

export default function RelationGraph({ assets, relations }: { assets: Asset[]; relations: AssetRelation[] }) {
  const graph = buildAssetGraph(assets, relations)
  if (graph.edges.length === 0) return null

  const levels = [...graph.nodesByLevel.keys()].sort((a, b) => a - b)
  const widestLevel = Math.max(...levels.map((level) => graph.nodesByLevel.get(level)!.length))
  const graphWidth = Math.max(
    640,
    widestLevel * NODE_WIDTH + (widestLevel - 1) * HORIZONTAL_GAP + SIDE_PADDING * 2,
  )
  const graphHeight = TOP_PADDING + levels.length * NODE_HEIGHT + (levels.length - 1) * VERTICAL_GAP + 32
  const levelIndex = new Map(levels.map((level, index) => [level, index]))

  const position = (node: GraphNode) => {
    const nodesInLevel = graph.nodesByLevel.get(node.level) ?? []
    const levelWidth = nodesInLevel.length * NODE_WIDTH + (nodesInLevel.length - 1) * HORIZONTAL_GAP
    return {
      left: (graphWidth - levelWidth) / 2 + node.row * (NODE_WIDTH + HORIZONTAL_GAP),
      top: TOP_PADDING + (levelIndex.get(node.level) ?? 0) * (NODE_HEIGHT + VERTICAL_GAP),
    }
  }
  const nodesById = new Map(graph.nodes.map((node) => [node.asset.id, node]))

  return (
    <div className="hidden sm:block">
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <div className="relative mx-auto" style={{ width: graphWidth, height: graphHeight }}>
          <svg
            className="absolute inset-0 h-full w-full"
            role="img"
            aria-label="원본에서 파생 에셋으로 이어지는 창작 관계도"
          >
            <defs>
              <marker id="asset-graph-arrow" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#6e5220" />
              </marker>
            </defs>
            {levels.map((level) => (
              <text
                key={level}
                x={SIDE_PADDING / 2}
                y={TOP_PADDING + (levelIndex.get(level) ?? 0) * (NODE_HEIGHT + VERTICAL_GAP) - 14}
                className="fill-gold-dark text-[13px] font-semibold"
              >
                {levelLabel(level)}
              </text>
            ))}
            {graph.edges.map((edge) => {
              const source = nodesById.get(edge.sourceAssetId)
              const derived = nodesById.get(edge.derivedAssetId)
              if (!source || !derived) return null
              const sourcePosition = position(source)
              const derivedPosition = position(derived)
              const startX =
                sourcePosition.left + NODE_WIDTH / 2 + spread(source.derivedIds.indexOf(derived.asset.id), source.derivedIds.length)
              const endX =
                derivedPosition.left + NODE_WIDTH / 2 + spread(derived.sourceIds.indexOf(source.asset.id), derived.sourceIds.length)
              return (
                <line
                  key={edge.id}
                  x1={startX}
                  y1={sourcePosition.top + NODE_HEIGHT}
                  x2={endX}
                  y2={derivedPosition.top - 2}
                  stroke="#6e5220"
                  strokeWidth="2.5"
                  markerEnd="url(#asset-graph-arrow)"
                />
              )
            })}
          </svg>
          {graph.nodes.map((node) => {
            const { left, top } = position(node)
            return (
              <div
                key={node.asset.id}
                className="absolute"
                style={{ width: NODE_WIDTH, height: NODE_HEIGHT, left, top }}
              >
                <NodeCard node={node} />
              </div>
            )
          })}
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">화살표는 원본에서 파생 에셋을 향합니다.</p>
    </div>
  )
}

// Narrow screens get a vertical, level-by-level reading of the same graph instead of a horizontally scrolling canvas.
export function RelationLineage({ assets, relations }: { assets: Asset[]; relations: AssetRelation[] }) {
  const graph = buildAssetGraph(assets, relations)
  if (graph.edges.length === 0) return null

  const levels = [...graph.nodesByLevel.keys()].sort((a, b) => a - b)
  const namesById = new Map(assets.map((asset) => [asset.id, asset.name]))

  return (
    <ol className="space-y-3 sm:hidden" aria-label="창작 관계 계보">
      {levels.map((level, index) => (
        <li key={level}>
          {index > 0 && (
            <div className="mb-3 flex justify-center text-gold-dark">
              <IconArrowDown className="h-5 w-5" />
            </div>
          )}
          <p className="mb-2 text-sm font-semibold text-gold-dark">{levelLabel(level)}</p>
          <ul className="space-y-2">
            {graph.nodesByLevel.get(level)!.map((node) => (
              <li
                key={node.asset.id}
                className={`rounded-xl border-2 bg-white p-3 ${level === 0 ? 'border-gold-dark' : 'border-[#8b98a9]'}`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-ivory-deep text-muted">
                    <AssetKindIcon kind={classifyAsset(node.asset)} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="title-serif block text-[0.9375rem] leading-snug">{node.asset.name}</span>
                    <span className="block text-xs text-muted">{node.asset.asset_type}</span>
                  </span>
                </div>
                {node.sourceIds.length > 0 && (
                  <p className="mt-2 text-sm font-medium text-navy">
                    원본: {node.sourceIds.map((id) => namesById.get(id) ?? '알 수 없는 에셋').join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}
