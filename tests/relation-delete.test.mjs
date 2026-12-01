import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const srcDir = fileURLToPath(new URL('../src/', import.meta.url))
const pagePath = resolve(srcDir, 'pages/ProjectWorkspacePage.tsx')
const compiledByPath = new Map()

function compile(path) {
  if (!compiledByPath.has(path)) {
    compiledByPath.set(path, ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText)
  }
  return compiledByPath.get(path)
}

function resolveLocal(from, specifier) {
  const base = resolve(dirname(from), specifier)
  const found = ['.tsx', '.ts'].map((extension) => base + extension).find((candidate) => existsSync(candidate))
  assert.ok(found, `Unresolvable import: ${specifier}`)
  return found
}

const assets = ['derived', 'source', 'other'].map((id) => ({
  id, name: `${id} asset`, asset_type: 'audio', storage_path: null, created_at: '2026-10-18',
}))
const relations = [
  { id: 'relation-1', from_asset_id: 'derived', to_asset_id: 'source', relation_type: 'derived_from', created_at: '2026-10-18' },
  { id: 'relation-2', from_asset_id: 'other', to_asset_id: 'source', relation_type: 'derived_from', created_at: '2026-10-18' },
]
const settle = () => new Promise((resolve) => setImmediate(resolve))

// Exercise the actual page handlers and JSX with in-memory hooks and a deny-by-default API.
async function mount(options = {}) {
  const slots = []
  const effects = []
  const calls = []
  let cursor = 0
  let serverRelations = options.relations ?? [...relations]
  let deleted = false
  const react = {
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = initial
      return [slots[index], (value) => {
        slots[index] = typeof value === 'function' ? value(slots[index]) : value
      }]
    },
    useRef(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { current: initial }
      return slots[index]
    },
    useCallback: (callback) => callback,
    useEffect: (effect) => effects.push(effect),
  }
  const supabase = {
    from(table) {
      let deleting = false
      const filters = {}
      const query = {
        select(columns) {
          if (deleting) calls.push({ table, operation: 'delete', filters: { ...filters }, columns })
          return query
        },
        delete() { deleting = true; return query },
        eq(key, value) { filters[key] = value; return query },
        in() { return query },
        order() { return query },
        maybeSingle() { return query },
        async then(resolve, reject) {
          try {
            if (deleting) {
              assert.equal(table, 'asset_relations', 'Only relations may be deleted')
              const result = await (options.deleteResult?.() ?? { data: [{ id: 'relation-1' }], error: null })
              if (!result.error && result.data?.some((row) => row.id === filters.id)) {
                serverRelations = serverRelations.filter((row) => row.id !== filters.id)
                deleted = true
              }
              return resolve(result)
            }
            calls.push({ table, operation: 'select' })
            const data = {
              projects: { id: 'project-1', name: 'Pilot' },
              assets: options.assets ?? assets,
              asset_relations: serverRelations,
              passports: [],
              creation_events: [],
            }
            assert.ok(table in data, `Unexpected table: ${table}`)
            return resolve(table === 'asset_relations' && deleted && options.refreshError
              ? { data: null, error: { message: 'refresh failed' } }
              : { data: data[table], error: null })
          } catch (error) {
            return reject(error)
          }
        },
      }
      return query
    },
  }
  const jsx = (type, props) => ({ type, props })
  const externalMocks = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-router-dom': { Link: 'a', useParams: () => ({ projectId: 'project-1' }) },
  }
  const localMocks = new Map([
    [resolve(srcDir, 'lib/supabase.ts'), { supabase }],
    [resolve(srcDir, 'auth/useAuth.ts'), { useAuth: () => ({ user: { id: 'user-1' } }) }],
  ])
  const context = vm.createContext({ Error, Map, Set, Date, window: {} })
  const registry = new Map()
  function load(path) {
    if (localMocks.has(path)) return localMocks.get(path)
    if (!registry.has(path)) {
      const module = { exports: {} }
      registry.set(path, module.exports)
      const run = vm.runInContext(`(function (exports, require) {${compile(path)}\n})`, context)
      run(module.exports, (name) => {
        if (name.startsWith('.')) return load(resolveLocal(path, name))
        assert.ok(name in externalMocks, `Unexpected dependency: ${name}`)
        return externalMocks[name]
      })
    }
    return registry.get(path)
  }
  const page = load(pagePath)
  function render() {
    cursor = 0
    return page.default()
  }
  render()
  effects[0]()
  await settle()
  function nodes(node) {
    if (node == null || typeof node === 'boolean') return []
    if (Array.isArray(node)) return node.flatMap((child) => nodes(child))
    if (typeof node !== 'object') return [node]
    if (typeof node.type === 'function') return nodes(node.type(node.props))
    return [node, ...nodes(node.props?.children ?? null)]
  }
  const text = (node = render()) => nodes(node).filter((value) => typeof value === 'string').join(' ')
  const buttons = () => nodes(render()).filter((node) => node.type === 'button' && /관계 삭제|삭제 중/.test(text(node)))
  const dialog = () => nodes(render()).find((node) => node.props?.role === 'alertdialog')
  const dialogs = () => nodes(render()).filter((node) => node.props?.role === 'alertdialog')
  // Answers the in-app confirmation dialog that replaces window.confirm.
  async function answer(accept) {
    const open = dialog()
    assert.ok(open, 'A confirmation dialog must be open')
    const label = accept ? /관계 삭제/ : /^취소$/
    nodes(open).find((node) => node.type === 'button' && label.test(text(node))).props.onClick()
    await settle()
  }
  return {
    calls, nodes: () => nodes(render()), text, buttons, dialog, dialogs, answer,
    click: (index = 0) => buttons()[index].props.onClick(),
    deletions: () => calls.filter((call) => call.operation === 'delete'),
  }
}

test('cancel shows both asset names and sends no deletion', async () => {
  const page = await mount()
  page.click()
  await settle()
  const dialogText = page.text(page.dialog())
  assert.match(dialogText, /파생 에셋: derived asset/)
  assert.match(dialogText, /원본 에셋: source asset/)
  assert.match(dialogText, /에셋·파일·패스포트·작업 기록은 유지/)
  await page.answer(false)
  assert.equal(page.dialog(), undefined)
  assert.equal(page.deletions().length, 0)
  assert.equal(page.buttons().length, 2)
})

test('confirmed deletion is scoped, verifies returned ID, and refreshes list and graph', async () => {
  const page = await mount()
  assert.equal(page.nodes().filter((node) => node.type === 'line').length, 2)
  page.click()
  await settle()
  await page.answer(true)
  assert.deepEqual(page.deletions(), [{
    table: 'asset_relations', operation: 'delete',
    filters: { id: 'relation-1', project_id: 'project-1', relation_type: 'derived_from' },
    columns: 'id',
  }])
  assert.equal(page.calls.filter((call) => call.table === 'asset_relations' && call.operation === 'select').length, 2)
  assert.equal(page.buttons().length, 1)
  assert.equal(page.nodes().filter((node) => node.type === 'line').length, 1)
  assert.equal(page.nodes().filter((node) => node.props?.['data-passport-card'] === true).length, 3)
  assert.match(page.buttons()[0].props.className, /\bbtn-danger\b/)
  assert.equal(page.calls.filter((call) => call.operation !== 'select' && call.table !== 'asset_relations').length, 0)
})

test('pending deletion blocks same-tick double clicks and disables all delete buttons', async () => {
  let finish
  const pending = new Promise((resolve) => { finish = resolve })
  const page = await mount({ deleteResult: () => pending })
  const click = page.buttons()[0].props.onClick
  click()
  click()
  await settle()
  assert.equal(page.dialogs().length, 1)
  assert.equal(page.deletions().length, 0)
  await page.answer(true)
  assert.equal(page.deletions().length, 1)
  assert.ok(page.buttons().every((button) => button.props.disabled))
  assert.equal(page.text(page.buttons()[0]), '삭제 중…')
  finish({ data: [{ id: 'relation-1' }], error: null })
  await settle()
  assert.equal(page.buttons()[0].props.disabled, false)
})

test('deleting the last relation shows empty list and graph guidance without removing assets', async () => {
  const page = await mount({ relations: [relations[0]] })
  page.click()
  await settle()
  await page.answer(true)
  assert.equal(page.buttons().length, 0)
  assert.equal(page.nodes().filter((node) => node.type === 'line').length, 0)
  assert.match(page.text(), /아직 원본·파생 관계가 없습니다/)
  assert.equal(page.nodes().filter((node) => node.props?.['data-passport-card'] === true).length, 3)
})

for (const [name, result, message] of [
  ['RLS/API error', { data: null, error: { message: 'permission denied' } }, /permission denied/],
  ['zero deleted rows', { data: [], error: null }, /삭제 권한/],
  ['missing response', { data: null, error: null }, /삭제된 관계를 확인하지 못/],
  ['wrong returned ID', { data: [{ id: 'unexpected' }], error: null }, /삭제된 관계를 확인하지 못/],
  ['unexpected multiple rows', { data: [{ id: 'relation-1' }, { id: 'relation-2' }], error: null }, /삭제된 관계를 확인하지 못/],
]) {
  test(`${name} is visible and does not remove local relations`, async () => {
    const page = await mount({ deleteResult: () => result })
    page.click()
    await settle()
    await page.answer(true)
    assert.equal(page.buttons().length, 2)
    assert.match(page.text(page.nodes().find((node) => node.props?.role === 'alert')), message)
    assert.ok(page.buttons().every((button) => !button.props.disabled))
    assert.equal(page.calls.filter((call) => call.table === 'asset_relations' && call.operation === 'select').length, 1)
  })
}

test('network exception releases lock and reports uncertain outcome', async () => {
  const page = await mount({ deleteResult: () => { throw new Error('offline') } })
  page.click()
  await settle()
  await page.answer(true)
  assert.match(page.text(page.nodes().find((node) => node.props?.role === 'alert')), /삭제 결과를 확인하지 못.*offline/)
  assert.ok(page.buttons().every((button) => !button.props.disabled))
  page.click()
  await settle()
  await page.answer(true)
  assert.equal(page.deletions().length, 2)
})

test('refresh failure is visible after confirmed deletion without restoring the removed relation', async () => {
  const page = await mount({ refreshError: true })
  page.click()
  await settle()
  await page.answer(true)
  assert.match(page.text(), /refresh failed/)
  assert.doesNotMatch(page.text(), /삭제된 관계를 확인하지 못/)
})

test('other relation types have no delete action', async () => {
  const page = await mount({ relations: [{ ...relations[0], relation_type: 'references' }] })
  assert.equal(page.buttons().length, 0)
})

test('missing asset information prevents deletion and explains how to recover', async () => {
  const page = await mount({ assets: assets.filter((asset) => asset.id !== 'derived') })
  page.click()
  await settle()
  assert.equal(page.dialog(), undefined)
  assert.equal(page.deletions().length, 0)
  assert.match(page.text(page.nodes().find((node) => node.props?.role === 'alert')), /에셋 정보를 확인할 수 없/)
})
