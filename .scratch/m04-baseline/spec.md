# M04 覆盖率棘轮：基线缺失时 fail-closed

Status: done

## 场景

宿主在 `metrics({ coverage: { ratchet: true, baselineFile: 'coverage/baseline.json' } })` 里声明了"覆盖率不许倒退"，
但基线文件不存在：可能忘了生成，也可能生成在 `.gitignore` 的 `coverage/` 下，CI 新克隆永远没有。
M04 现在直接 `return []`，门禁照常绿；覆盖率从 92% 掉到 60% 也没人拦。

这是 R-171 同一类问题：**配置声明了纪律，但纪律没有消费者**。声明没生效比没有声明更危险，
因为它会让人以为门禁在守。

## 需求

R-184：`ratchet: true` 且基线文件不存在时，M04 必须报错（fail-closed），不能静默跳过。

## 行为

1. `coverage.ratchet === true`、覆盖率产物可读、基线文件不存在 → 一条 M04 发现项：
   - file：配置里的 `baselineFile`（缺省 `arch.coverage.json`）
   - text：指出"覆盖率棘轮缺少基线"
   - hint：先跑 `arch-guard --update-coverage` 生成基线，并把它放在会提交的路径
2. `--update-coverage` 自己写基线的那一轮不报：第一次生成前不能让命令先红。
   `RuleContext` 增加 `updateCoverage?: boolean`，由 `run()` 传入。
3. 基线文件存在但解析失败 → 维持现有 M04 错误（"快照无法解析"）。
4. 覆盖率产物不可读 → 不在这里重复报（M06 已 fail-closed）。

## 验收

- `tests/metrics.test.mjs`：棘轮开启 + 基线缺失 → 1 条 M04；`updateCoverage: true` → 0 条；
  写入基线后 → 0 条。
- `tests/no-baseline.test.mjs`：CLI 不传 `--update-coverage` 时报告含 M04 "缺少基线"；
  传 `--update-coverage` 时写快照且不再报缺少基线（S11 违规照旧红）。
- 文档：USAGE 说明基线要放可提交路径；DESIGN 说明 M04 的 fail-closed 语义。
- 不新增规则、不改 `apiVersion` / 退出码语义。

## 落地

- `src/engine/types.ts`（RuleContext）
- `src/engine/run.ts`（传 updateCoverage）
- `src/packs/core/rules/metrics.ts`（M04）
- `tests/metrics.test.mjs`、`tests/no-baseline.test.mjs`
- `docs/USAGE.md`、`docs/DESIGN.md`、`CHANGELOG.md`
