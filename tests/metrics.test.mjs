import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { aggregate, readCoverageReport } from '../es/engine/coverage.js'
import { coreRules } from '../es/index.js'

const ruleOf = (id) => {
  const rule = coreRules.find((item) => item.id === id)
  assert.ok(rule, `${id} 不存在`)
  return rule
}

/** 只填被测规则会读的字段 */
function context({
  coverage,
  report,
  error,
  changedFiles = null,
  headTimeMs = null,
  deps,
  root = '/tmp/metrics',
  updateCoverage = false,
} = {}) {
  return {
    config: {
      root,
      params: {},
      adapters: coverage ? { metrics: { facet: 'metrics', id: 'coverage', coverage } } : {},
    },
    updateCoverage,
    ...(report !== undefined || error !== undefined
      ? {
          metrics: {
            reportPath: 'coverage-summary.json',
            report: report ?? null,
            ...(error ? { error } : {}),
          },
        }
      : {}),
    git: { changedFiles, headTimeMs },
    ...(deps ? { deps } : {}),
  }
}

test('coverage：istanbul 摘要的绝对路径会换算成配置根相对路径', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-cov-'))
  try {
    const metric = (lines, branches, functions) => ({
      lines: { pct: lines },
      branches: { pct: branches },
      functions: { pct: functions },
      statements: { pct: lines },
    })
    writeFileSync(
      join(dir, 'coverage-summary.json'),
      JSON.stringify({
        total: metric(50, 50, 50),
        [`${dir}/src/a.ts`]: metric(100, 90, 80),
        '/outside/b.ts': metric(0, 0, 0),
      }),
    )
    const report = readCoverageReport(join(dir, 'coverage-summary.json'), dir)
    assert.equal(report.format, 'istanbul-json')
    assert.deepEqual(report.files.map((file) => file.rel).sort(), ['/outside/b.ts', 'src/a.ts'])
    assert.deepEqual(
      aggregate(report, (rel) => rel === 'src/a.ts'),
      {
        files: 1,
        lines: 100,
        branches: 90,
        functions: 80,
      },
    )
    assert.equal(
      aggregate(report, (rel) => rel.startsWith('src/none')),
      null,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('coverage：Node 覆盖率表格（带缩进的树）也能还原路径', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-cov2-'))
  try {
    writeFileSync(
      join(dir, 'coverage.txt'),
      [
        'file | line % | branch % | funcs % | uncovered lines',
        '-----|--------|----------|---------|----------------',
        'src |  |  |  | ',
        ' engine |  |  |  | ',
        '  report.js | 90.00 | 80.00 | 70.00 | 12-15',
        '  run.js | 95.00 | 85.00 | 99.00 | ',
        ' all files | 92.00 | 82.00 | 88.00 | ',
      ].join('\n'),
    )
    const report = readCoverageReport(join(dir, 'coverage.txt'), dir)
    assert.equal(report.format, 'node-table')
    assert.deepEqual(
      report.files.map((file) => [file.rel, file.lines]),
      [
        ['src/engine/report.js', 90],
        ['src/engine/run.js', 95],
      ],
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('M06：产物读不到就 fail-closed（错误信息写清怎么修）', () => {
  const findings = ruleOf('M06').run(
    context({ coverage: { report: 'coverage-summary.json' }, error: 'ENOENT' }),
  )
  assert.equal(findings.length, 1)
  assert.match(findings[0]?.text ?? '', /覆盖率产物读不到：ENOENT/)
  assert.match(findings[0]?.hint ?? '', /先跑覆盖率/)

  // 没配报告 → 规则安静
  assert.deepEqual(ruleOf('M06').run(context({})), [])
})

test('M06：产物比最近一次提交还旧也要报', () => {
  const report = { path: '/tmp/x/c.json', format: 'istanbul-json', mtimeMs: 1000, files: [] }
  const findings = ruleOf('M06').run(
    context({ coverage: { report: 'c.json' }, report, headTimeMs: 5000 }),
  )
  assert.equal(findings.length, 1)
  assert.match(findings[0]?.text ?? '', /还旧/)
  assert.deepEqual(
    ruleOf('M06').run(context({ coverage: { report: 'c.json' }, report, headTimeMs: 500 })),
    [],
    '比提交新就不报',
  )
})

test('M05：改动的源文件没被覆盖就点名，非源文件不管', () => {
  const report = {
    path: '/tmp/x/c.json',
    format: 'istanbul-json',
    mtimeMs: 1,
    files: [
      { rel: 'src/shared/lib/bad.ts', lines: 40, branches: 0, functions: 0, statements: 40 },
      { rel: 'src/shared/lib/zero.ts', lines: 0, branches: 0, functions: 0, statements: 0 },
    ],
  }
  const findings = ruleOf('M05').run(
    context({
      coverage: { report: 'c.json', mustCover: ['src/**'] },
      report,
      changedFiles: ['src/shared/lib/bad.ts', 'src/shared/lib/zero.ts', 'docs/a.md'],
    }),
  )
  assert.deepEqual(
    findings.map((item) => item.file),
    ['src/shared/lib/zero.ts'],
    '覆盖率 >0 的改动文件不报；docs 不在 mustCover 里',
  )
})

test('M02：配置的目录一个文件都没匹配时明确报出来（防配置写错）', () => {
  const report = { path: '/tmp/x/c.json', format: 'istanbul-json', mtimeMs: 1, files: [] }
  const findings = ruleOf('M02').run(
    context({ coverage: { report: 'c.json', perDirMin: { 'src/engine/**': 90 } }, report }),
  )
  assert.equal(findings.length, 1)
  assert.match(findings[0]?.text ?? '', /没有文件匹配/)
})

test('M08：该有测试的文件要么被测试 import，要么有同名配对测试', () => {
  const source = (rel) => ({
    rel,
    abs: `/tmp/${rel}`,
    role: 'shared:lib',
    layer: 1,
    domain: null,
    slot: 'lib',
    kind: 'ts',
  })
  const context = {
    config: {
      root: '/tmp/metrics',
      params: {},
      adapters: {
        metrics: {
          facet: 'metrics',
          id: 'coverage',
          tests: { requireTestsFor: ['src/engine/**'] },
        },
      },
    },
    records: [
      source('src/engine/covered.ts'),
      source('src/engine/pair.ts'),
      source('src/engine/naked.ts'),
      source('src/engine/ignored.tsx'),
      source('tests/covered.test.ts'),
      source('tests/pair.test.ts'),
    ],
    graph: { importers: new Map([['src/engine/covered.ts', new Set(['tests/covered.test.ts'])]]) },
    // 测试文件从完整文件集里找（测试常在契约扫描域之外，没有角色、不进 records）
    files: [
      'src/engine/covered.ts',
      'src/engine/pair.ts',
      'src/engine/naked.ts',
      'src/engine/ignored.tsx',
      'tests/covered.test.ts',
      'tests/pair.test.ts',
    ],
  }
  const findings = ruleOf('M08').run(context)
  assert.deepEqual(
    findings.map((item) => item.file),
    ['src/engine/naked.ts', 'src/engine/ignored.tsx'],
    '被 import 的不报、同名配对的不报；requireTestsFor 之外的不管',
  )
})

test('M09：check 链路没跑测试/覆盖率就报出来', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-chain-'))
  try {
    const write = (scripts) =>
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', scripts }))
    const context = {
      config: {
        root: dir,
        params: {},
        adapters: {
          metrics: {
            facet: 'metrics',
            id: 'coverage',
            checkChain: { script: 'check', require: ['test', 'coverage'] },
          },
        },
      },
    }
    write({ check: 'node tools/check.mjs' })
    const missing = ruleOf('M09').run(context)
    assert.equal(missing.length, 1)
    assert.match(missing[0]?.text ?? '', /缺少：test \/ coverage/)

    write({ check: 'run-s build test coverage guard' })
    assert.deepEqual(ruleOf('M09').run(context), [], '链路齐全就不报')

    write({ build: 'tsc' })
    assert.match(ruleOf('M09').run(context)[0]?.text ?? '', /没有 check 脚本/)

    // 没配 checkChain → 规则安静
    assert.deepEqual(ruleOf('M09').run({ config: { root: dir, params: {}, adapters: {} } }), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('M03：zeroAllow 支持 glob；没被放行的零覆盖文件照报（R-182）', () => {
  const report = {
    path: '/tmp/x/c.json',
    format: 'istanbul-json',
    mtimeMs: 1,
    files: [
      { rel: 'src/shared/ui/Button.tsx', lines: 0, branches: 0, functions: 0, statements: 0 },
      { rel: 'src/shared/lib/no.ts', lines: 0, branches: 0, functions: 0, statements: 0 },
    ],
  }
  const findings = ruleOf('M03').run(
    context({
      coverage: {
        report: 'c.json',
        zeroAllow: [{ file: 'src/shared/ui/**', reason: 'UI 由渲染与人工验收负责' }],
      },
      report,
    }),
  )
  assert.deepEqual(
    findings.map((item) => item.file),
    ['src/shared/lib/no.ts'],
    'glob 放行 UI；库里的零覆盖仍然要报',
  )
})

test('M09：vitest / jest 的 --coverage 与 c8 / nyc 同义（R-182）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-chain-vitest-'))
  try {
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ scripts: { check: 'vitest run --coverage' } }),
    )
    const context = {
      config: {
        root: dir,
        params: {},
        adapters: {
          metrics: {
            facet: 'metrics',
            id: 'coverage',
            checkChain: { script: 'check', require: ['test', 'coverage'] },
          },
        },
      },
    }
    assert.deepEqual(ruleOf('M09').run(context), [], 'vitest --coverage 真的在跑覆盖率')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('M02/M04 的聚合口径是「文件等权」，不是行加权（R-180）', () => {
  const report = {
    path: '/tmp/x/c.json',
    format: 'istanbul-json',
    mtimeMs: 1,
    files: [
      { rel: 'src/a.ts', lines: 100, branches: 100, functions: 100, statements: 100 },
      { rel: 'src/b.ts', lines: 0, branches: 0, functions: 0, statements: 0 },
    ],
  }
  assert.deepEqual(
    aggregate(report, () => true),
    { files: 2, lines: 50, branches: 50, functions: 50 },
    '两个文件各算一行：等权平均 50；行加权会因文件大小不同而变',
  )
})

test('M04：棘轮缺基线 fail-closed；--update-coverage 期间放行（R-184）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-ratchet-'))
  try {
    const report = {
      path: join(dir, 'coverage-summary.json'),
      format: 'istanbul-json',
      mtimeMs: 1,
      files: [{ rel: 'src/a.ts', lines: 90, branches: 80, functions: 85, statements: 90 }],
    }
    const base = context({
      root: dir,
      coverage: { ratchet: true, baselineFile: 'arch.coverage.json' },
      report,
    })
    const missing = ruleOf('M04').run(base)
    assert.equal(missing.length, 1, '开了棘轮却没有基线 → 必须报错，不能静默')
    assert.match(missing[0].text, /缺少基线/)
    assert.deepEqual(
      ruleOf('M04').run({ ...base, updateCoverage: true }),
      [],
      '--update-coverage 自己写基线的那一轮不报',
    )
    writeFileSync(
      join(dir, 'arch.coverage.json'),
      `${JSON.stringify({ lines: 80, branches: 70, functions: 75 })}\n`,
    )
    assert.deepEqual(ruleOf('M04').run(base), [], '基线存在且没有倒退 → 不报')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('M08：同名配对必须在附近 —— 跨目录同名不再算"有测试"（真实漏洞回归）', () => {
  // 真实形态：`examples/full` 四个域各有一份 `lib/mapper.ts` + `mapper.test.ts`，
  // 用全局 basename 配对时"删掉其中一个域的测试照样绿"。
  const source = (rel) => ({
    rel,
    abs: `/tmp/${rel}`,
    role: 'shared:lib',
    layer: 1,
    domain: null,
    slot: 'lib',
    kind: 'ts',
  })
  const context = {
    config: {
      root: '/tmp/metrics',
      params: {},
      adapters: {
        metrics: {
          facet: 'metrics',
          id: 'coverage',
          tests: { requireTestsFor: ['src/**/lib/mapper.ts'] },
        },
      },
    },
    records: [source('src/a/lib/mapper.ts'), source('src/b/lib/mapper.ts')],
    graph: { importers: new Map() },
    files: ['src/a/lib/mapper.ts', 'src/b/lib/mapper.ts', 'src/b/lib/mapper.test.ts'],
  }
  assert.deepEqual(
    ruleOf('M08')
      .run(context)
      .map((item) => item.file),
    ['src/a/lib/mapper.ts'],
    '只有 b 那份有同目录测试；a 那份不该被 b 的测试"顺带满足"',
  )
  // 顶层测试根里的同名文件仍然算配对（本仓布局：`src/engine/run.ts` ↔ `tests/run.test.mjs`）
  context.files.push('tests/mapper.test.ts')
  assert.deepEqual(ruleOf('M08').run(context), [], '顶层 tests/ 下的同名文件算配对')
})

test('M09：链路按脚本名解析 —— `self-test` 不再被当成跑过 `test`（真实漏洞回归）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-chain-'))
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      scripts: {
        // 曾经：`chain.includes('test')` 让 `self-test` 满足了"跑过 test"
        check: 'pnpm self-test && pnpm guard',
        'self-test': 'node es/cli.js --self-test',
      },
    }),
  )
  const context = {
    config: {
      root: dir,
      params: {},
      adapters: {
        metrics: {
          facet: 'metrics',
          id: 'coverage',
          // 运行时形状：`metrics()` 预设会把 `tests.checkChain` **摊平**到适配器顶层（读它的是 M09）
          checkChain: { script: 'check', require: ['test'] },
        },
      },
    },
  }
  assert.match(
    ruleOf('M09').run(context)[0]?.text ?? '',
    /缺少：test/,
    'self-test 不是 test —— 子串匹配会把没跑过的测试当成跑过',
  )
  // 真的写 `pnpm test` 就该过（一跳闭包：check → test）
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ scripts: { check: 'pnpm test && pnpm guard', test: 'node --test' } }),
  )
  assert.deepEqual(ruleOf('M09').run(context), [])
  rmSync(dir, { recursive: true, force: true })
})

test('R-147：Node 22 的 `# ` 前缀也能还原路径（旧实现只剥 `ℹ `）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-cov22-'))
  try {
    // 这一份是 Node 22.18.0 的真实形状（`engines` 的下限）：前缀是 `# `，目录行没有数字
    writeFileSync(
      join(dir, 'coverage.txt'),
      [
        '# -------------------------------------------------------------',
        '# file         | line % | branch % | funcs % | uncovered lines',
        '# -------------------------------------------------------------',
        '# src          |        |          |         | ',
        '#  engine      |        |          |         | ',
        '#   a.mjs      | 100.00 |    66.67 |  100.00 | ',
        '# tests        |        |          |         | ',
        '#  a.test.mjs  | 100.00 |   100.00 |  100.00 | ',
        '# -------------------------------------------------------------',
        '# all files    | 100.00 |    80.00 |  100.00 | ',
      ].join('\n'),
    )
    const report = readCoverageReport(join(dir, 'coverage.txt'), dir)
    assert.equal(report.format, 'node-table')
    assert.deepEqual(
      report.files.map((file) => file.rel),
      ['src/engine/a.mjs', 'tests/a.test.mjs'],
      'Node 22 的前缀不能进路径',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('R-147：文件行不再按扩展名白名单判（.mts/.cts/.svelte 一个不丢、路径不被污染）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-cov-ext-'))
  try {
    writeFileSync(
      join(dir, 'coverage.txt'),
      [
        'file | line % | branch % | funcs % | uncovered lines',
        '-----|--------|----------|---------|----------------',
        'src |  |  |  | ',
        ' a.mts | 100.00 | 66.67 | 100.00 | ',
        ' b.cts | 90.00 | 80.00 | 70.00 | ',
        ' c.tsx | 80.00 | 70.00 | 60.00 | 12-15',
        ' d.svelte | 70.00 | 60.00 | 50.00 | ',
        ' e.vue | 60.00 | 50.00 | 40.00 | ',
        ' all files | 80.00 | 65.00 | 64.00 | ',
      ].join('\n'),
    )
    const report = readCoverageReport(join(dir, 'coverage.txt'), dir)
    assert.deepEqual(
      report.files.map((file) => [file.rel, file.lines]),
      [
        ['src/a.mts', 100],
        ['src/b.cts', 90],
        ['src/c.tsx', 80],
        ['src/d.svelte', 70],
        ['src/e.vue', 60],
      ],
      '旧实现会把 a.mts 当目录压栈：它自己消失，b.cts 还污染后面两行',
    )
    assert.equal(
      report.files.some((file) => file.rel.includes('all files')),
      false,
      '汇总行不是文件',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('R-152：istanbul 的**原始**格式（coverage-final.json）不能再被当成摘要算成 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-cov-raw-'))
  try {
    writeFileSync(
      join(dir, 'coverage-final.json'),
      JSON.stringify({
        '/p/src/a.ts': {
          path: '/p/src/a.ts',
          statementMap: {},
          s: {},
          fnMap: {},
          f: {},
          branchMap: {},
          b: {},
        },
      }),
    )
    assert.throws(
      () => readCoverageReport(join(dir, 'coverage-final.json'), dir),
      (error) => {
        assert.match(error.message, /原始.*格式/, '要说清这是原始格式')
        assert.match(error.message, /json-summary/, '要给出改用什么报告的修法')
        return true
      },
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('R-152：指错文件一律报错，不再静默给空集 / 幻影文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-cov-wrong-'))
  try {
    const cases = {
      // 以前：把 name / version 当成三个"文件"，四指标全 0
      'pkg.json': JSON.stringify({ name: 'x', version: '1.0.0' }),
      // 以前：files: [] —— 看起来像"没有文件"，其实是"读不懂"
      'empty.json': JSON.stringify({}),
      'arr.json': JSON.stringify([]),
      'readme.txt': '# 这不是覆盖率\n随便写点东西\n',
    }
    for (const [name, body] of Object.entries(cases)) {
      writeFileSync(join(dir, name), body)
      assert.throws(
        () => readCoverageReport(join(dir, name), dir),
        /不是覆盖率/,
        `${name} 必须报错`,
      )
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('R-152：这条错误由 M06 呈现（fail-closed、带修法）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ag-cov-m06-'))
  try {
    writeFileSync(
      join(dir, 'coverage-final.json'),
      JSON.stringify({ '/p/a.ts': { statementMap: {}, s: {} } }),
    )
    let message = ''
    try {
      readCoverageReport(join(dir, 'coverage-final.json'), dir)
    } catch (error) {
      message = error.message
    }
    assert.notEqual(message, '', '原始格式必须抛错')
    const findings = ruleOf('M06').run(
      context({ coverage: { report: 'coverage-final.json' }, error: message }),
    )
    assert.equal(findings.length, 1)
    assert.match(findings[0].text, /覆盖率产物读不到/)
    assert.match(findings[0].text, /json-summary/, '修法要跟着错误一起到报告里')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
