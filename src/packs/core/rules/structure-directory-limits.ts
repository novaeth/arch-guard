import { DEFAULT_MAX_ITEMS_PER_DIR } from '../../../engine/defaults.js'
import { isTestScaffold } from '../../../engine/rule-scope.js'
import { globToRegExp } from '../../../engine/util.js'
import type { DirectoryItemLimit, Finding, Rule } from '../../../engine/types.js'

import { finding, unitDirsOf } from './structure-util.js'

/**
 * 给 **AI** 看的处方：必须说清"该做什么"和"不该做什么"。
 *
 * 只写"拆"会把 AI 推去建 `utils/` 这类假分组（比不拆更糟）；只写"可豁免"会把红灯变成通过按钮。
 * 域 / 切片这类**组容器**的处方是调 S26 的组预算，不是把组拆成两层目录 —— 两种处方分开写。
 */
const S27_FIX_HINT =
  '按已有角色 / 域拆成子目录；不要为了过门禁新建 utils / common / misc。' +
  '数据 / 资源 / 规则注册表这类天生平铺的目录，用 structure.directoryItemLimits 的 dir / glob 给预算' +
  '（或用 overrides.exceptions 声明 S27 并写 reason）；子项是域 / 切片这类组时，先用 groupCountLimits 声明组预算（S26）。'

type BudgetSource = 'default' | 'role' | 'dir' | 'glob'

interface Budget {
  max: number
  foldersOnly: boolean
  source: BudgetSource
}

const SOURCE_LABEL: Record<BudgetSource, string> = {
  default: '默认上限',
  role: '角色预算',
  dir: '目录预算',
  glob: 'glob 预算',
}

/** 同一优先级里取更严的那个；`max` 平手时取 `foldersOnly: false`（计数更多的一侧） */
function stricter(a: Budget | null, b: Budget): Budget {
  if (a === null) return b
  if (b.max < a.max) return b
  if (b.max === a.max && a.foldersOnly && !b.foldersOnly) return b
  return a
}

/**
 * 判据（R-185）：**每个含产品记录的目录**，直属子项超过预算就报。
 *
 * 判定集合不再由角色表切出来：`dir/**` 角色声明的是一棵**子树**，只判子树根会让嵌套目录与容器全盲
 * （`src/packs/core/rules` 36 个文件而 `src/packs` 只有 1 个子项时，旧口径 0 命中）。现在按物理目录树判：
 * 角色根、嵌套目录、`src/modules` / `src/features` 这类容器一视同仁。
 *
 * 计数口径：直属产品文件 + 含产品文件的直属子目录；`foldersOnly` 只数子目录；
 * **测试脚手架与 `structure.generated` 不计**（与 S16 同口径）—— 它们不制造子目录、也不顶爆父目录。
 *
 * 预算是三层（R-185）：`dir`（精确目录）> `role`（角色单元目录）> `glob`（目录模式）> 默认；
 * 同一优先级取最严。`role` 只覆盖角色单元目录本身，不再覆盖整棵子树；要给子树放宽用 `glob`。
 *
 * 发现项是**目录级谓词**，标 `global` —— 否则 `--scope=changed` 会按锚点文件过滤掉它。
 */
export const directoryItemLimits: Rule = {
  id: 'S27',
  domain: 'structure',
  level: 'L3',
  severity: 'error',
  title: '目录子项数上限',
  hint: '一个目录里堆太多模块说明该分组了（shared/lib 是最常见的一个）；阈值在 structure.maxItemsPerDir / directoryItemLimits 里调',
  run: (ctx) => {
    if (ctx.records.length === 0) return []
    const generated = (ctx.config.structure.generated ?? []).map(globToRegExp)
    const counted = ctx.records.filter(
      (record) =>
        !isTestScaffold(record.rel, record) &&
        !generated.some((matcher) => matcher.test(record.rel)),
    )
    if (counted.length === 0) return []

    const defaultMax = ctx.config.structure.maxItemsPerDir ?? DEFAULT_MAX_ITEMS_PER_DIR
    const limits = ctx.config.structure.directoryItemLimits ?? []
    /** 实际目录 → 直属产品文件数 / 子目录 / 子树内字典序最小的锚点 */
    const filesOf = new Map<string, number>()
    const childDirsOf = new Map<string, Set<string>>()
    const anchorOf = new Map<string, string>()
    const dirs = new Set<string>()

    for (const record of counted) {
      const parts = record.rel.split('/')
      // 根目录下的文件没有可判的父目录（只与 srcRoot: '.' 有关）
      if (parts.length < 2) continue
      for (let depth = 1; depth < parts.length; depth += 1) {
        const dir = parts.slice(0, depth).join('/')
        dirs.add(dir)
        const anchor = anchorOf.get(dir)
        if (anchor === undefined || record.rel < anchor) anchorOf.set(dir, record.rel)
        if (depth > 1) {
          const parent = parts.slice(0, depth - 1).join('/')
          const children = childDirsOf.get(parent) ?? new Set<string>()
          children.add(dir)
          childDirsOf.set(parent, children)
        }
      }
      const parent = parts.slice(0, -1).join('/')
      filesOf.set(parent, (filesOf.get(parent) ?? 0) + 1)
    }

    /** 精确预算：目录 / 角色；同一目录里 `dir` 的优先级高于 `role` */
    const exact = new Map<string, { kind: 'dir' | 'role'; budget: Budget }[]>()
    const globs: { matcher: RegExp; budget: Budget }[] = []
    const addExact = (dir: string, kind: 'dir' | 'role', budget: Budget): void => {
      const list = exact.get(dir) ?? []
      list.push({ kind, budget })
      exact.set(dir, list)
    }
    const budgetOfLimit = (limit: DirectoryItemLimit, source: BudgetSource): Budget => ({
      max: limit.max,
      foldersOnly: limit.foldersOnly === true,
      source,
    })

    for (const limit of limits) {
      if ('role' in limit) {
        const records = ctx.records.filter((record) => record.role === limit.role)
        for (const dir of unitDirsOf(ctx.config.roles, limit.role, records)) {
          addExact(dir, 'role', budgetOfLimit(limit, 'role'))
        }
        continue
      }
      if ('dir' in limit) {
        addExact(limit.dir, 'dir', budgetOfLimit(limit, 'dir'))
        continue
      }
      globs.push({ matcher: globToRegExp(limit.glob), budget: budgetOfLimit(limit, 'glob') })
    }

    const budgetOf = (dir: string): Budget => {
      const exactList = exact.get(dir)
      if (exactList !== undefined && exactList.length > 0) {
        // `dir` 是最窄的物理地址：有它就压过同目录的 role 预算
        const topKind = exactList.some((item) => item.kind === 'dir') ? 'dir' : 'role'
        const tier = exactList.filter((item) => item.kind === topKind)
        const first = tier[0]
        if (first === undefined) return { max: defaultMax, foldersOnly: false, source: 'default' }
        return tier.reduce<Budget>((best, item) => stricter(best, item.budget), first.budget)
      }
      let globBudget: Budget | null = null
      for (const glob of globs) {
        if (!glob.matcher.test(dir)) continue
        globBudget = stricter(globBudget, glob.budget)
      }
      if (globBudget !== null) return globBudget
      return { max: defaultMax, foldersOnly: false, source: 'default' }
    }

    const out: Finding[] = []
    for (const dir of [...dirs].sort()) {
      const budget = budgetOf(dir)
      const files = filesOf.get(dir) ?? 0
      const subdirs = childDirsOf.get(dir)?.size ?? 0
      const width = budget.foldersOnly ? subdirs : files + subdirs
      if (width <= budget.max) continue
      const anchor = anchorOf.get(dir)
      if (anchor === undefined) continue
      const detail = budget.foldersOnly
        ? `${subdirs} 个一级子目录（只数子目录）`
        : `${files} 个文件 + ${subdirs} 个子目录`
      out.push(
        finding(
          'S27',
          anchor,
          1,
          `${dir} 有 ${width} 个一级子项（${detail}），超过上限 ${budget.max}（${SOURCE_LABEL[budget.source]}）：按用途分子目录，别让一个目录变成杂物间`,
          S27_FIX_HINT,
          true,
        ),
      )
    }
    return out
  },
}
