/**
 * **声明必须有消费者**（R-171）：例外 / 建议豁免的 0 命中是配置腐烂，不是"提示"。
 *
 * 本工具面向 AI —— 非阻断的"可能可以删掉"不会有人处理；留着只会变成隐形的门禁关闭。
 * 实现放在单独模块里，让 `run.ts` / `advice.ts` 共用同一份报文口径（也避免 `runGuard` 超行数上限）。
 *
 * **过滤器的例外**（R-176）：`--only` / `--domain` / `--min-level` 把某条规则收窄掉时，
 * 它这次**没判**，它的例外当然 0 命中 —— 那不是配置腐烂，是"这次没让它看"。调用方把
 * `filteredRules` 传进来，这些规则的例外不参与断言（其余场景仍 fail-closed）。
 */

interface Declaration {
  /** 报文里点名的主体（`rule × glob` / `signal × glob`） */
  label: string
  reason: string
}

function assertConsumed(what: 'exceptions' | 'adviceAllow', stale: Declaration[]): void {
  if (stale.length === 0) return
  throw new Error(
    `${what} 有 ${stale.length} 条 0 命中（声明必须有消费者）：\n` +
      stale.map((entry) => `  · ${entry.label}（理由：${entry.reason}）`).join('\n') +
      '\n删掉它，或把 glob 修到真的命中 —— 留着只会变成隐形的门禁关闭。',
  )
}

export interface ExceptionsWithHitsOptions {
  /** 本次被 CLI 过滤器收窄掉的规则：它们的例外"这次没判"，不算 0 命中 */
  filteredRules?: ReadonlySet<string>
}

/** `exceptions`：每条声明必须至少摘掉一条发现项（过滤器收窄的规则除外）；返回带命中数的报告条目 */
export function exceptionsWithHits<T extends { rule: string; glob: string; reason: string }>(
  exceptions: readonly T[],
  hits: readonly number[],
  options: ExceptionsWithHitsOptions = {},
): (T & { hits: number })[] {
  const filtered = options.filteredRules ?? new Set<string>()
  assertConsumed(
    'exceptions',
    exceptions
      .map((entry, index) => ({ entry, hits: hits[index] ?? 0 }))
      .filter((item) => item.hits === 0 && !filtered.has(item.entry.rule))
      .map(({ entry }) => ({ label: `${entry.rule} × ${entry.glob}`, reason: entry.reason })),
  )
  return exceptions.map((entry, index) => ({ ...entry, hits: hits[index] ?? 0 }))
}

/** `adviceAllow`：每条豁免必须至少摘掉一条建议 */
export function assertAdviceAllowConsumed(
  allow: readonly { signal: string; glob: string; reason: string }[],
): void {
  assertConsumed(
    'adviceAllow',
    allow.map((entry) => ({ label: `${entry.signal} × ${entry.glob}`, reason: entry.reason })),
  )
}
