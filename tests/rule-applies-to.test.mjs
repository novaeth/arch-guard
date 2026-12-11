import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

import { builtinSourceForms, coreRules, runGuard } from '../es/index.js'

/**
 * 规则级 `appliesTo`：**测试脚手架不是产品代码纪律的对象**。
 *
 * 判据本体由夹具覆盖（`__fixtures__/rules` 里 60 行的 `__tests__/big.test.ts`、
 * `__fixtures__/deps` 里读 `process.argv` 的 `__tests__/argv-helper.ts`）；这里钉两件事：
 * ① 这两条规则确实声明了 `appliesTo: 'product'`（别在后续重构里把声明丢掉）；
 * ② 引擎真的跳过测试脚手架，而同一条规则在产品代码上的判定**不受影响**。
 */

const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url))
const ruleOf = (id) => {
  const rule = coreRules.find((entry) => entry.id === id)
  assert.ok(rule, `规则 ${id} 不存在`)
  return rule
}

test('appliesTo：S16 / P06 声明为 product，且测试脚手架不再产生发现项', async () => {
  assert.equal(ruleOf('S16').appliesTo, 'product')
  assert.equal(ruleOf('P06').appliesTo, 'product')

  const rulesFixture = await runGuard({
    cwd: join(PACKAGE_ROOT, '__fixtures__/rules'),
    ruleSet: coreRules,
    sourceForms: builtinSourceForms,
    quiet: true,
  })
  assert.equal(
    rulesFixture.all.some(
      (finding) => finding.rule === 'S16' && finding.file.includes('__tests__'),
    ),
    false,
    '测试脚手架超过体积阈值不该报 S16',
  )
  const bigFinding = rulesFixture.all.find(
    (finding) => finding.rule === 'S16' && finding.file.endsWith('big.ts'),
  )
  assert.ok(bigFinding, '产品代码超过体积阈值仍然要报')
  assert.match(bigFinding.text, /文件代码 \d+ 行/, '文案要写明量的是代码行（R-164）')
  assert.equal(
    rulesFixture.all.some(
      (finding) => finding.rule === 'S16' && finding.file.endsWith('commented.ts'),
    ),
    false,
    '空行与整行注释不算体积：原始行超阈值、代码行不超时不该报 S16',
  )

  const depsFixture = await runGuard({
    cwd: join(PACKAGE_ROOT, '__fixtures__/deps'),
    ruleSet: coreRules,
    sourceForms: builtinSourceForms,
    quiet: true,
  })
  assert.equal(
    depsFixture.all.some((finding) => finding.rule === 'P06' && finding.file.includes('__tests__')),
    false,
    '测试夹具里的 argv 指纹不该报 P06',
  )
  assert.ok(
    depsFixture.all.some((finding) => finding.rule === 'P06'),
    '产品代码里的手搓 argv 仍然要报 P06',
  )
})

test('S19：entry 公开面不判导出宽度，非入口照判；组件数仍判（R-183）', () => {
  const values = Array.from({ length: 7 }, (_, index) => ({
    name: `v${index}`,
    declared: true,
    typeOnly: false,
  }))
  const components = Array.from({ length: 4 }, (_, index) => ({
    name: `C${index}`,
    isComponent: true,
    lines: 1,
  }))
  const record = (rel, entry = false) => ({
    rel,
    kind: 'ts',
    entry,
    pageLike: false,
    slot: 'lib',
    role: 'shared:lib',
    layer: 1,
  })
  const entry = 'src/modules/demo/routes.tsx'
  const wide = 'src/shared/lib/many.ts'
  const multi = 'src/shared/components/ui/Multi.tsx'
  const findings = ruleOf('S19').run({
    config: { thresholds: { exportsPerFile: 6, componentsPerFile: 3 } },
    records: [record(entry, true), record(wide), record(multi)],
    facts: new Map([
      [entry, { exports: values, functions: [], codeLineCount: 1 }],
      [wide, { exports: values, functions: [], codeLineCount: 1 }],
      [multi, { exports: [], functions: components, codeLineCount: 1 }],
    ]),
  })
  assert.deepEqual(
    findings.map((item) => item.file),
    [wide, multi],
    'entry 的宽度放行；非入口的宽度与组件数照判',
  )
  assert.match(findings[0]?.text ?? '', /导出值 7 个/)
  assert.match(findings[1]?.text ?? '', /单文件组件 4 个/)
})

test('S16：structure.generated 命中的生成物不判体积（R-181）', () => {
  const record = (rel) => ({
    rel,
    kind: 'ts',
    entry: false,
    pageLike: false,
    slot: 'lib',
    role: 'shared:lib',
    layer: 1,
  })
  const generated = 'src/shared/api/errorCodes.generated.ts'
  const hand = 'src/shared/lib/big.ts'
  const findings = ruleOf('S16').run({
    config: {
      thresholds: { fileLines: 10, viewLines: 10, functionLines: 10 },
      structure: { generated: ['src/shared/api/*.generated.ts'] },
    },
    records: [record(generated), record(hand)],
    facts: new Map([
      [generated, { codeLineCount: 999, functions: [] }],
      [hand, { codeLineCount: 999, functions: [] }],
    ]),
  })
  assert.deepEqual(
    findings.map((item) => item.file),
    [hand],
    '生成物由生成器负责形状；手写文件照判',
  )
})
