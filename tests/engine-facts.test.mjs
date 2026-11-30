import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractFacts } from '../es/index.js'

const factsOf = (text, rel = 'src/a.ts') => extractFacts({ file: rel, rel, role: 'test', text })

/* ---------------- 事实模型 ---------------- */

test('facts：import 的三种形态（类型 / 动态 / 副作用）', () => {
  const facts = factsOf(`
import type { A } from './a.js'
import './side-effect.css'
const b = await import('./b.js')
`)
  assert.deepEqual(
    facts.imports.map((item) => [item.spec, item.typeOnly, item.dynamic]),
    [
      ['./a.js', true, false],
      ['./side-effect.css', false, false],
      ['./b.js', false, true],
    ],
  )
})

test('facts：导出的各种形态', () => {
  const facts = factsOf(`
export * from './x.js'
export * as ns from './n.js'
export { one } from './o.js'
export default function main() {}
export function named() {}
export const value = 1
export const arrow = () => 1
export interface Shape { a: 1 }
export type Alias = string
`)
  const byName = Object.fromEntries(
    facts.exports.filter((e) => e.declared).map((e) => [e.name, e.kind]),
  )
  assert.equal(byName.main, 'function')
  assert.equal(byName.named, 'function')
  assert.equal(byName.value, 'const')
  assert.equal(byName.arrow, 'arrow')
  assert.equal(byName.Shape, 'interface')
  assert.equal(byName.Alias, 'type')
  assert.ok(
    facts.exports.some((e) => e.isStar),
    'export * 记成 star',
  )
  assert.ok(
    facts.exports.some((e) => e.name === 'ns'),
    'namespace 再导出',
  )
  assert.ok(facts.exports.some((e) => e.name === 'one' && e.kind === 're-export'))
})

test('facts：字符串带上下文与属性名（P06 指纹与文案规则要用）', () => {
  const facts = factsOf(`
const a = { to: '/x', kind: 'k' }
const b = call('arg')
const c = el['key']
`)
  const withProp = facts.strings.find((item) => item.value === '/x')
  assert.equal(withProp?.context, 'property-value')
  assert.equal(withProp?.prop, 'to')
  assert.equal(facts.strings.find((item) => item.value === 'arg')?.context, 'call-arg')
  assert.equal(facts.strings.find((item) => item.value === 'key')?.context, 'element-access')
})

test('facts：debugger 记进 calls、hasJsx 标记（裸文本/any/空 catch 已随委派删除）', () => {
  const facts = factsOf(
    `
export function C(props: any) {
  const a = props.value!
  try { go() } catch { /* 忽略 */ }
  debugger
  return <div>裸文本</div>
}
`,
    'src/c.tsx',
  )
  assert.ok(facts.calls.some((call) => call.callee === 'debugger'))
  assert.equal(facts.hasJsx, true)
})

test('facts：函数体量与组件判定', () => {
  const facts = factsOf(
    `
export function Widget() {
  return <div />
}
export function helper(n: number) {
  return n + 1
}
const arrow = () => 1
`,
    'src/f.tsx',
  )
  const widget = facts.functions.find((fn) => fn.name === 'Widget')
  const helper = facts.functions.find((fn) => fn.name === 'helper')
  assert.equal(widget?.isComponent, true)
  assert.equal(helper?.isComponent, false)
  assert.ok(facts.functions.some((fn) => fn.name === 'arrow'))
  assert.ok((facts.functions.find((fn) => fn.name === 'Widget')?.lines ?? 0) >= 3)
})

test('facts：解析失败要产出行号（fail-closed 判据）', () => {
  const facts = factsOf('export function broken( {\n  return\n')
  assert.ok(facts.parseErrors.length > 0)
  assert.ok(facts.parseErrors.every((error) => error.line >= 1))
})

test('事实模型：JSX 文本节点进 strings（context=jsx），纯空白跳过', async () => {
  const { extractFacts } = await import('../es/engine/facts.js')
  const rel = 'src/modules/crews/views/Page.tsx'
  const facts = extractFacts({
    file: `/tmp/${rel}`,
    rel,
    role: 'module:views',
    text: [
      'export default function Page(): unknown {',
      '  return (',
      '    <div>',
      '      <button title="保存">保存</button>',
      '      <span>No crews yet</span>',
      '    </div>',
      '  )',
      '}',
    ].join('\n'),
  })
  const jsx = facts.strings.filter((item) => item.context === 'jsx').map((item) => item.value)
  assert.deepEqual(jsx.sort(), ['No crews yet', '保存'], '只收非空白的 JSX 文本')
  assert.equal(facts.hasJsx, true)
})

test('R-128：带位置的事实都有列号（行 + 列都从 1 起，指向字面量开头）', () => {
  const facts = factsOf(`
export const a = 1
const label = 'hello'
run('arg')
`)
  const label = facts.strings.find((item) => item.value === 'hello')
  assert.ok(label, '字符串事实存在')
  assert.equal(label.line, 3)
  // 第 3 行：`const label = 'hello'` —— 引号在 15 列
  assert.equal(label.column, 15, '列号指向字面量开头（1 起）')
  const call = facts.calls.find((item) => item.callee === 'run')
  assert.ok(call)
  assert.equal(call.line, 4)
  assert.equal(call.column, 1, '调用在行首')
  assert.ok(
    facts.exports.every((item) => typeof item.column === 'number'),
    '导出事实也带上列号',
  )
})

test('注释采集：模板替换里的 /* 与正则结尾的 // 都不算注释（H14 曾据此把整份 .mjs 判成注释）', () => {
  const text = [
    'const A = `x @/modules/${unit}/* y`',
    'const B = /^@x\\//',
    'const C = 1 // 真注释',
  ].join('\n')
  const facts = factsOf(text, 'src/a.mjs')

  assert.deepEqual(
    facts.comments.map((item) => item.text),
    ['// 真注释'],
  )
})

test('注释采集：模板替换里和空块里的真注释照旧认', () => {
  const text = [
    'const T = `a${',
    '  // 替换里的注释',
    '  b',
    '}c`',
    'try { run() } catch { /* 空块里的注释 */ }',
  ].join('\n')
  const facts = factsOf(text, 'src/b.mjs')

  assert.deepEqual(
    facts.comments.map((item) => item.text),
    ['// 替换里的注释', '/* 空块里的注释 */'],
  )
})
