import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as jsxRuntime from 'react/jsx-runtime'

function load(name, requires = {}) {
  const source = readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  const exports = {}
  vm.runInNewContext(outputText, { exports, require: (id) => requires[id], Date })
  return exports
}

const { splitProjectName } = load('format')
const graphLib = load('graph')
const { classifyAsset, pickCoverAsset } = load('assets', { './supabase': { supabase: {} } })

test('project names split an optional P-code from the title', () => {
  assert.deepEqual({ ...splitProjectName('P02 낯선 풍경') }, { code: 'P02', title: '낯선 풍경' })
  assert.deepEqual({ ...splitProjectName('P01 〈단풍의 유혹〉') }, { code: 'P01', title: '단풍의 유혹' })
  assert.deepEqual({ ...splitProjectName('새 프로젝트') }, { code: null, title: '새 프로젝트' })
})

test('assets are classified by file extension first, then by registered type text', () => {
  assert.equal(classifyAsset({ asset_type: '음원', storage_path: 'u/p/a/cover.JPG' }), 'image')
  assert.equal(classifyAsset({ asset_type: '가사', storage_path: null }), 'text')
  assert.equal(classifyAsset({ asset_type: '음원', storage_path: null }), 'audio')
  assert.equal(classifyAsset({ asset_type: '메모', storage_path: null }), 'other')
})

test('cover prefers an uploaded original image and ignores images without files', () => {
  const asset = (id, name, storage_path, created_at) => ({ id, name, asset_type: '이미지', storage_path, created_at })
  const assets = [
    asset('a', '시안', 'u/a/x.png', '2026-01-01'),
    asset('b', '낯선 풍경 (원작)', 'u/b/y.jpg', '2026-01-02'),
    asset('c', '파일 없음', null, '2025-12-31'),
  ]
  assert.equal(pickCoverAsset(assets).id, 'b')
  assert.equal(pickCoverAsset([assets[2]]), null)
})

test('graph lists unconnected assets once and keeps them out of the drawn nodes', () => {
  const assets = ['source', 'derived', 'alone'].map((id) => ({ id, name: id, asset_type: 'x', storage_path: null, created_at: id }))
  const relations = [{ id: 'r', from_asset_id: 'derived', to_asset_id: 'source', relation_type: 'derived_from', created_at: '' }]
  const graph = graphLib.buildAssetGraph(assets, relations)
  assert.equal(JSON.stringify(graph.nodes.map((node) => [node.asset.id, node.level])), '[["source",0],["derived",1]]')
  assert.equal(JSON.stringify(graph.unconnectedAssets.map((asset) => asset.id)), '["alone"]')
  assert.deepEqual({ ...graph.edges[0] }, { id: 'r', sourceAssetId: 'source', derivedAssetId: 'derived' })
})

test('print report keeps long passport fields intact and gives them full width', () => {
  const source = readFileSync(new URL('../src/components/workspace/PrintReport.tsx', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  })
  const exports = {}
  const dependencies = {
    'react/jsx-runtime': jsxRuntime,
    '../../lib/format': load('format'),
    '../../lib/graph': graphLib,
  }
  vm.runInNewContext(outputText, { exports, require: (id) => dependencies[id], Date })
  const asset = { id: 'a', name: '원작', asset_type: '이미지', storage_path: null, created_at: '2026-01-01' }
  const statement = `${'긴 설명 '.repeat(60)}설명 끝`
  const license = `${'긴 조건 '.repeat(60)}조건 끝`
  const html = renderToStaticMarkup(createElement(exports.default, {
    project: { id: 'p', name: '프로젝트', created_at: '2026-01-01' },
    ready: true,
    assets: [asset],
    relations: [],
    passportsByAssetId: new Map([['a', { is_public: false, data: { statement, license } }]]),
    assetNamesById: new Map([['a', asset.name]]),
    dateRef: null,
  }))
  assert.match(html, /class="wide"><dt>창작자 설명<\/dt>/)
  assert.match(html, /class="wide"><dt>이용 조건<\/dt>/)
  assert.ok(html.includes(statement))
  assert.ok(html.includes(license))
})
