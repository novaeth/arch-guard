# arch-guard 设计文档

> **本文写「应该是什么、为什么」，不写「现在到哪了」。**
> 进度、状态、Roadmap 属于 `README.md` 与 `CHANGELOG.md` —— 混进来就会 sediment：没人敢删、也没人读得完。

读者：维护本体的工程师。

| 你要找什么                           | 去哪                                                            |
| ------------------------------------ | --------------------------------------------------------------- |
| 规范（判据 / 目录契约 / 适配器协议） | [`PARADIGM.md`](../PARADIGM.md)                                 |
| 领域词汇                             | [`CONTEXT.md`](../CONTEXT.md)                                   |
| 为什么这么设计                       | [`docs/adr/`](./adr/)                                           |
| 现在实现到哪                         | [`README.md`](../README.md) + [`CHANGELOG.md`](../CHANGELOG.md) |
| 某个特性的规格                       | `.scratch/<feature-slug>/spec.md`                               |
| 不装本门禁用什么 / 竞品盘点          | [`ALTERNATIVES.md`](./ALTERNATIVES.md)                          |

文中路径都是**本仓库根相对路径**（本体源码在 `src/`，见 §6.2）；`arch.config.mjs` 属于宿主项目。

**本文件只写「怎么实现」与「还没做什么」。** 遇到过时章节：原 §2/§3/§4 已迁到 `PARADIGM.md`（避免两处真相），§7.5 同理；原 §8/§9/§10/§11/§13/§15（交付物清单 /一个真实宿主落地 / 分期 / 验收 / 待拍板 / 归属与抽取）已删除——它们要么属于状态（README + CHANGELOG + CI），要么已被"独立仓库 + P1–P4 自检"这个事实取代。

## 0. 摘要

把架构从「文档里的原则」变成**可判定的不变量**：一套编译期门禁，覆盖 **结构 / 设计系统 / 文案 / 依赖 / 反退化** 五个域，约束 agent 写代码的质量。

形态是三层分离：

| 层       | 内容                                                    | 与宿主的关系                   |
| -------- | ------------------------------------------------------- | ------------------------------ |
| 通用范式 | 三条公理 + 10 个检测原语（分类词汇）+ 4 张表 + 豁免通道 | 写在 `PARADIGM.md`，整篇可搬   |
| 通用引擎 | `src/`，解析 / 建图 / 规则 / 报告                       | **零项目字面量**（P2/P3 自检） |
| 项目实例 | `arch.config.mjs`（填表）+ `ARCHITECTURE.md`（说明）    | 每个仓库一份，约 60 行         |

> 宿主的 `ARCHITECTURE.md` 长什么样：见 [`docs/templates/ARCHITECTURE.md`](./templates/ARCHITECTURE.md)
> —— 抄过去改占位符即可，带 `arch-guard:begin` 的块由 `--render-docs` 生成、`--check-docs` 校验。

> **本体自身**的架构（分层 / 数据流 / 模块职责 / 边界 / 扩展点）见 [`ARCHITECTURE.md`](./ARCHITECTURE.md) ——
> 那是它唯一的家；本文只讲规则、判定与协议。

**红线只落在可判定等级 L1–L3**；L5 语义判断一律不写进红线，只列在「门禁管不到」清单里，保证零误报。

---

## 1. 定位与不在范围内

### 1.1 分工

| 工具                     | 管什么                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| oxlint / eslint          | 语法正确性、Hooks 规则、React 约定                                                             |
| tsc                      | 类型正确性                                                                                     |
| **arch-guard（本方案）** | **分层与边界、唯一出处、状态纪律、结构与命名、反退化、设计系统与魔法数字、文案契约、依赖选型** |
| 人 / review              | 域划分是否合理、抽象是否重复、命名是否恰当、该不该拆                                           |

`scripts/check-theme.mjs`（`lint:theme`）的能力**已全部并入 design / copy 域**（D01–D11 + D10b + C01–C03 + C06）。

**退役条件（两条都满足才删脚本）**：① `@arch-guard/core` 发布含 D/C 域的版本（≥ 0.2.0）；
② 宿主的 `pnpm lint` 链路里接上 `lint:arch`。在满足之前保留旧脚本 —— 先删等于把主题与文案覆盖
整个断掉（这两块刚由 D/C 域接管，还没进宿主的 lint 链路）。

迁移完成时的验收口径：**同一宿主上 D 域与旧守卫结论一致、C03 与旧守卫的 i18n 一致检查一致**。
一个真实宿主上已按此口径验收：D 域 0 条、C03 0 条，与旧守卫「✔ 通过」等价。

### 1.2 非目标

- 不做 L5 语义判断（清单见 §5.6）。
- v1 不做自动修复（`--fix` 只留给未来确定性极高的少数规则）。
- **运行时依赖只有显式登记的少数几个**：引擎自己的解析依赖 `typescript`（peer，宿主本来就有），CLI 参数解析用
  `commander`。这不是"零依赖洁癖"，而是一道**审查门** —— 门禁要读宿主的全量源码并跑在 CI 里，新依赖必须有人看过、
  且不能把宿主拖进版本冲突。名单在 `src/engine/portability.ts` 的 `ALLOWED_BARE_IMPORTS`，由 `--self-check-portability`（P1）强制；
  加依赖要同时改那份名单与 `package.json`，并在 CHANGELOG 写明理由。**不引入任何运行时依赖**是早期口径，已按此更新。
- 不替代 CI/发布流程，只产出「过/不过 + 逐条修法」。

> 需求层面的「明确不做」登记在 [`REQUIREMENTS.md`](../REQUIREMENTS.md) 第七节 —— 这里只列**本体的**非目标，别在两处各写一份。

---

## 2. 门禁的可判定性模型

**规范在 [`PARADIGM.md`](../PARADIGM.md) §2（判定等级 L1–L5）。** 本文不再重复——重复的规范会变成两处真相。

## 3. 通用范式

**规范在 [`PARADIGM.md`](../PARADIGM.md) §1（三条公理）、§3（十个检测原语 = 分类词汇）、§5（五条设计律）、§4（四张表）。** 本文不再重复。

## 4. 目录契约（范式约定的项目结构）

**规范在 [`PARADIGM.md`](../PARADIGM.md) §6（三根拓扑 / 线性层序 / 槽位判定键 / 唯一落点 / 命名契约）。** 本文不再重复。

本仓库自己的角色表实现见 `src/presets/canonical.ts`（应用）与 `src/presets/library.ts`（库）。

## 4.9 委派清单（与 lint 生态不交叉）

判定标准：**纯语法/纯图属性、且不需要项目专有数据的约束，一律委派**；只有需要「角色表 / 适配器 /
能力表」这类项目数据的约束才由本工具实现。

> **委派不等于有人在管**：宿主没装 / 没配 / 没跑，那一类就是零覆盖。逐条的"开启可能性"评估与
> "哪几条建议收回本体"见 [`DELEGATION-REVIEW.md`](./DELEGATION-REVIEW.md)；**"跑没跑"本工具不判**（原计划的 R-51 已判不做：委派 = 覆盖责任交给宿主）。

| 已委派的约束                                                                          | 原规则            | 交给谁                                                                                                                               |
| ------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `any` / 非空断言 / ts 注释逃生舱                                                      | H01               | `@typescript-eslint/no-explicit-any` · `no-non-null-assertion` · `ban-ts-comment`                                                    |
| console / debugger / alert                                                            | H03               | `no-console` · `no-debugger` · `no-alert`（oxlint 内置）                                                                             |
| 未完成标记（TODO 等）                                                                 | H04               | `no-warning-comments`                                                                                                                |
| 空 catch / 空块                                                                       | H05               | `no-empty`                                                                                                                           |
| 假异步、`Math.random`、硬编码地址、假数据字面量                                       | H07–H09           | `no-restricted-syntax` / `no-restricted-properties` 选择器                                                                           |
| 抑制注释（`eslint-disable` / `oxlint-disable` / `@ts-ignore`）                        | H02               | **未实现、也委派不出去**：eslint 默认不禁止 disable 注释（要装 `eslint-comments` 之类插件）。见 REQUIREMENTS 第七节（原 R-70，已撤） |
| 文件行数 / 函数行数                                                                   | S16               | `max-lines` · `max-lines-per-function`                                                                                               |
| ~~相对越级 `../`~~（**0.4.0 收回本体**：S43，声明才判）                               | ~~S10~~           | —                                                                                                                                    |
| 依赖环                                                                                | S08               | `import/no-cycle` · dependency-cruiser `no-circular`                                                                                 |
| 导入路径解析不到                                                                      | S33（**已移除**） | `import/no-unresolved`（见 §5 的说明：本体原先自己实现，0.4.0 交回生态）                                                             |     |
| 孤儿文件                                                                              | S15（部分）       | dependency-cruiser `no-orphans`                                                                                                      |
| ~~幽灵依赖 / 声明但未使用~~（**已于 0.4.0 收回本体**：P03 error / P08 warn，见 §5.4） | P03 · P08         | —                                                                                                                                    |
| 颜色字面量只在色板                                                                    | D01               | stylelint `color-no-hex` + `overrides`                                                                                               |
| `!important`                                                                          | D09               | stylelint `declaration-no-important`                                                                                                 |
| 长度 / z-index / 时长白名单                                                           | D12–D14           | stylelint `declaration-property-value-allowed-list`                                                                                  |
| JSX 裸文案                                                                            | C01               | `eslint-plugin-i18next` 的 `no-literal-string`（实测该插件**只有这一条规则**：不做键存在性与未使用键，所以 C02 / C06 留本体）        |

**代价（必须知道）**：委派之后，**宿主没有对应工具就等于失去这层覆盖**。所以接入清单里要一起做：
装 eslint（含 typescript-eslint）、stylelint、knip，并在 `pnpm lint` 链路里跑起来。
本工具只保证「架构与契约」那一半。

## 5. 规则清单

规则 ID：`S` 结构 / `D` 设计系统 / `C` 文案 / `P` 依赖 / `H` 反退化。
等级 = 判定等级；级别 = error / warn。

> 本表是**完整设计**（含未实现项）。**已实现并带夹具的 90 条**（以 `arch-guard --stats` / `coreRules` 为准）：
> `S00–S06`、`S08`、`S09`、`S11–S32`、`S34–S42`、`C02–C07`、`D03–D08`、`D10`、`D10b`、`D11`、`D16`、`D17`、`D21`、`D22`、`D23`、`H06`、`H12`、`P01`–`P08`、`P11`、`P12`、`M02–M09`。
> `S10`（相对越级）等已按 §4.9 **委派**给 eslint / dependency-cruiser / knip，不在本体实现；
> `H01–H05`、`C01`、`D01/D02/D09/D12–D15/D18` 同理。**P03 / P08 原委派给 knip · depcheck，0.4.0 已收回本体**（配置成本高而事实现成）。
> **组维度与入口在应用范式下同样可用**：`canonical()` 的七个域槽位都声明了 `group: 'domain'`，
> 且 `routes.tsx` 标了 `entry: true`（域的公开面入口）——
> 所以 S22 / S23 / S26 / S28 / S32 这些"按组判定"的规则，声明 `dimension: 'domain'` 后
> 在三根范式里也真的在跑（此前它们只认 FSD 的 `slice`，在应用范式下集体沉默）。
> **依赖环（S08）留在本体**：`graph.cycles` 本来就算好了，委派出去只会让不装 dc 的宿主失去覆盖。
> **未解析导入（S33）已移除**（0.4.0）：`import/no-unresolved` 是更成熟的等价物、宿主本来就有 eslint，
> 而"路径写错"本质是编辑器与编译器就能说的错，不该占目录契约的一条红线（引擎事实 `graph.unresolved` 保留，图要用）。

### 5.1 结构与边界（S）

| ID  | 红线                                                                                                                                                                                                                        | 判据             | 等级  | 级别                                                                                                         |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ----- | ------------------------------------------------------------------------------------------------------------ |
| S01 | `src` 下只许 `app/` `modules/` `shared/` + `*.d.ts`；每层子项在角色表内                                                                                                                                                     | 目录白名单       | L1    | error                                                                                                        |
| S02 | 目录深度 ≤3（相对 `src`）；域槽位内禁再嵌套                                                                                                                                                                                 | 路径             | L1    | error                                                                                                        |
| S03 | 文件必须落在某个槽位（域根只许**公开面入口**，默认 `routes.{ts,tsx}`，见 §7.2(2.1)）；词汇里的入口若**没命中任何角色**，报"角色表没跟上"                                                                                    | 路径             | L1    | error                                                                                                        |
| S04 | 域内 import 只许 `./`、`@/modules/<自己>`、`@/shared`、第三方                                                                                                                                                               | import 前缀      | L3    | error                                                                                                        |
| S05 | 域外只许 `import '@/modules/<域>/routes'`（入口名由 `router.routeFiles` 声明）                                                                                                                                              | 图               | L3    | error                                                                                                        |
| S06 | `views/` 对域外私有                                                                                                                                                                                                         | 图               | L3    | error                                                                                                        |
| S08 | 全图无环                                                                                                                                                                                                                    | 图 DFS           | L3    | error                                                                                                        |
| S09 | `app/layouts` 不得 import `modules/**`                                                                                                                                                                                      | 图               | L3    | error                                                                                                        |
| S10 | 禁相对越级 `../`                                                                                                                                                                                                            | import 前缀      | L2    | error                                                                                                        |
| S11 | 禁 barrel / `export *`                                                                                                                                                                                                      | AST              | L2    | error                                                                                                        |
| S12 | 命名契约（目录/文件/导出名，§4.7）                                                                                                                                                                                          | 路径 + AST       | L1+L2 | error                                                                                                        |
| S13 | 导出形态契约（§4.5）                                                                                                                                                                                                        | AST              | L2    | error                                                                                                        |
| S14 | 有 `views/` 必须有域入口（默认 `routes.{ts,tsx}`，由方案面声明）                                                                                                                                                            | 路径             | L1    | error                                                                                                        |
| S15 | 无孤儿文件；域**入口**必被 `app/router` 聚合；每个 view 必被本域入口引用（入口按方案面词汇认，见 §7.2(2.1.1)）                                                                                                              | 可达性           | L3    | error                                                                                                        |
| S16 | 体积：文件 ≤500（默认，可配）/ 单组件函数 ≤150                                                                                                                                                                              | AST 计数         | L2    | error                                                                                                        |
| S19 | **宽度**：单文件导出值 ≤6 / 单文件组件数 ≤3（不含类型导出）。**仅应用范式** —— 库的入口就是公开面，导出几十个符号是对的形态                                                                                                 | AST 计数         | L2    | error                                                                                                        |
| S17 | 同一导出名在两处定义（防复制粘贴实现）                                                                                                                                                                                      | AST              | L2    | warn                                                                                                         |
| S18 | `shared` 里的项只被一个域使用 → 应下沉域内                                                                                                                                                                                  | 图入度来源       | L3    | warn                                                                                                         |
| S20 | **框架包必须覆盖项目的源码形态**：出现当前 pack 量不了的源码（如 react pack 遇到 `.vue`）即报                                                                                                                               | 扩展名分派       | L1    | error                                                                                                        |
| S21 | **分层单向（通用）**：只许依赖层号 ≤ 自己的文件。应用范式（`canonical()`）与库/FSD 都靠它 —— 一套机制管到底；也补上了原先没人管的 `shared → modules`、`modules → app` 向上依赖                                              | 依赖图           | L3    | error                                                                                                        |
| S22 | **组隔离**：同组维度、同层、不同组之间不许互相引用（`structure.isolate` 声明了才判）                                                                                                                                        | 依赖图           | L3    | error                                                                                                        |
| S23 | **公开面**：组必须有入口（角色描述符 `entry: true`），且组外不许直接引用组内非入口文件（`structure.publicApi` 声明了才判）                                                                                                  | 依赖图           | L3    | error                                                                                                        |
| S24 | **契约扫描域不得为空**：`include` 非空却一个源码文件都没匹配到 → 报错（0 个文件 → 通过 是假绿；`include` 为空 = 不限扫描域，不判）                                                                                          | 扫描结果计数     | L1    | error                                                                                                        |
| S08 | **依赖环**：图里的环（`graph.cycles`）。只看**至少含一个契约内文件**的环；一条环报一次，锚在环内字典序最小的文件上                                                                                                          | 图 DFS           | L3    | error                                                                                                        |
| S25 | **片段内不许出现保留名目录**：角色目录内部任何嵌套子目录，基名命中 `structure.reservedNames` 即报（`shared/lib/ui/` 会让人分不清层级）                                                                                      | 路径             | L1    | error                                                                                                        |
| S26 | **组数量上限**：同一层、同一父桶内不同的组超过 `structure.groupCountLimits.max`（阈值由宿主声明，预设给 20）                                                                                                                | 路径 + 角色      | L3    | error                                                                                                        |
| S27 | **目录子项数上限**：角色目录的一级子项超过 `structure.directoryItemLimits.max`（`foldersOnly` 只数子目录）                                                                                                                  | 路径             | L3    | error                                                                                                        |
| S28 | **组的外部引用下限**：跨层引用组数 < `min` 即报（0 个 = 死切片）；`exceptLayers` 整层跳过、`singleFromLayers` 放过「只被装配层引用」                                                                                        | 依赖图           | L3    | error **只数跨层引用** → canonical 的域同在第 10 层，这条在应用范式下天然无事可判（为 FSD 那种跨层切片准备） |
| S29 | **组名与其它单元重名**：组名或组路径段命中 `structure.nameCollisions` 的词汇（词汇只收真实存在的角色目录）                                                                                                                  | 路径 + 角色      | L1    | error                                                                                                        |
| S30 | **组名里的重复词**：同一桶内 > 2 个组名都含同一个词（`crews-page` / `order-page` / `user-page`）                                                                                                                            | 路径             | L1    | error                                                                                                        |
| S31 | **组名单复数一致性**：同一层内单数与复数混用；词形判据来自 `src/data/plural-forms.ts`（pluralize），机械可判定                                                                                                              | 路径 + 数据表    | L1    | error                                                                                                        |
| S32 | **导入局部性**：同组内必须相对导入、跨组必须非相对（`structure.importLocality` 声明了才判，与社区 linter 一样默认关）                                                                                                       | import 前缀 + 图 | L2    | error                                                                                                        |
| S34 | **文件级入/出度上限**：命中声明角色的文件，项目内入度 / 出度超过 `structure.degreeLimits` 即报（组粒度看不见的「神模块 / 改一处动全身」）                                                                                   | 解析 + 图        | L3    | error                                                                                                        |
| S39 | **组耦合上限**：声明维度的组 fan-in（被多少个其它组依赖）/ fan-out（依赖了多少个其它组）超过 `structure.couplingLimits` 即报 —— S34 找神模块，这条找「上帝域 / 什么都碰的域」                                               | 图 + 声明        | L2    | error                                                                                                        |
| S40 | **迁移中的目录只出不进**：`structure.migrating` 命中的路径，外面引用它们即报（它们自己引用别处是目的）—— 让"待清理"不会变成"事实核心"                                                                                       | 解析 + 声明      | L2    | error                                                                                                        |
| S41 | **状态单元只在声明的落点**：导出名命中 `structure.clientState[].naming`（如 `use*Store`）的文件必须在 `in` 里 —— 只比命名与路径，不猜"这是不是状态"                                                                         | 导出 + 路径      | L2    | error                                                                                                        |
| S42 | **跳转守卫只在声明的落点**：字符串实参 / JSX `to` 命中 `structure.authRedirects.loginPaths` 的"跳登录"动作只许在守卫落点 —— 不数"重复了几遍"                                                                                | 调用 + 文案事实  | L2    | error                                                                                                        |
| S43 | **禁相对越级**：`../` 向上爬的层数超过 `structure.maxRelativeUp.max` 即报（不声明不判）—— 与 S32 互补：S32 管"跨组别用相对"，这条管"同组内也别爬太深"                                                                       | 路径             | L1    | error                                                                                                        |
| S35 | **组必须有片段**：只有公开面入口、没有任何非入口文件的组是空壳（`structure.segmentedGroups` 声明了才判）。**编号说明**：S24 是「契约扫描域不得为空」，本规则排在其后                                                        | 路径 + 角色      | L3    | error                                                                                                        |
| S36 | **取数只在声明的落点**：`useQuery` / `fetch` 这类取数调用只许出现在 `dataLayer({ fetchIn })` 声明的目录里（页面里直接取数、域里直连后端都报；测试文件豁免）                                                                 | 调用 + glob 落点 | L2    | error（声明落点才判）                                                                                        |
| S37 | **页面必须动态 import**：域入口对 `views/` 的 import 必须是 `lazy: () => import(...)`（静态 import 会让所有页面随主包下载）；`canonical({ lazyViews: true })` 声明才判                                                      | AST import       | L2    | error（声明才判）                                                                                            |
| S38 | **调用只在声明的落点**：按 `callSites([{ name, apis, in }])` 声明的组判 —— **副作用**（埋点/上报 SDK、本地存储）与**配置对象**（`new QueryClient()` / `createTheme()`）出现在落点外就报（对象方法按前缀匹配；测试文件豁免） | 调用 + glob 落点 | L2    | error（声明才判）                                                                                            |

### 5.2 设计系统与魔法数字（D）

| ID   | 红线                                                                                                                                                                                   | 判据                 | 等级                                       | 级别                                                                      |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| D01  | 颜色字面量只在 `tokens/palette.css`                                                                                                                                                    | AST + CSS            | L2                                         | error **0.4.0 收回本体**（原先委派 stylelint `color-no-hex` + overrides） |
| D02  | palette 只放 `--sh-static-*`                                                                                                                                                           | CSS                  | L2                                         | error                                                                     |
| D03  | 同一色值只写一次                                                                                                                                                                       | CSS                  | L2                                         | error                                                                     |
| D04  | 令牌引用闭合（无悬空 `var()`）                                                                                                                                                         | 令牌图               | L3                                         | error                                                                     |
| D05  | 无死令牌                                                                                                                                                                               | 令牌图               | L3                                         | error                                                                     |
| D06  | 明暗两套令牌名一致                                                                                                                                                                     | CSS                  | L2                                         | error                                                                     |
| D07  | 对比度基线（正文 4.5 / 弱文字 3.0 / 主按钮 4.2 / 链接 4.0 / 状态与 Tooltip 4.5）                                                                                                       | `metric` 数值        | L2+数值                                    | error                                                                     |
| D08  | storage key 与 `index.html` 内联脚本一致                                                                                                                                               | twinDeclaration      | L1+L2                                      | error                                                                     |
| D09  | 禁 `!important`                                                                                                                                                                        | CSS/AST              | L2                                         | error **0.4.0 收回本体**（原先委派 stylelint `declaration-no-important`） |
| D10  | **组件库选择器只许在 vendor 目录**：适配表声明的选择器前缀与变量前缀（如 antd 的 `.ant-*` / `--ant-*`）只许出现在 `styles/vendor/**`                                                   | 适配表 + 路径 + CSS  | L1                                         | error                                                                     |
| D10b | **vendor 目录反向封闭**：`styles/vendor/**` 里只许出现适配表声明的选择器 / 变量前缀，禁业务类名                                                                                        | 适配表 + CSS         | L1                                         | error                                                                     |
| D11  | **无框架残留**：命中「已知组件库指纹」但不在本项目适配表内 → 报错；`.vue` / `@apply` / `dark:` 变体属通用禁用语法                                                                      | 指纹表 + 适配表      | L2                                         | error                                                                     |
| D12  | **魔法数字·长度**：间距/尺寸/圆角/字号/边框必须走刻度令牌                                                                                                                              | AST + CSS 属性上下文 | L2                                         | error **0.4.0 收回本体**（声明白名单才判）                                |
| D13  | **魔法数字·层级**：`z-index` 必须令牌                                                                                                                                                  | L2                   | error **0.4.0 收回本体**（声明白名单才判） |
| D14  | **魔法数字·时长**：动效时长必须令牌或常量                                                                                                                                              | L2                   | error **0.4.0 收回本体**（声明白名单才判） |
| D15  | 内联样式纪律：禁颜色属性、禁裸数字与 `px/rem/em`                                                                                                                                       | AST JSX              | L2                                         | error                                                                     |
| D16  | 自研样式只在组件样式文件（默认 `*.module.css`，形态由 `styles.modulePatterns` 声明）                                                                                                   | 路径                 | L1                                         | error                                                                     |
| D17  | CSS Module 双向契约（形态同上：`styles.X` 有定义 / 类被引用 / 组件样式文件被同名组件 import）                                                                                          | CSS ↔ AST            | L2                                         | error                                                                     |
| D18  | 组件样式只消费语义令牌（禁直接引 `--sh-static-*`）                                                                                                                                     | CSS                  | L2                                         | error                                                                     |
| D19  | 同一 `(属性, 数值)` 跨 ≥3 文件重复 → 提示提取令牌                                                                                                                                      | AST + CSS            | L2                                         | warn（默认关）                                                            |
| D20  | 请求策略与业务阈值数字必须有家（登记后生效）                                                                                                                                           | AST 上下文           | L2                                         | error（默认关）                                                           |
| D21  | **声明了设计系统就必须真有令牌文件**：加了 `designSystem()` 但 `paletteFile` / `tokenDir` 零匹配 → D 域这部分等于没跑                                                                  | 路径 + CSS 文件集    | L1                                         | warn                                                                      |
| D22  | **缓存键只有一个出处**：`{ queryKey: ['crews', id] }` 这类键字面量只许出现在 `dataLayer({ queryKeyFrom })` 声明的文件里（含数组内的字面量，靠 facts 的 `strings[].prop` 透传拿属性名） | AST 字面量 + 路径    | L2                                         | error（声明落点才判）                                                     |
| D23  | **路由路径只有一个出处**：`path` / `to` 属性与 `navigate()` 这类跳转调用的**绝对路径字面量**只许出现在 `router({ pathSource })` 声明的文件里                                           | AST 字面量 + 路径    | L2                                         | error（声明落点才判）                                                     |

**魔法数字语义域登记表**（D12–D14 / D20 的配置形态）：

| 语义域      | 触发形态                                                     | 唯一出处                             |
| ----------- | ------------------------------------------------------------ | ------------------------------------ |
| 间距 / 尺寸 | CSS 长度出现在 `padding/margin/gap/width/height/inset/top…`  | `--spacing` / `--size-*`             |
| 圆角        | `border-radius` 长度                                         | `--radius-*`                         |
| 字号 / 行高 | `font-size` / `line-height` 长度                             | `--text-*` / `--leading-*`           |
| 边框宽度    | `border: 1px` / `border-*-width`                             | `--border-width-*`（`1px` 例外可配） |
| 层级        | `z-index` / `zIndex`                                         | `--z-*`                              |
| 动效时长    | `transition/animation-duration`、JS `setTimeout/setInterval` | `--motion-*` / `shared/config`       |
| 内联尺寸    | JSX `style={{}}` 裸数字与 `'12px'`                           | 令牌或 CSS Module                    |
| 请求策略    | `staleTime/gcTime/retry/pageSize/timeout`                    | `shared/config` 命名常量             |
| 业务阈值    | 域内登记的比较值 / 上限                                      | `modules/<域>/model/`                |
| 协议码      | 与 `.status` / 错误码比较的数字                              | `shared/api` 语义常量                |

**自解释数字豁免**：`0`、`1`、百分比、无单位比例（`line-height`/`opacity`/`scale`/`aspect-ratio`）、属性级例外（`order`、`grid` 计数、未定义权重刻度时的 `font-weight`）、**`calc(var(--spacing) * N)` 这类带令牌的表达式**（逃生舱即令牌本身）。

**阈值与刻度可配置**：本表出现的 `--spacing`、`--text-*`、`--radius-*` 都是 `designSystem({ scales })` 的取值。
令牌前缀（`--sh-*`）**不再是参数**：D02 / D18 尚未实现，参数没有消费者，而 `--sh` 是宿主一个真实宿主的前缀、不该做通用默认。
实现 D02/D18 时它以 `designSystem({ tokenPrefix })` + `requires: ['designSystem.tokenPrefix']` 加回（缺它则规则**明列停用**，不空转）。

### 5.3 文案（C）

> 域名 `copy` = 文案（UX / marketing copy 的标准术语），**不是"复制"**；对应预设 `copy()`。
> 语言集合由**磁盘扫描**得出（那是事实），`i18n(i18nextKit({ languages }))` 里声明的语言用于**声明 ⇄ 事实**对账（C07 报"声明了却没资源"）。

| ID  | 红线                                                                                                                                                                          | 判据                     | 等级  | 级别                                                                               |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----- | ---------------------------------------------------------------------------------- |
| C01 | **JSX 裸文本禁止**：文本节点只许表达式（`{t(...)}`）；当源语言含 CJK 时，非 locales 文件禁中文字面量                                                                          | AST JSXText + 字符串     | L2    | error **0.4.0 收回本体**（warn；只判面向用户的属性，JSX 文本待事实模型收 JSXText） |
| C02 | 每个 `t('k')` 的 key 必须中英都存在                                                                                                                                           | locales 索引             | L3    | error                                                                              |
| C03 | 两份语言目录同构（文件集合一致 + 逐文件键一致）                                                                                                                               | 目录配对                 | L1+L2 | error                                                                              |
| C04 | 一文件一顶层命名空间，键前缀 = 文件名                                                                                                                                         | AST + 路径               | L1+L2 | error                                                                              |
| C05 | locales 文件必须被 `i18n/index` 聚合                                                                                                                                          | 图                       | L3    | error                                                                              |
| C06 | 无死键（未被 `t()` 引用）                                                                                                                                                     | 引用完整性               | L3    | warn                                                                               |
| C07 | **声明了 i18n 就必须真有资源**：① `resourceDir` 下一个文件都没有 → C02–C06 等于没跑；② `i18n(i18nextKit({ languages }))` 声明的语言在磁盘上没有资源（缺的那门语言会显示键名） | 路径 + 资源索引 + 适配器 | L1    | warn                                                                               |

### 5.4 依赖（P）

| ID  | 红线                                                                                                                                                                                                                                                                                      | 判据                                | 等级 | 级别  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ---- | ----- |
| P01 | `dependencies` 必须在 `deps({ allow })` ∪ 适配表 `packages` 内（**显式开启**；能力表不隐式开启，见 ADR-0005）                                                                                                                                                                             | `package.json`                      | L1   | error |
| P02 | 明确禁用库（axios/ky/swr/redux/mobx/jotai/react-hook-form/tailwind/styled-components…）                                                                                                                                                                                                   | `package.json`                      | L1   | error |
| P04 | **适配表与实际依赖一致**：适配表声明的包必须在 `dependencies` 里；反向，装了适配表之外的组件库即报错                                                                                                                                                                                      | 适配表 + `package.json`             | L1   | error |
| P05 | **图标来源唯一**：图标 import 只许来自适配表登记的图标包                                                                                                                                                                                                                                  | 适配表 + AST                        | L2   | error |
| P03 | **幽灵依赖**：import 了但没在 `package.json` 里声明（靠别人的依赖碰巧能跑）—— **0.4.0 收回本体**（原先委派给 knip / depcheck）                                                                                                                                                            | `imports` + `package.json`          | L2   | error |
| P12 | **同类方案不许混入**：登记了某个方案面（router / data-layer / styles / ui-kit / i18n）之后，再 import 该面里的**另一个**同类库即报（判据来自 `src/data/solution-alternatives.ts`）                                                                                                        | 适配表 + AST                        | L1   | error |
| P11 | **适配表声明的库必须真的被用**：既没 import 它声明的包，也没有任何 vendor 选择器/变量 → D10 / D10b / P05 / H06 等于没跑                                                                                                                                                                   | 适配表 + 图 + CSS                   | L2   | warn  |
| P08 | **声明但未使用**：写进 `dependencies` 却全项目零引用 —— **0.4.0 收回本体**（tsc / eslint 都不知道 `package.json`，只有 knip / depcheck 管）。**声明才判**（`deps({ unusedDeps: true })`）：默认关，因为只按 import 判会误伤自动 JSX 运行时（`react`）、副作用型依赖与只在构建配置里用的包 | `package.json` + 全项目 import 集合 | L1   | warn  |

> P06 / P07（能力指纹与疑似自造轮子）的判据**只在 §16.2 写一处**，本表不重复 —— 同一份表写两处就是文档漂移的来源。
> （这里原先还写着"P09 / P10 的定义在 §16.2"，但那两条规则并没有独立实现，见 §16.2 的编号去向。）

### 5.5 反退化（H）

| ID  | 红线                                                                                                                                                                                | 判据         | 等级 | 级别                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---- | --------------------------------------------------------------------------------------------------------- |
| H01 | 类型逃生舱：`any` / `as any` / 非空断言 / `@ts-expect-error` / `@ts-nocheck`                                                                                                        | AST          | L2   | error                                                                                                     |
| H02 | suppression 注释：`eslint-disable` / `oxlint-disable` / `@ts-ignore`                                                                                                                | 注释扫描     | L2   | error                                                                                                     |
| H03 | 调试残留：`console.*` / `debugger` / `alert` / `confirm` / `prompt`                                                                                                                 | AST          | L2   | error                                                                                                     |
| H04 | 未完成标记：`TODO` / `FIXME` / `XXX` / `HACK` / `WIP` / `not implemented` / `暂未实现` / `待实现`                                                                                   | 注释 + AST   | L2   | error                                                                                                     |
| H05 | 吞异常：空 catch、`.catch(() => {})`                                                                                                                                                | AST          | L2   | error                                                                                                     |
| H06 | **脱离上下文的全局 API**：适配表登记的全局 API（`message.*` / `notification.*` / `Modal.confirm`…）必须走上下文内用法                                                               | 适配表 + AST | L2   | error                                                                                                     |
| H07 | 假异步与随机：`setTimeout` 模拟请求、`Math.random()`                                                                                                                                | AST          | L2   | error **0.4.0 收回本体**（warn，两证据同时成立才提示）                                                    |
| H08 | 硬编码地址：`http(s)://`、`localhost`、`127.0.0.1`（除 `shared/config/env.ts`）                                                                                                     | AST          | L2   | error **0.4.0 收回本体**（原先委派 eslint `no-restricted-syntax`；只判本机 / 内网地址，避免误伤外部链接） |
| H09 | 静默假数据：`mock`/`fake`/`dummy`/`lorem` 字面量                                                                                                                                    | AST          | L2   | warn **0.4.0 收回本体**（warn，只按 mock/fake/dummy 命名判）                                              |
| H10 | 手搓时间格式化（`toLocale*String` / `Intl.DateTimeFormat`）→ 用 dayjs                                                                                                               | AST          | L2   | warn                                                                                                      |
| H12 | **退路不留**：文件名里带「旧实现」整段标记（`CrewsPage.old.tsx` / `useCrewsLegacy.ts` / `storage_bak.ts`）—— 留着迟早有人抄错那一份（子串与目录名不算，`src/legacy/**` 是迁移容器） | 路径         | L1   | error                                                                                                     |

### 5.6 severity 划分原则，以及门禁不做的事

`error` 只给 L1–L3 且「确定违规」；L4 视项目开启；**L5 一律不写**。门禁明确不管、靠 review 与设计把关的清单：

- 域划分是否合理、两个域该不该合并
- 组件来源优先级阶梯、覆盖阶梯是否被遵守（门禁只守它们的可判定后果：落点、令牌化、无残留、无重复实现）
- 组件该不该拆、抽象是否重复
- 命名是否恰当（正则只查形态，查不了质量）
- 翻译质量、对比度之外的视觉品味
- 类型与后端契约是否真的吻合
- 「这个常量该不该叫 `PAGE_SIZE`」「阈值 20 合不合理」

---

## 6. 引擎实现

### 6.1 机制分工

> **权威在 [`ARCHITECTURE.md`](./ARCHITECTURE.md) §4**：判据机制表（谁用什么机制、为什么不用正则）
> 与六条边界都在那里。本节不再复制 —— 那张表既讲机制又讲架构边界，属架构内容。

### 6.1.1 解析后端：TypeScript Compiler API（parser-only）

**选型**：`ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, /* setParentNodes */ false, ts.ScriptKind.TSX)` —— **只 parse，不建 Program、不做类型检查**。

| 候选                                   | 新增依赖            | 速度 | 结论                                                                                                                                                              |
| -------------------------------------- | ------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TS Compiler API（选中）**            | 无（TS 仓库本就有） | 快   | 复用宿主已有的 `typescript`：TS/TSX 全语法，且不额外引入 parser 依赖                                                                                              |
| `@typescript-eslint/typescript-estree` | 有                  | 中   | 多出 scope 分析；我们刻意不依赖类型信息（L4 另开）                                                                                                                |
| `@babel/parser`                        | 有                  | 中   | 注释附着更好，但多一套语法插件矩阵                                                                                                                                |
| `oxc-parser`                           | 有（native）        | 极快 | **可再评估**：当初的否决理由是「破坏整目录复制」，而本包已改为 npm 发布 —— 现在只剩「native 多平台二进制 + 事实提取层要重写」两项成本（见 `.scratch/oxc-spike/`） |
| `swc` / `esbuild`                      | 有                  | 极快 | AST API 不公开 / 不为规则设计                                                                                                                                     |
| `acorn` + 插件                         | 有（多个）          | 快   | TS/JSX 需自行组合，维护成本高                                                                                                                                     |
| `tree-sitter`                          | 有（native）        | 极快 | 容错好，但引入查询语言生态                                                                                                                                        |
| 纯正则                                 | 无                  | 极快 | 已在 §6.1 排除                                                                                                                                                    |

**关键边界：规则不消费 TS AST。** `src/engine/facts.ts` 把 AST 归一成**事实模型（facts）**，规则只读 facts：

```js
f = {
  file, rel, role, lineCount, parseErrors,
  imports: [...], exports: [...],                    // 依赖方向 / 公开面 / 导出形态
  strings: [{ value, line, context, prop }],         // 字面量：prop = 祖先里**最近的属性名**
  calls: [{ callee, line, stringArg?, keyPrefix? }], // 调试残留 / 文案调用 / 跳转
  functions: [{ name, lines, isComponent }],         // 体积阈值
  comments: [{ line, text, kind, pos, end }],        // 抑制注释 / 未完成标记
  hasJsx,
}
```

`strings[].prop` 是**透传**来的：`useQuery({ queryKey: ['crews', id] })` 里那个字面量的直接父节点是数组，
名字在爷爷那一层 —— 数组 / 对象 / 括号 / 断言 / 展开 / 三元不改变它，函数体与调用实参**断开**
（`getKey(['a'])` 里的 `['a']` 不是 `queryKey` 的值）。D22「缓存键只有一个出处」就是它的消费者。

````

好处有两条：① **换 parser 只重写 pack 的 `parse` + 事实提取层，规则一行不改**；② pack 因此天然能承载别的元框架 —— Vue 用 `@vue/compiler-sfc`、Svelte 用 `svelte/compiler`，**都是目标仓库自带的编译器，所以跨 pack 不必新增 parser 依赖**。

**一个实现坑（与 R2 相关）**：fail-closed 需要语法诊断，而 `createSourceFile` 的诊断挂在**非公开字段**（`parseDiagnostics`）。两条路：① 用 `ts.transpileModule({ reportDiagnostics: true })` 只取语法诊断（公开 API）；② 用内部字段 + TypeScript 版本区间断言。**无论哪条，都必须有 fixtures 覆盖「坏语法文件必须报错」**，否则 R2 落不了地。

**性能**：parser-only 约「100 文件 <300ms、1k 文件 ~1s」量级；配合 R7 的缓存与 `--changed` 可进开发环。撞性能墙时换 oxc 的代价 = 重写事实提取，不动规则。

### 6.2 目录与模块职责

> **权威在 [`ARCHITECTURE.md`](./ARCHITECTURE.md) §3**：`src/` 的模块职责表都在那里。
> 这里不再复制 —— 那张表以前放在本节，已经漂移过（写着"27 个夹具"、缺了后来加的 6 个模块）。

规则是纯函数，只消费事实模型（**不碰 TS AST**）—— 形状示意（权威实现见
`src/packs/core/rules/structure.ts` 的 `noBarrel`，此处不照抄，避免文档变成第二处真相）：

```ts
// 取 facts → 过滤出违规形态 → 产出带 文件/行/修法 的 finding
export const noBarrel: Rule = {
  id: 'S11',
  domain: 'structure',
  level: 'L2',
  severity: 'error',
  title: '禁 barrel 再导出',
  run: (ctx) =>
    ctx.records.flatMap((record) =>
      (ctx.facts.get(record.rel)?.exports ?? [])
        .filter((entry) => entry.isStar && !entry.typeOnly)
        .map((entry) => finding('S11', record.rel, entry.line, '禁 barrel：export * from ...')),
    ),
}
````

### 6.2.1 结构声明（structure as data）

目录规范不是本体内置的，而是**宿主可声明的数据**：

```ts
structure: {
  order: true,              // 层序单向：只许依赖层号 ≤ 自己的文件（S21）
  isolate: ['slice'],       // 组隔离：同维度、同层、不同组不许互引（S22）
  publicApi: ['slice'],     // 公开面：组必须有入口，组外不许绕过（S23）
}
```

**页面级**由角色描述符声明：`pageLike: true`（canonical 的 `module:views`、FSD 的 `pages/<切片>/ui`）——
S16 对它用 `thresholds.viewLines` 而不是 `fileLines`。**别让规则去猜"什么算页面"**：猜的结果就是
library / FSD 下 `viewLines` 静默失效（配了不生效），所以改由角色表声明 + 没有页面角色时报告自述。

**组**由角色描述符声明：`{ pattern: 'src/pages/{slice}/ui/**', layer: 5, group: 'slice' }` —— 同一切片的文件同组；
入口用 `entry: true` 标记（三根范式是 `routes.tsx`，FSD 是 `index.ts`，**规则不认识文件名**）。
record 上派生 `captures`（全部 `{name}` 捕获）、`group`（组值）、`groupName`（维度名）。

三个字段**各有一条规则消费**（S21/S22/S23），不存在"声明了没人读"的配置。多个预设与 `overrides` 之间**加法合并**。
应用范式（`canonical()`）也走这条路：它声明 `structure: { order: true }`，层序由 **S21** 判（原先 shared 专属的 S07 已删）。
域与装配层的关系（域间只能经 routes、layouts 不许引域）仍归 S04–S09 —— 那些不是层序。

效果：**同一份引擎**可以用声明表达三根拓扑、FSD、Atomic Design 等任意分层规范，引擎零改动
（见 `tests/rules-branches.test.mjs` 的「同一份引擎换范式」用例与 `__fixtures__/structure-*`）。

### 6.3 ctx 数据模型

```js
ctx = {
  root, config,
  files: [{ path, rel, role, kind: 'ts'|'css'|'json', text, ast?, css? }],
  graph: { edges, importersOf, reachable, cycles },
  tokens: { defined, referenced, themes: { dark, light } },
  cssModules: Map<modulePath, { classes, usedBy }>,
  locales: { namespaces, keys },
}
```

### 6.4 解析与图细节

- **别名**：从 `tsconfig` 的 `paths` 读（`ts.readConfigFile`），不在 `arch.config.mjs` 重复一遍。
- **动态 import**：`import()` 调用计入图（路由懒加载全靠它）。
- **CSS 图**：`@import`、`composes … from`、`url()` 计入，保证样式无孤儿。
- **外部包**：从 import 图抽出第三方包名，与 `package.json` 对账（P03）。

### 6.5 性能与开关

- 100 文件量级：扫描 + parse + 建图 <300ms；L1 规则先跑、失败先停。
- 默认只跑 L1–L3；`--type-aware` 走 tsc Program 跑 L4（CI 可选）。
- `--domain=<域>`、`--only=<ID>`、`--report`、`--update-coverage`（刷新覆盖率棘轮快照）、`--self-test`。
- `--render-docs` / `--check-docs`：文档管理块与 `arch.config.mjs` 对账（渲染 / 校验）。
- `--explain <路径>`：**写之前**给出契约（角色 / 能依赖谁 / 该放哪 / 适用规则）。不跑规则、零误报、退出码恒 0 ——
  与判定共用 `scan.ts` 的角色匹配实现（`buildRoleIndex` / `resolveRole`），不另写一套。

### 6.6 例外通道（规则级，只有一条）

1. `arch.config.mjs` 的 `exceptions: [{ rule, glob, reason, expires? }]`：声明「**哪条规则**对**哪类文件**不适用」。
   `rule` 必须存在、`reason` 必填、`expires` 过期即红（`loadConfig` 管形状，`runGuard` 管规则存在性与到期）。
2. 实现是**对发现项的后置过滤**（不是扫描期整文件跳过）：文件照常有角色、进图、被其它规则判定。
   这与被它取代的文件级 `exempt` 是决定性的区别 —— 后者为了一条规则把整个文件免检。
3. 每次运行**点名**每条例外（命中 / 未命中），未命中的提示可删；无内联豁免注释（`eslint-disable` 本身是红线 H02）。

**违规没有存量豁免**：曾经有过 `arch.baseline.json`（规则 + 文件 + 行文本哈希，只减不增），
但它同时满足"永久 / 一键重写 / 锚点被格式化干掉"三件事 —— 于是"重新写基线"成了比"修"便宜得多的动作，
门禁的结论也从"符合规范"退化成"没有新增违规"。现在整个机制已移除：**不合规就是红**。
（覆盖率棘轮 M04 是另一件事：它比覆盖率快照、不豁免违规。）

### 6.7 自检（四条）

1. `--self-test`：每条规则的违规样例必须报、合规样例必须不报。
2. **角色表互斥完备**：`src` 下每个文件恰好命中一个角色（命中 0 个 = 无处安放，≥2 个 = 歧义）。
   注意它的**落地形态是规则**（S00 解析失败 / S01 目录白名单与互斥完备 / S03 域根只许 routes），
   跟随每次运行报告 —— 不是一条单独的 `--self-check-*` 命令。
3. **本体自包含（P1–P4）**：依赖登记（P1）· 无宿主字面量（P2）· 引擎不假设布局（P3）· 库名只在数据表与适配器面（P4）。
4. **库名名单不新增第二份**：P4 的名单从 `data/*` 与 `presets/<面>/*` 里按约定登记（`from` / `packages` / `preferred`
   数组，或常量名含 `Packages`/`Kits`/`Names`）**自己长出来**，新增 kit 自动纳入扫描（见 §7.3）。

### 6.8 检测范围（scope）：全量与增量

> **实现状态**：facts 持久缓存已落地（`src/engine/facts-cache.ts`）。单文件键 = `rel + role + 内容 sha1`；
> 整份缓存的键 = `FACTS_CACHE_SPEC` + TypeScript 版本。缓存位置跟随 Vite 的策略：
> 有 `node_modules` 就写 `node_modules/.arch-guard-cache/facts.json.gz`，否则退回项目根 `.arch-guard-cache/`。
> 实测 3043 文件 / 21.5 万行：冷跑 5.88s → 热跑 1.22s。`--no-cache` 可关。

**（1）总原则：scope 过滤「报告」，不过滤「正确性」**

| 谓词类型       | 例子                                                               | 能否局部判定               |
| -------------- | ------------------------------------------------------------------ | -------------------------- |
| 单文件形态     | H01 `any`、S12 命名、D15 内联样式、S16 体积                        | ✅ 可                      |
| 单文件依赖出边 | S04 域内前缀、S10 `../`、S11 barrel                                | ✅ 可（只需本文件 import） |
| **全图谓词**   | S05 域隔离、S21 层序、S08 无环、S15 可达/孤儿、S18 shared 单域独占 | ❌ 必须全量图              |
| **全局唯一性** | D03 色值唯一、D05 死令牌、C03 双份同构、C06 死键、S17 重复导出名   | ❌ 必须全量                |
| **角色表完备** | S01–S03                                                            | ❌ 必须全量                |

**推论：`--changed` ≠「只解析变更文件」。** 正确分层是 **facts 按文件缓存，图与全局谓词每轮重建**：

```
解析（贵）  per-file facts
            单文件键 = rel + role + 内容 sha1（三者任一变化都不复用）
            整份缓存键 = FACTS_CACHE_SPEC（事实模型版本）+ TypeScript 版本
图 + 全局谓词（便宜）每次从 facts 重建 —— O(边数)，毫秒级
报告（scope）只输出范围内的 finding
```

**缓存键里没有"配置哈希 / 规则集版本"，这是有意的**：facts 只由「文件内容 + rel + role」决定，与规则集、
报告范围、适配器都无关（这也是规则不碰 AST 的直接好处）。配置改了只影响 role —— 而 role 已经在键里。
`FACTS_CACHE_SPEC` 是留给"事实模型形状变了"的人为开关：改 `facts.ts` 的产出必须 +1。

这样"增量"不会引入 **stale-cache 假绿**（改了 A 影响 B 的判定、而 B 不在重算范围里）—— 这是增量门禁最经典的坑。

**（2）范围维度总表**

| 维度                              | 取值                                                 | 过滤什么 | 典型用法                                           |
| --------------------------------- | ---------------------------------------------------- | -------- | -------------------------------------------------- |
| `--scope`                         | `full`（默认）/ `changed` / `staged` / `since:<ref>` | 报告     | CI=full；pre-commit=`staged`；agent 迭代=`changed` |
| `--paths <glob>`                  | 路径                                                 | 报告     | 只跑某个域                                         |
| `--domain <S\|D\|C\|P\|H>`        | 域                                                   | 规则集   | 只看设计系统                                       |
| `--only <ID>`                     | 规则                                                 | 规则集   | 调一条规则                                         |
| `--min-level <L1\|L2\|L3>`        | 判定等级                                             | 规则集   | 快速档（只跑 L1）                                  |
| `--severity <error\|warn>`        | 严重度                                               | 报告     | 只看硬红线                                         |
| `--format <pretty\|json\|github>` | —                                                    | 输出     | agent 消费 / CI 注解                               |

**（3）安全语义（决定门禁可不可信）**

1. **不可归属的全局违规默认仍然失败**：`--changed` 下，全量谓词发现的违规若不落在变更文件上，**仍然报错**并标注「全局」；只有显式 `--local-only` 才降为「跳过并列出 N 条」。**禁止静默丢弃。**
2. **不许静默降级**：无 git → 明确降级 `full` 并打印；diff 为空 → 打印「无变更文件，仍执行全量谓词」。
3. **untracked 与 rename 必须正确处理**：untracked 纳入（agent 最常写新文件：`git ls-files --others --exclude-standard`）；rename 按改名处理而非「删+增」（否则改名后的路径与图都对不上）。
4. **pre-commit 跑 index 内容**：`--staged` 读 `git show :<path>` 的 blob 而非磁盘工作区文件 —— 否则会检查用户还没打算提交的改动，或漏掉已暂存的改动（hook 经典 bug）。
5. **输出必须自述 scope**：`scope=staged(3 files) | 全量谓词在全项目快照上求值 | 全局违规 0 | 因能力停用 3 条`，防「以为全量在跑」。
6. **CI 必须 full**：`--changed` 是开发体验工具，不是门禁依据；CI 跑 `changed` = 假绿。写进文档与 CI 模板。
7. **过滤器必须自述**：`--severity` / `--paths` 把范围缩小到零之后，**不许「绿而不说」** —— 条数进 notice、摘要行与 JSON
   （`filteredBySeverity` / `notices`）；`include` 非空却 0 个源码文件由 **S24 直接报错**（「0 个文件 → 通过」是假绿，见 PARADIGM §11）。

**（4）退出码**

| 场景                             | 退出码                         |
| -------------------------------- | ------------------------------ |
| full，有 error                   | 非零                           |
| changed，变更文件有 error        | 非零                           |
| changed，仅全局 error（默认）    | 非零                           |
| `--local-only` 且有全局 error    | 零，但打印跳过条数             |
| `--report-only`                  | 零，仅警告                     |
| `--paths` **一个文件都没匹配上** | **2**（请求无法满足；见 §6.9） |
| 引擎 / 解析异常                  | **永远非零**（R2）             |

> 这张表回答「**要不要拦**」；JSON 的 `ok` 回答「**结论是否通过**」。两者故意可以不一致
> （`--report-only` / `--local-only` / `--paths` 零匹配），详见 §6.9（2.0.0）。

**（5）配置形态**

```js
scope: { default: 'full', preCommit: 'staged', devLoop: 'changed', ci: 'full' }
```

`lint` 脚本用 `full`（与 CI 同一判决），`guard:dev` 用 `changed`，pre-commit hook 用 `staged`。

---

### 6.9 JSON 报告的对外契约

`--format=json` 是**机读消费方的接口**（CI 注解、PR bot、IDE 插件、agent），所以它与规则一样是契约。

**（1）契约变更必须显式**

- `apiVersion`（`REPORT_API_VERSION`）跟着报告走：**增删顶层字段、增删 `notices[].code`、改字段含义 → 必须动它**。
  消费方启动时断言自己认识的版本；不认识就明说「不认识这版报告」，而不是少读几个字段继续装绿。
- **只加版本号没用**：没人强制 bump 的版本号只是装饰。所以有 `tests/report-contract.test.mjs`：
  顶层字段集与 `NOTICE_CODES` 清单都被**冻结**，任何增删都会红 —— 红就是提醒走这套流程。
  （这条是**被真实事故推出来的**：0.3.x 一口气加了 5 个字段而无人可察，`S13 没在跑`、`--paths` 零匹配
  这类信息就那样消失在消费方视野里。）

**（2）自述是结构，不是散文**

`notices: Array<{ code, text }>`：消费方按 `code` 判（`adapters-in-use` / `paths-no-match` / `severity-filtered` /
`scan-empty` / `facts-cache`…），**文案不是契约**（随时可改）。`code` 清单是 `engine/codes.ts` 的 `NOTICE_CODES`
（单一出处，编译期与测试双重把关；常量表与守卫都从它派生）。
`--format=github` 目前仍是纯文本注解，没有 code —— 消费方要判状态请用 `--format=json`。

**（2.0.0）`ok` 回答什么（它与退出码**故意不同**）**

| 通道   | 回答                       | 不一致是**设计**，不是 bug                                            |
| ------ | -------------------------- | --------------------------------------------------------------------- |
| 退出码 | **要不要拦**               | `--report-only`：有 error 也退 0 · `--local-only`：跳过全局违规仍退 0 |
| `ok`   | **判下来的结论是不是通过** | `--paths` 零匹配：退出 2，`ok` 也必须是 `false`（**请求没被满足**）   |

判据两条：**判过的东西没有 error**，**而且确实判了**（`paths === null`（没问）或 `matched > 0`（问了且命中）；
且 `scopeFiles > 0`）。**别把两者对齐** —— 对齐会产生 `ok: true` 与 `errors: 3` 并存的荒谬组合
（`--report-only` 就是那个反例）。

> **版本史**（`apiVersion`）：**v1** = 首个带版本的报告（coded notices / `paths` / 补齐人读里的数字）；
> **v2** = `ok` 语义收窄（**破坏性**）：从"判过的东西没有 error"改成上述两条判据。
> 起因是 v1 漏的这一格：`--paths` 零匹配时退出 2 而 `ok: true`，只读 stdout JSON（拿不到退出码）的
> CI 脚本 / PR bot 会把"你要求判的东西一件都没判"读成通过 —— 同一个静默假绿在新字段上复发了一次。

**（2.0.1）契约变更分两级（别把两件事混成一件）**

| 级别           | 例子                                                 | `apiVersion`  | 消费方会怎样                                                                                                         |
| -------------- | ---------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------- |
| **破坏性**     | 删除/改名 code、改字段含义、删顶层字段、改退出码语义 | **必须 bump** | 断言版本 → 直接拒绝运行                                                                                              |
| **兼容性新增** | 新增 code、新增顶层字段                              | **不 bump**   | 用穷举映射的**编译期就红**（被迫处理）；用守卫的运行期可判；两者都不用会静默忽略 → 所以**必须在 CHANGELOG 单独标注** |

> 「新增字段不 bump」看着像放水，其实不是：**"必须动"由冻结测试保证**（`tests/report-contract.test.mjs` 里顶层字段集与 code 清单都被写死，
> 任何增删都必须改那两处 + CHANGELOG），而"消费方会红或可判"由**穷举映射**（TS）与 **`isNoticeCode` 守卫**（JS）保证。
> 只加一个版本号、却没人强制 bump 的机制就是装饰 —— 本仓刚在 `exempt` 上踩过。

**（2.0.2）消费方契约（四条，按这个写就不会被骗）**

1. **断言 `apiVersion`**：不认识就明说「不认识这版报告」，别少读几个字段继续装绿；
2. **未知 code 必须明说**：`notices.filter((n) => !isNoticeCode(n.code))` 非空就报警 —— 这是「不许静默少显示一类信息」的消费方那一半；
3. **已知 code 用穷举映射接**（`Record<NoticeCode, Handler>` / `switch` + `never`），这样我们**新增 code 时你的构建会红**；
4. **永远不要匹配 `text`**：`notices[].text` 与 **`findings[].text`** 都是本仓随时可以改的内部细节
   （本轮就改过 S12 的措辞）——机读侧请用 `rule` / `file` / `line` / `severity` / `code`。
   把文案当契约就是第二处真相，而且会让"把报文改准"这种纯改进变成破坏性变更。

**（2.1）契约枚举的标准形状**

JSON 里的枚举值（`notices[].code` · `skipped[].code`；将来若加 `severity` / `domain` 同理）**一律照这个模子**，
不要各自发明，更不要手写第二份字符串清单（那就是新的"两处真相"）：

1. **单一出处**：一份 `as const` 数组（`NOTICE_CODES` / `SKIP_CODES`）—— 编译期 union 与运行期可枚举**同源**；
2. **派生常量表**：`NOTICE.PATHS_NO_MATCH`（kebab-case → `SCREAMING_SNAKE`，类型层用模板字面量推导，
   所以名字写错编译期即报错）。它是给**没有类型系统**的消费方（`.mjs` adapter / shell / CI 脚本）用的：
   拼错的字符串字面量在 JS 里只会安静地 `false`，而这里会编译期/守卫期就炸；
   TS 消费方其实不需要它 —— `NoticeCode` union 已经能抓住拼错的比较（实测：`code === 'paths-no-matchh'` 是编译错误）；
3. **派生守卫**：`isNoticeCode()` / `isSkipCode()` —— 消费方解析 JSON 时 fail-closed：
   不认识的 code 应当**明说**，而不是当它不存在然后静默少处理一类情况。

三条都由 `tests/report-contract.test.mjs` 冻结（含"常量表必须与数组完备对应"这条，防止有人手写漏一个）。
**从包入口导出**（`exports` 映射不暴露 `./engine/*`，拿不到就等于没有）。

**（3）机读 ⊇ 人读**

人读摘要里出现的每个数字，机读侧都必须有：`scopeFiles` · `globalFindings` · `rulesEnabled` / `rulesTotal` ·
`skippedGlobals` · `filteredBySeverity` · `exceptions[]` · `outsideContract` · `paths`。
反例（曾经的形态）：摘要行写「规则 17/56」而 JSON 里只有 `skipped` 数组，消费方算不出"多少条没在跑"。

**（4）「没判任何东西」必须可判定**

`--paths` 匹配到 0 个文件 = **你要求判的东西一件都没判**。它现在三处同时说：
`paths: { requested, matched: 0 }` · `notices[].code === 'paths-no-match'` · **退出码 2**。
「没问」（`paths: null`）与「问了没命中」（`matched: 0`）**必须可区分** —— 前者是没事，后者是出事。
（`--report-only` 仍然恒 0：它是显式的"只看不拦"。）

---

## 7. 配置与预设形态

```js
// arch.config.mjs —— 宿主的唯一导入面（换宿主/换版本只改这一行）
import {
  canonical,
  designSystem,
  copy,
  deps,
  hygiene,
  uiKit,
  antdKit,
  reactPack,
} from 'arch-guard/presets' // 子路径导出：presets / packs/* / data/*

export default {
  packs: [reactPack], // 框架包（一个项目一个）：规则集由它给；CLI 不再硬编码规则数组
  presets: [
    canonical(), // 三根拓扑、角色表、命名、体积阈值
    designSystem({ spacing: '--spacing', themes: ['dark', 'light'] }), // 落点默认随范式
    copy(), // C 域规则集
    i18n(i18nextKit({ languages: ['zh-CN', 'en'] })), // i18n 能力（换方案只改这一行）
    deps({ deny: ['axios', 'swr', 'redux', 'mobx', 'react-hook-form'] }),
    uiKit(antdKit()), // ← 换库 / 不用库只改这一行（见 §7.1）
    hygiene(),
  ],
  layout: { app: 'src/app', modules: 'src/modules', shared: 'src/shared' }, // 默认即范式
  // 结构声明：把"目录规范"变成数据（库 / FSD / 自研分层用；应用范式不必声明，见 §6.2.1）
  structure: { order: true, isolate: [], publicApi: [] },
  overrides: {
    // 契约扫描域：默认由预设给（= 源码根）。域外文件不判契约、也不被逐文件规则扫，
    // 但仍进依赖图（角色 `(outside)`）—— 所以 tests/ 里的测试照旧把 src 接成可达。
    include: ['src/**'],
    thresholds: { fileLines: 500, viewLines: 500, functionLines: 150, exportsPerFile: 6 },
  },
}
```

项目差异只写在 `overrides`；引擎与预设保持项目无关。

### 7.0 预设的组合语义

**自由组合的前提是每样东西的合并规则都说清楚**：

| 字段                                          | 合并规则                       | 说明                                                                 |
| --------------------------------------------- | ------------------------------ | -------------------------------------------------------------------- |
| `enable` / `disable`                          | **并集**                       | 预设各自声明"我贡献哪几条规则"；任一预设说 `all` → 结果 `all`        |
| `structure.{order,isolate,publicApi}`         | **加法**（布尔取或、数组并集） | 多个预设可以叠加结构声明                                             |
| `adapters` / `params`                         | 逐键覆盖（后者胜）             | 每个预设只写自己的 facet / 键                                        |
| `include` / `ignore` / `entries` / `addRoles` | **拼接**                       | 只增不减                                                             |
| `thresholds` / `naming`                       | 逐键覆盖                       | 默认值只有一份（`src/engine/defaults.ts`）—— 各预设不再各抄一遍数字  |
| `roles`                                       | **整体替换**                   | 范式角色表；要**追加**用 `addRoles`（如项目自己的 `src/legacy/**`）  |
| `paradigm`                                    | **只能有一个**                 | `canonical` / `library` / `fsd` 三选一 —— 混用 `loadConfig` 直接报错 |

两条与"符合所选规范"直接相关的设计：

1. **契约落点由范式声明**（`canonical()` → `src/shared/styles` + `src/shared/i18n/locales`；`fsd()` → 全局样式 `src/app/styles`、令牌 `src/shared/ui/styles/tokens`、第三方覆盖 `src/shared/ui/styles/vendor`…）。适配器缺的落点由 `loadConfig` **一处补齐**（`copy()` 不写死 `resourceDir`，改由范式 `params.i18nDir` 补）—— 能力判定 / i18n 索引 / 报告只认「一个完整的适配器」，不在下游各自兜底。
   域预设（`designSystem()` 等）**只写用户显式给的路径**，不塞三根默认值 ——
   否则 `[fsd(), designSystem()]` 会被悄悄改回三根路径（实测过）。谁都没声明时，
   `designParams()` 的内置默认兜底，行为与旧版一致。

### 7.0.1 组合的实测矩阵（穷举）

三类预设：**范式**（`canonical` / `library` / `fsd`，**三选一**）· **域**（`designSystem` / `copy` / `deps` / `metrics` / `hygiene`，**任意子集**）·
**正交适配**（`uiKit(adapter)`、`packs`）。

穷举 3 范式 × 5 域预设的全部子集（96 种）真实加载一遍 —— **这条论断由 `tests/preset-matrix.test.mjs` 钉住**
（不是"手工跑过一次"：并集 / 加法 / 整体替换 / 落点随范式 / 幂等 / `disable` 减法逐条断言）：

| 组合                    | 结果                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 单范式 + 域预设任意子集 | **96 / 96 合法**（含"一个域预设都不加"的空集）                                                                                |
| 任取两个范式            | **3 / 3 被守卫拦下**（`一个配置只能有一个范式预设…`）                                                                         |
| 同一预设写两遍          | ✅ 通过（`enable` 是并集、`structure` 是加法，天然幂等）                                                                      |
| 域预设全开时的落点      | `canonical` → `src/shared/styles`；`fsd` → 全局样式 `src/app/styles` + 令牌 `src/shared/ui/styles/tokens`；**落点始终随范式** |

几条"不是错误但要知道"的点：

1. **顺序对"逐键覆盖"类字段敏感**：`params` / `adapters` / `thresholds` / `naming` 是后者胜 ——
   正常写法（每样只加一次）不受影响，但重复写同一个预设时以最后一个为准。
2. **库范式不声明契约落点**（库可能没有样式/文案），而且**没有任何兜底**：`[library(), designSystem()]`
   的 `params.styleDir` 就是 undefined → 依赖落点的 8 条规则进 `skipped` 明列（见下条）；
   `[library(), copy()]` 同理没有 `i18n.resourceDir` 能力 → C 域明列停用（fail-closed，不静默）。要跑就显式给路径。
   （旧版这里会"走 `designParams()` 的三根兜底"，那正是"用三根路径去量一个不存在的目录"的假绿来源，已删。）
3. **`overrides` 是"我全都要自己定"**：`overrides.enable` / `overrides.roles` **整体替换**（要追加用 `addRoles`），
   `overrides.disable` 做减法；预设之间才是并集。

4. **落点不设兜底默认**：`styleDir` / `tokenDir` / `vendorDir` / `paletteFile` / `themeFile` / `storageFile`
   由范式声明或项目显式给；**缺了就靠 `requires: ['designSystem.<字段>']` 让依赖它的规则明列停用**
   （实测：`library() + designSystem()` 不声明落点 → `D03/D06/D07/D08/D10/D10b/D16/D21` 明列停用），
   而不是悄悄用三根范式的路径去量一个不存在的目录。没有消费者的参数（`spacing` / `lengthProps` /
   `allowLengthValues` / `tokenPrefix`）已删除 —— 与"声明必须有消费者"一致。
5. **范式唯一性是 fail-closed 的**：`[canonical(), fsd()]` 这种组合以前会得到
   "角色表来自后者、`layout` 逐键混合、`structure` 取并集"的静默错误状态，现在直接报错并指路 `addRoles`。

**组合方案（`stack()`）**：把**原子预设**拼成一套组合，供 `presets: [范式(), ...stack({ … })]` 使用。
它自己的三条约束：① **不含任何硬编码** —— 组件库 / i18n 方案 / 语言 / 白名单 / 落点全部由选项传入，
不传就用"声明空能力"的 `noneKit()` / `noneI18nKit()`（对应规则**明列停用**）；② **不引入新语义** ——
只是把 `designSystem()` / `copy()` / `deps()` / `hygiene()` / `i18n()` / `uiKit()` / `metrics()` 拼起来，
用户完全可以不要它、手写这几行；③ **范式仍只有一个** —— `stack()` 只负责正交的域轴。

```js
// react + i18next + antd：范式一行、组合一行
presets: [
  canonical(),
  ...stack({
    i18n: i18nextKit({ languages: ['zh-CN', 'en'] }),
    uiKit: antdKit(),
    deps: { allow: ['react', 'react-dom', 'antd', 'i18next', 'react-i18next'] },
  }),
]
```

**预设列表**：`canonical()`（三根应用）/ `library()`（库 / CLI：入口 + 目录表）/ **`fsd()`**（Feature-Sliced Design（**与官方 v2.1 的逐条对照见 `ALTERNATIVES.md` §3.5**）：
六层 + 切片 + 片段 + 公开面，全部落成数据，判定走通用规则 S21/S22/S23）/ `designSystem()` / `copy()` / `deps()` /
`metrics()` / `hygiene()` / `uiKit(adapter)` / **`i18n(adapter)`**（i18n 能力，与 uiKit 同形）/ **`stack(options)`**（域轴组合方案）。预设是**规范的家**（`canonical()` 也是规范），引擎里不得出现任何方法论字面量。

### 7.1 UI 组件库适配（可换、可不用）

**组件库是可选、可替换的配置轴，不是范式的一部分。** 引擎里不得出现任何具体库名。

`uiKit(adapter)` 是**纯数据**：它只声明"用哪个库"，并**贡献读它的那几条规则**（`uiKit.vendorSelectors` → D10/D10b ·
`uiKit.icons` → P05 · `uiKit.packages` → P11 · `uiKit.detachedApis` → H06）。两者缺一不可 ——
只给数据不启用规则就是"装了适配器却一条不跑"的静默失效（真实踩过：`fsd() + uiKit(antdKit())` 时 `.ant-btn`
出现在 vendor 之外不报）。规则是否真的跑仍由**能力协商**决定，适配器没给的字段会明确列在「因能力未声明而停用」里。
守卫测试：`tests/presets.test.mjs` 的「能力提供者必须启用消费它的规则」。

**适配器契约** —— 每个字段驱动哪条规则：

| 字段              | 含义                                                           | 驱动的规则                         |
| ----------------- | -------------------------------------------------------------- | ---------------------------------- |
| `id`              | 适配器标识                                                     | 报告与文档                         |
| `packages`        | 适配表声明的包（**必须装**在 `dependencies` 里；并入批准名单） | P04 一致性 · P01（allow 已开启时） |
| `icons.from`      | 允许的图标来源包（唯一）                                       | P05                                |
| `vendorSelectors` | 该库的 DOM 选择器前缀（如 `\.ant-`）                           | D10 / D10b                         |
| `vendorVars`      | 该库的 CSS 变量前缀（如 `^--ant-`）                            | D10 / D10b                         |
| `detachedApis`    | 脱离上下文的全局 API 与替代写法                                | H06                                |

```js
// src/presets/ui-kits/antd.ts —— 约 30 行，这就是"换框架"的全部成本
export default () => ({
  id: 'antd',
  packages: ['antd', '@ant-design/icons'], // 必须装的；同套可选包（@ant-design/x）不列在这
  icons: { from: ['@ant-design/icons'] },
  vendorSelectors: ['\\.ant-'],
  vendorVars: ['^--ant-'],
  detachedApis: [
    {
      from: ['antd'],
      members: ['message', 'notification'],
      call: true,
      suggest: 'App.useApp() 取 message/notification',
    },
    {
      from: ['antd'],
      members: ['Modal'],
      call: true,
      member: 'confirm',
      suggest: '<Modal /> 或 App.useApp() 的 modal',
    },
  ],
  policy: {
    componentLadder: ['antd', '@ant-design/x', 'shared/components/ui', '一次性内联'],
    overrideLadder: [
      'theme.components',
      'vendor/antd-vars.css',
      '作用域变量',
      'CSS Module',
      'inline style',
    ],
  },
})
```

**边界：`packages` 是「你必须装的」，不是「这套库的全部包」。** 同一个生态里的**可选扩展**
（`@ant-design/x`、`@ant-design/pro-*`、`@ant-design/charts`…）不该列进来 —— 列了就等于逼所有项目装它（P04 正向）。
它们仍然登记在 `data/kit-fingerprints.ts` 的套条目里，所以装了也不会被判「混进别的组件库」（P04 反向按**套**判，不按包）；
但 `allow` 已开启时，装了什么就得自己写进 `allow`（那是项目决定）。实测过：把 `@ant-design/x` 从 `packages` 里删掉，
`--verify-deps` 照样对账通过、P04 不报。

**三种用法**：

1. **用 antd**（一个真实宿主现状）：`uiKit(antd())`。
2. **换任何库**：写一份约 30 行的适配器；本体附带 `src/presets/ui-kits/{antd,none}.ts` 两份可照抄的样例（换 MUI 就照 antd 那份改字段，**不另存骨架文件** —— 数据表越少越好）。
3. **不用组件库**：`uiKit(noneKit())` —— `packages: []`、无 vendor 选择器。D10/D10b/P04/P05 自动失效，组件来源阶梯只剩「`shared/components/ui` 自研 + 复用」。**预设贡献规则：没声明的能力不产生规则**，不留空转红线。

**换库是可验收的**：`src/data/kit-fingerprints.ts` 内置已知组件库指纹（antd `.ant-`/`--ant-`、Element `.el-`、Mantine `.mantine-`、Chakra `.chakra-`、Arco `.arco-`、Semi `.semi-`、Naive `.n-`、MUI `.Mui`/`@mui/*`、Vue `.vue`/`@apply`/`dark:` …）。换库后 D11 会扫出**旧库残留一条不剩** —— 这是可判定的迁移验收条件。

**元自检加强（P4）**：`src/engine/**`、`src/packs/**` 与**通用预设**（`src/presets/*.ts`）不得出现任何**具体框架/库名**（组件库、数据层、路由、样式方案、i18n 库），只许出现在 `src/presets/<面>/<name>.ts` 与 `src/data/*`；违反即门禁自身报错。这条覆盖 §7.2 的全部适配器，是「同一引擎能服务多种宿主与范式」的总保证。

**源码形态轴（本期范围）**：`metaFramework` 是一独立轴，取值表在 `src/data/framework-sources.ts`（纯数据，引擎里不出现形态名）。
v1 有两个 pack：`tsPack`（`typescript`，框架无关）与 `reactPack`（`react`）—— 后者只是前者的 JSX 约定版本，
**今天共用同一份规则集**（`packs/core/rules/`）。**认不出、或还没有 pack 的形态一律 fail-closed 报错** —— 拿 Vue 跑只会得到「0 个文件 → ✔ 通过」的假绿，
所以宁可拒绝执行；已经混进 `.vue` 的项目由 **S20** 报出来（那些文件会被 `walk` 丢掉，不报就是静默失能）。
换 Vue / Svelte 需要换 parser 与整套规则集，属预留轴，不在本期。

### 7.2 其余可替换面（同类问题的一次性清查）

> **判据**：凡是「不改变架构、只改变写法」的选择，都是**可替换面**，必须有默认值 + 适配器；凡是「架构本身」的，写成不变量，不配置。

**（1）可替换面总表**

| #   | 可替换面            | 现在写死在哪                                                                                                                                                                                                         | 换掉后崩什么                                                                                                                                           | Tier              |
| --- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| 1   | UI 组件库           | §7.1 适配表 ✅                                                                                                                                                                                                       | —                                                                                                                                                      | 已做              |
| 2   | **数据层**          | **适配器已建**（`dataLayer()` + P12 + **D22 缓存键唯一出处** + **S36 取数只在声明的落点**）：`{ queryKeyFrom }` 声明键的落点、`{ fetchIn }` 声明取数落点 —— 页面里直接 `useQuery`、域里直接 `fetch('/api/x')` 都会报 | 换 SWR / Jotai：`queryKeyProps` / `fetchApis` 一改就跟着换（位置参数形态如 `useSWR('key')` 仍不在 v1，见 §7.2(4)）；没声明落点 → D22 / S36 明列停用    | T1 已做           |
| 3   | **路由模式与出口**  | **适配器已建**（`router()` + P12 + **D23 路由路径唯一出处**）：`routeFiles` 声明域入口词汇（S03 / S04 / S05 / S14 / S15 照它判），`pathSource` 声明路径落点（D23 判 `path` / `to` 属性与跳转调用的绝对路径字面量）   | Next / Remix / Nuxt 文件路由：`routeFiles: []` = "没有 per-domain 出口文件"，那几条规则**不判**（域根散件仍由 S03 报）；不声明 `pathSource` → D23 停用 | T1 已做           |
| 4   | **样式方案**        | **适配器已建**（`styles()` + P12）；D16 / D17 认 `styles.modulePatterns` 声明的组件样式形态（默认 `*.module.css`，可换成 `*.module.scss` 等）                                                                        | Tailwind / CSS-in-JS 声明 `modulePatterns: []` → 没有组件样式文件，D16 / D17 不判                                                                      | T1 已做           |
| 5   | **i18n 形态**       | C 域全部按 `t('key')` + 两份 TS 嵌套对象                                                                                                                                                                             | `<FormattedMessage id>`、扁平 JSON、ICU 复数规则                                                                                                       | T1                |
| 6   | 网络客户端          | B1 检测 `fetch / XHR / EventSource`                                                                                                                                                                                  | 项目合法用 axios → B1 失去触发点                                                                                                                       | T2                |
| 7   | 令牌来源            | D01–D07 全走 CSS 自定义属性                                                                                                                                                                                          | 令牌在 TS 对象（`theme.ts` / Style Dictionary）→ 扫描器读不到                                                                                          | T2                |
| 8   | 主题机制            | `data-theme` 属性 + storage key                                                                                                                                                                                      | class 切换、`prefers-color-scheme` 媒体查询                                                                                                            | T2                |
| 9   | 装配与入口          | D08 校验 `index.html`；可达性入口 = `main.tsx`                                                                                                                                                                       | Next / Nuxt 没有 HTML 模板                                                                                                                             | T2                |
| 10  | 测试框架与布局      | `*.test.ts(x)` co-located 且豁免可达性                                                                                                                                                                               | Jest `__tests__/`、Playwright `e2e/` → 孤儿文件误报                                                                                                    | T2                |
| 11  | 命名契约            | `*Page.tsx`、`use*`、`use*Store`                                                                                                                                                                                     | 项目用 `*.view.tsx` / 自定义 hook 前缀                                                                                                                 | T2                |
| 12  | 导出风格            | views 必须 default export                                                                                                                                                                                            | 全 named export 的项目                                                                                                                                 | T2                |
| 13  | 硬编码文案判定      | 中文字符检测                                                                                                                                                                                                         | 源语言是英文时失效 → 已改为 **C01「JSX 裸文本禁止」**（语言无关）                                                                                      | T2 已缓解         |
| 14  | 依赖选型表          | P01 白名单（`deps({ allow })`）与文档里的选型表各写一份                                                                                                                                                              | 表改了、config 没改 → 漂移                                                                                                                             | T1（见 §7.3）     |
| 15  | 时间库              | H10 建议 dayjs                                                                                                                                                                                                       | date-fns / Temporal                                                                                                                                    | T3                |
| 16  | 包管理器 / monorepo | 单包 + pnpm 锁文件                                                                                                                                                                                                   | monorepo 需要多实例配置                                                                                                                                | 范围外            |
| 17  | **契约扫描域**      | 全树遍历 + 宿主逐条 `ignore`                                                                                                                                                                                         | 非源码 ts/css 全被报 S01；每个新工具配置都要补一条 ignore                                                                                              | 已做（`include`） |

**（2.0）一个面一个方案 + 生效的适配器必须自述**

- **重复声明同一个面 = 报错**（`mergePresets`，fail-closed）：内容不同的两份 kit（`router(reactRouterKit())` 与
  `router(noneRouterKit())` 同时出现，或 `stack({ uiKit: antdKit() })` 又手写一份 `uiKit(muiKit())`）
  以前是**浅合并静默取后者** —— 换库换错了没有任何痕迹。内容**完全相同**的两份声明仍然幂等
  （与 `defineFacet` 对同一个面的态度一致）；真要覆盖预设里的那份，用 `overrides.adapters`。
- **报告自述 `adapters-in-use`**：适配器只写在配置里，报告此前完全不提它 —— "跑的是哪套 kit"只能翻配置。
  现在每次运行都有一行 `生效的适配器：router=react-router · styles=css-modules`（`notices`，见 §6.9）。
- **字段级全貌在 `--verify-deps`**：整张适配表（`facet` / `id` / `specVersion` / 形态字段 / 包对账），
  **没有 npm 包的 kit 也在表里**（CSS Module 就是这种方案）—— 否则"我配了 `styles()` 吗、它认哪种文件"看不见。
- **`overrides.adapters` 绕开 kit，但不绕开校验**：合并后的适配器**全部**再过一遍 `defineAdapter`
  （字段白名单 / 类型 / 正则可编译 / `id` 必填 / 键与 `spec.facet` 一致 / 面已登记）。
  以前这条通道既能让拼错的字段静默失能，也能在面没登记时让引擎完全不认识它
  （`facetOfCapabilityRoot` 找不到 → 能力协商看不见、`--explain` 也不提）。
  自定义面必须先 `defineFacet`（公共 API），或 import 一份该面的 kit —— 它随模块加载登记。

**（2）统一适配器契约**
所有适配器同形：**纯数据** `{ facet, id, specVersion, …面内字段 }`（经 `defineAdapter` 白名单校验并冻结）；
把适配器包成预设的那一层（`uiKit(adapter)` / `i18n(adapter)`）**贡献消费这些字段的规则**。
未声明的能力对应的规则**不注册**（`requires` + 能力协商，沿用「预设贡献规则」），所以「不用某个能力」不会留下一堆空转红线。
适配器本身**不携带** `rules` / `capabilities` 字段 —— 那会把数据变成插件（ADR-0002）。

```
src/presets/ui-kits/{antd,none}.ts           UI 组件库            ✅ 已建
src/presets/i18n-kits/{i18next,none}.ts     文案 / i18n 形态      ✅ 已建
src/presets/{router-kits,data-layer-kits,styles-kits}/   路由 / 数据层 / 样式   ✅ 已建
```

**（2.1）方案面还声明「形态」（T1 第二半）**

适配表只回答"用哪个库"是不够的：**规则判的是文件的形态**，形态以前写死在规则里
（`routes.tsx` / `*.module.css`），于是换方案（`routes.ts` 配置式路由、`*.module.scss`）时规则照着旧形态量，
报出一批假阳性。现在形态由方案面的**数据字段**声明，规则只读它们：

| 面           | 字段                                                           | 谁读                        | 默认                                                            |
| ------------ | -------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------- |
| `router`     | `routeFiles: string[]`（域入口文件名）                         | S03 · S04 · S05 · S14 · S15 | `['routes.ts','routes.tsx']`                                    |
| `router`     | `pathSource` / `pathProps` / `navigateCalls`（路径落点与形态） | D23                         | 落点空 → 停用；`['path','to']` / `['navigate','router.push',…]` |
| `styles`     | `modulePatterns: string[]`（正则）                             | D16 · D17                   | `['\\.module\\.css$']`                                          |
| `data-layer` | `queryKeyFrom` / `queryKeyProps`（键落点与属性名）             | D22                         | 落点空 → 停用；`['queryKey']`                                   |
| `call-sites` | `groups: [{ name, apis, in }]`（一组一类调用 + 各自落点）      | S38                         | 项目声明（`callSites([…])`）                                    |
| 其余面       | 各自的落点 / 形态字段                                          | 见 §7.1 与 §7.4             | 由范式或 `designSystem()` 提供                                  |

两条纪律：

1. **默认值只有一处**（`src/data/face-forms.ts`）：范式角色表写 `modules/{domain}/routes.{ts,tsx}`，
   规则与 kit 都从这张表取 —— 以前是"角色表认 `.ts`，规则只认 `.tsx`"，两处一漂就误报。
2. **空清单是声明，不是"没配"**：`routeFiles: []` = 文件路由（没有 per-domain 出口文件）、
   `modulePatterns: []` = 没有组件样式文件（Tailwind / CSS-in-JS）—— 依赖它的规则**不判**，
   而不是拿默认形态去硬判（那正是误报的来源）。域根散件（S03）例外：真的没有入口文件时**照报**，
   否则 S01 已把域根让给 S03，域根就成了没有规则看着的地方。

**（2.1.1）词汇与角色表必须一起改**（S03 会盯着）

自定义入口名（`reactRouterKit({ routeFiles: ['router.ts'] })`）**只改一半是不够的**：角色表也得认它
（`overrides.addRoles` 追加一份 `slot: 'routes'` 的角色）。原因不是"规矩"，而是实现约束：

- 没有角色的文件**不进解析**（`collectSources` 只解析命中角色的文件 + 契约域外文件），
  于是它的 import 在图上不存在 → S15③ 会以为 view 没人引用、S04 / S05 看不到入口侧的跨域引用。
- 与其让这三条规则各报一句误导的错，**S03 直接说清**：
  `域入口 router.ts 不在目录契约内：角色表里没有它的角色`（名字在词汇里、却落在 `scan.missing` 里）。
- **反向也一样**：角色表里 `slot: 'routes'` 的文件若不在词汇里（比如入口搬走以后留了个 `routes.tsx`），
  S03 报 `… 被角色表当作域入口，但方案面声明的入口是 …：词汇与角色表不一致` —— 同一件事的两处真相必须收敛。
- 改好角色表后一切恢复：S03 / S04 / S05 / S14 / S15② **存在性与聚合都按词汇判**（不看角色 slot），
  S15③ 按"入口是否真的进了图"判。

夹具把两头都钉住了：`route-custom-vocabulary`（kit + 角色表，零发现项）与
`route-custom-vocabulary-gap`（只改 kit，S03 报角色缺口）。

**（3）范式不变量（明确不配置）**

| 不变量                             | 为什么不能配                                                 |
| ---------------------------------- | ------------------------------------------------------------ |
| 三根角色划分（装配 / 业务 / 共享） | 路径可映射，**角色不可省**；省了就没有「一句话 import 规则」 |
| 唯一出处、依赖单向、无环、退路不留 | 三条公理本身                                                 |
| 目录白名单 / 深度 / 槽位封闭       | 结构不可被发明                                               |
| 域间零依赖、公开面唯一入口         | 模块化的定义                                                 |
| 红线只落 L1–L3、禁内联豁免         | 零误报与不可绕过性的保证                                     |

**（3.1）面清单是开放的（E2）**

引擎**不再枚举所有适配器面**：它只预注册「自己或框架包有消费者」的核心面（`i18n` / `metrics` / `ui-kit`，
字段白名单在 `engine/adapters.ts` 的 `CORE_FACET_FIELDS`），**新面由预设用 `defineFacet` 登记**：

```js
// presets/router-kits/react-router.ts —— 面名 + 字段白名单 + 能力根名都是数据
defineFacet('router', {
  fields: ['packages', 'routeFiles', 'examples'],
  capabilityRoot: 'router',
})
export const reactRouterKit = () =>
  defineAdapter('router', { id: 'react-router', packages: [...], routeFiles: [...DEFAULT_ROUTE_FILES] })
```

加一个面 = 预设里加一行 + **消费它的规则**（否则就是"声明了没人读"，本仓按纪律不留空声明），引擎零改动。
开放的是「面」，不是校验：字段白名单照旧强制、未登记的面照旧报错、同一个面两份定义报错（面定义只能有一处真相）。
公共 API：`facetNames()` / `facetSpec()` / `facetOfCapabilityRoot()`（原 `FACETS` 常量已删）。

**（4）v1 明确不支持（不假装「配置即可」）**：元框架 Vue / Svelte；文件路由（Next / Remix / Nuxt）下的域结构规则
（能声明 `router.routeFiles: []` 让 S03 / S04 / S05 / S14 / S15 里的入口相关判定停判，但**域结构本身仍按三根范式判**，
文件路由是另一套角色表，不在 v1）；monorepo 多包；CSS-in-JS（`modulePatterns: []` 只是让 D16 / D17 停判，
不是支持它的写法）；**位置参数形态的缓存键**（`useSWR('/api/crews')` 那种第一个实参就是键的写法：
D22 只认**具名属性**（`queryKeyProps`），位置参数要另加一种形态字段才谈得上支持；在那之前
`queryKeyFrom` 声明了也只覆盖具名属性那一半）；TS 对象令牌；JS-only 项目。每项在文档里写「不支持」而不是「可配置」。

### 7.3 两处真相的收敛（已实现）

P01 依赖白名单与 `AGENTS.md` 选型表不能各写一份；目录契约与 `ARCHITECTURE.md`、环境约定与 `THEME-ARCHITECTURE.md` 同理。规则：

- **`arch.config.mjs` 是唯一机读真相**（选型白名单、层表、阈值、角色表、落点参数、例外）。
- 各文档中对应的块用**标记包起来**（`<!-- arch-guard:begin deps -->` … `<!-- arch-guard:end deps -->`），由 `--render-docs` 渲染。
- CI 加 `--check-docs`：渲染结果与文件不符即报错 —— 文档漂移变成可判定红线。本仓 `pnpm check` 已接。
- **登记的块**（`src/engine/docs.ts` 的 `DOC_BLOCKS`，块名即登记名）：`deps` · `thresholds` · `layout` · `structure` ·
  `scan-scope` · `roles` · `params` · `exceptions`。**块名拼错直接报错**（否则"文档已同步"是假象）；
  未闭合 / 不配对 / 嵌块同样是错误；没有任何块时明确说"没有块"而不是安静通过。

### 7.4 适配器通信协议

**结论：适配器是数据，不是插件。通信是单向契约 + 能力协商，引擎从不反向调用适配器。**

**（1）三条腿**

| 方向          | 机制                                                                          |
| ------------- | ----------------------------------------------------------------------------- |
| 适配器 → 引擎 | 工厂函数返回**纯数据对象**，经 `defineAdapter(面, spec)` 校验并冻结           |
| 适配器 → 规则 | 规则只读 `ctx.adapters.<面>`，不读 raw config                                 |
| 引擎 → 适配器 | **不存在**：无回调、无 hook、无生命周期；适配器不能执行项目代码、不碰文件系统 |

**（2）能力协商（「未声明即不注册」的实现）**

每条规则声明 `requires`（能力路径），registry 按适配器实际声明注册：

```ts
// src/packs/core/rules/design-vendor.ts
export const vendorSelectorConfined = createRule({
  id: 'D10',
  domain: 'design',
  level: 'L1',
  title: '组件库选择器只许在 vendor 目录',
  requires: ['uiKit.vendorSelectors'],
  run: (ctx) => ctx.adapters.uiKit.vendorSelectors /* … */,
})
```

```ts
// src/engine/registry.ts（形状示意）
const enabled = RULES.filter((rule) =>
  (rule.requires ?? []).every((cap) => hasCapability(config, cap)),
)
const skipped = RULES.filter((rule) => !enabled.includes(rule))
```

未满足能力的规则**跳过并在 `--report` 里明列**（「因能力未声明而停用：D10 / D10b / P05」）—— 避免「以为在跑、其实没跑」这种最危险的静默失能。

**（3）`defineAdapter` 的校验（专治静默失能）**

| 校验                                              | 挡住的失败模式                                                                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 字段白名单，未知字段即报错                        | 拼错 `vendorSelector`（少个 s）不会静默不生效                                                                                                  |
| 类型 + 正则可编译性                               | 非法正则不进入引擎                                                                                                                             |
| 冲突检测：两个适配器声明同前缀                    | antd 与 element 同时声明 `.ant-`                                                                                                               |
| 一致性：声明的结构与项目事实对齐（运行时）        | `routers.mode='code-based'` 但没有 `routes.tsx`；`packages` 不在 `package.json`（P04）                                                         |
| 一致性：声明的能力与范式对得上（注册期 / 报告期） | 范式没有槽位语义（library / fsd）→ S13 **明列停用**（`requires: ['structure.slots']`）；配了 `viewLines` 但没有页面级角色 → 报告自述它不会生效 |
| `specVersion` 兼容性                              | 搬到别的仓库后契约不兼容                                                                                                                       |

**（4）适配器自带样例（可证伪）**

模式类字段必须给命中/不命中样例，`--self-test` 直接跑：

```js
examples: { vendorSelectors: { hit: ['.ant-btn'], miss: ['.my-card'] } }
```

否则适配器写歪了正则没人知道 —— 与规则 fixtures 同等要求。

**（5）用户只填数据，要逻辑就贡献内置适配器**

配置里**不能写函数**。遇到数据表达不了的结构，在字段里声明形态（如 `icons: { from: ['…'] }`）；确实需要判定逻辑时，把适配器作为**内置适配器**贡献进引擎（随引擎分发、经评审、带 fixtures），而不是往项目配置里塞代码。三条理由：

1. **可判定性** —— 适配器若能执行任意逻辑，就无法证明规则仍只落 L1–L3；
2. **可自检 / 可序列化** —— 数据才能被 schema 校验、被报告展示、被 diff 评审、被逐字段复用；
3. **安全** —— 配置不执行项目代码，不需要沙箱。

**（6）各面可组合、不互斥**：Tailwind + antd 混合很常见，`styles.kind='tailwind'` 与 `uiKit.vendorSelectors` 同时生效；registry 按能力并集注册。

### 7.5 可扩展性三层：配置 / 适配器 / 框架包

换 Vue 不是「再加一个适配器」—— 元框架（React ↔ Vue ↔ Svelte）比适配器高一层，因为**换元框架要换 parser 和规则集**。三层职责：

| 层              | 换什么           | 形态                                        | 举例                                                                    |
| --------------- | ---------------- | ------------------------------------------- | ----------------------------------------------------------------------- |
| **配置**        | 项目专有事实     | 数据表                                      | 路径、令牌前缀、阈值、白名单                                            |
| **适配器**      | 同一元框架内的库 | **纯数据表**（§7.4）                        | antd ↔ MUI、Zustand ↔ Jotai、CSS Modules ↔ Tailwind、i18next ↔ vue-i18n |
| **框架包 pack** | **源码形态**     | **代码**（随引擎分发、经评审、带 fixtures） | `tsPack` · `reactPack`（v1 共用规则集）、Vue pack、Svelte pack          |

**pack 的职责**（决定「换源码形态」的边界）。**v1 的实况**：两个 pack 都从 `packs/core/rules/` 取规则 ——
还没有任何语言专属的已实现规则，所以差异只在 `framework`（扩展名分派）与报错文案；

职责清单（Vue/Svelte 落地时要各自补齐）：

- **parser**：TS/React pack 都用 `ts.createSourceFile`（按扩展名选 `ScriptKind`，见 `facts.ts`）；Vue pack = `vue/compiler-sfc`（template / script / style 三块）
- **角色表变体**：文件形态判据（`views/*.vue`、`<script setup>`、SFC 天然 default export）
- **规则集变体**：语言相关规则换实现（JSX 裸文本 → 模板插值；`use*` hooks → composables；SFC `<style scoped>` 是新规则）
- **fixtures**：pack 自带违规 / 合规样例

**跨 pack 复用、无需重写的部分**：三条公理、10 个原语（分类词汇，见 §3.1）、L1 全部规则、L3 图规则（import 图 / 域隔离 / 公开面 / 可达性 / 唯一出处）、CSS 与令牌 / i18n 资源 / `package.json` 类 L2 规则、豁免通道与三条元自检。

**加一个 Vue pack 的量级**：SFC parser ~350 行 + 角色表变体 ~80 行 + React 专属规则替换（S13 / C01 / H06 等约 10 条）+ Vue 专属规则（模板插值、scoped 样式约 6 条）+ fixtures ~30 个文件 ≈ **半个引擎**。所以 Vue 不进 v1；但 **pack 边界必须在 v1 就划出来**（现在已划：`packs/core/rules` 是共享规则、各自 pack 的 `rules/` 是语言专属规则的家），否则将来加 Vue 是重写而不是加法。

---

## 12. 风险与取舍

| 风险                            | 应对                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 误报毁掉门禁公信力              | 红线只落 L1–L3；每条规则有 fixtures；不确定的降 warn 或不写                                              |
| 迁移面大（三根拓扑 116 import） | 机械 codemod + type-check 全量验证；或退成「平铺但同样严格」（代价：域内 import 规则从一句话变回矩阵）   |
| CSS 扫描器覆盖面                | v1 声明支持范围（注释、@规则、块、变量、composes）；超范围（嵌套、`@layer`、CSS-in-JS）走 postcss 适配器 |
| 规则太严 → 大家刷 `exceptions`  | 零容忍（没有基线可刷）；例外必须指名规则 + 写理由 + 可设到期 + 每次运行点名                              |
| 门禁自身维护成本                | fixtures + 三条元自检，规则改动必须有回归                                                                |
| 门禁与文档漂移                  | 约定即配置：人读 `ARCHITECTURE.md`，机读 `arch.config.mjs`，同源生成                                     |

---

## 14. 已知缺口（未实现）

**只列还没做的。**（`--format=github` / `--stats` / `--verify-deps` 的**本地对账部分** / `definePack` / config 的 `specVersion` 均已落地，从本表移除）
已落地的能力见 [`CHANGELOG.md`](../CHANGELOG.md)，进度见 [`README.md`](../README.md) 的 Roadmap。

| ID   | 缺口                                                                                                                                                                                                                                                                                                                                | 影响                                               |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| R1   | **已拍板（方案 c，见 PARADIGM §6.3）**：跨域组合一律提升到 `shared/components/common`（业务中立组合件）或 `shared/api`（数据契约），由 `app` 组合；**给域开第二个公开面 `index.ts` 的方案已否**（深模块会变成两个出口）                                                                                                             | —                                                  |
| R4   | **已解决**：例外已是规则级 + 必写理由 + 可设 `expires`（过期即红），见 §6.6                                                                                                                                                                                                                                                         | 正当的永久例外会被记成"存量债"，语义腐败           |
| R6   | 有规则级 `exceptions`，但没有「生成代码必须带 `@generated` 标记」的可证伪要求                                                                                                                                                                                                                                                       | 豁免可以被随意扩大                                 |
| D 域 | **14 条已落地**（D03–D08 / D10 / D10b / D11 / D16 / D17 / D21 / D22 / D23：色值唯一 / 令牌闭合 / 死令牌 / 明暗双份 / 对比度 / storage key / vendor 边界与反向封闭 / 无框架残留 / 样式落点 / CSS Module 双向契约 / 声明与事实对账 / 缓存键唯一出处 / 路由路径唯一出处）；**D01 · D02 · D09 · D12–D15 · D18 已委派后删除**（见 §4.9） | 委派出去的那半宿主要自己装并配好；没装等于失去覆盖 |
| C 域 | **6 条已落地**（C02–C07：键存在 / 多语言一致 / 一文件一命名空间 / 分片聚合 / 死键 / 声明与资源对账）；C01 裸文案委派给 `eslint-plugin-i18next`                                                                                                                                                                                      | 动态键（`t(`ns.${x}`)`）只按静态前缀放行，不做求值 |

## 16. 选型纪律：优先成熟开源方案（反造轮子）

**问题**：「该不该用 dayjs / commander」是 L5 判断；直接判「是不是轮子」不可判定，会变成噪音。

**解法**：只钉可判定的后果，四类证据 + 两档强度。

### 16.1 依赖清单

| 数据         | 位置                                          | 说明                                                                                                                                                                                                    |
| ------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 能力表       | `arch.config.mjs` 的 `deps({ capabilities })` | 能力 → 首选方案；**没登记 = 没批准**（fail-closed）                                                                                                                                                     |
| 手工轮子指纹 | `src/data/wheel-fingerprints.ts`              | 强指纹 / 弱指纹 / 库 API 名 / 推荐写法；纯数据，引擎零库名                                                                                                                                              |
| 组件库指纹   | `src/data/kit-fingerprints.ts`                | 同上，用于框架残留与换库验收                                                                                                                                                                            |
| **指纹覆盖** | `deps({ fingerprints })`                      | 项目对某个能力**加 / 删**强指纹与弱指纹、改 API 名清单、放宽 `allowOwn`（R-73）；能力名拼错或 pattern 写不成正则 → 配置阶段直接报错。**首选方案不在这里**（那是 `capabilities` 的活，一个事实一个出处） |

**`--verify-deps` 只做本地对账**（适配表声明的包 vs `package.json`）：门禁该保证的是
「声明的包与装的包是不是一回事」—— 「这个包成不成熟」是评审判断（L5），不进红线。

### 16.2 规则

| ID  | 红线               | 判据                                                                                                                   | 等级 | 级别  |
| --- | ------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---- | ----- |
| P06 | 能力必须用登记方案 | 强指纹命中 ∧ **该文件**没有在用首选方案（需要依赖的能力看 import；`platform: true` 的能力没有 import 可查 → 命中即报） | L2   | error |
| P07 | 疑似自造轮子       | 弱指纹命中 ∧ 自研导出/函数名与 `apiNames` **精确同名**（大小写不敏感，一个即可）                                       | L2   | warn  |

> **逐条覆盖**：能力条目标了 `allowOwn: true`（query-string / validation / debounce-throttle）时，
> P06 的命中**降级为 warn**（`Finding.severity` 覆盖，`severityOf()` 是唯一读取点）—— "允许自研，只提示"。
> **其他编号的去向**（本表只列本体真在跑的）：P01 / P02 / P04 / P05 / P11 见 §5.2 与 §7.1；
> **P03（幽灵依赖）与 P08（能力库死依赖）已委派** knip / depcheck（适配表层的反向检查是 **P11**，本体实现了）；
> **P09 并入 P06**（平台内置能力就是 `platform: true` 的条目，不再单独立规则）；**P10 是 P01 的 fail-closed 表述**。

### 16.3 为什么这不误伤「写工具函数」

1. 只对**已知能力**生效：业务特有逻辑（领域 ID、专用计算）不在指纹表里，永远不管。
2. 两档证据：形态无歧义的才单证据报错；可能巧合的（弱指纹）必须叠加命名指纹，且只 warning。
3. `allowOwn: true` 的能力（query string、debounce、validation）**降级为 warn** —— 注意是"报告里真的降级"
   （`Finding.severity`），不是只往 hint 追加一句话。
4. 需要零运行时依赖的项目用**规则级例外**逐条声明（`exceptions`），理由写进配置且每次运行点名。

### 16.4 落地顺序

已落地 P01/P02/P04–P07/P11/P12；**P03（幽灵依赖）/ P08（声明但未使用）按 §4.9 委派给 knip · depcheck，不在本体实现**；
P09 并入 P06、P10 是 P01 的 fail-closed 表述，都不另立规则；剩余部分见 [`README.md`](../README.md) 的 Roadmap。

## Comments

- 2026-09-23 初稿：由多轮讨论收敛而成。核心取舍 —— **用「可判定性等级」约束规则集的表达力**，宁少勿滥，保证门禁零误报且能长期存活。
- 2026-09-23 补充 §7.1 UI 组件库适配：组件库降为可选、可替换的配置轴（适配表 + 指纹表），支持「用 antd / 换库 / 不用库」三种形态；引擎与预设禁止出现具体库名，由元自检强制。
- 2026-09-23 补充 §7.2 / §7.3：把同类问题一次性清查为 16 项可替换面（T1 五个建成适配器：数据层、路由、样式、i18n、UI 组件库），并划清「可替换面 vs 范式不变量」；同时消除选型表等两处真相（文档管理块 + `--check-docs`）。
- 2026-09-23 补充 §7.4 适配器通信协议：确定「适配器是数据不是插件」—— 单向数据契约 + 能力协商（`requires` 未满足则不注册并明列 skipped），`defineAdapter` 字段白名单校验防静默失能，适配器必须自带命中/不命中样例，用户配置禁写函数。
- 2026-09-23 补充 §7.5 可扩展性三层（配置 / 适配器 / 框架包）：明确 Vue / Svelte 属 **pack 层**（换 parser 与规则集，约半个引擎），不是适配器能解决的；v1 只交付 React pack，但 pack 边界现在就划出来，将来加 Vue 是加法而非重写。
- 2026-09-23 补充 §14 架构自审：18 项（P0 必修 R1–R5：跨域组合落点、解析失败 fail-closed、fixer 与棘轮冲突、第三豁免通道、锚点形态；健壮性 R6–R12；扩展性 E1–E6）。**R1 / R3 / R4 改动既有决定，待拍板后再改正文。**
- 2026-09-23 补充 §6.1.1 解析后端选型：确定 TS Compiler API parser-only（零新增依赖）；**规则只消费归一化事实模型（facts），不直接消费 TS AST** —— 换 parser 只重写 pack 的 parse/事实提取层，规则不动；Vue/Svelte pack 用各自框架自带的编译器，保持零新增依赖。同时记录 fail-closed 所需的语法诊断只能走 `transpileModule` 或非公开字段，必须由 fixtures 锁住行为。
- 2026-09-23 补充 §6.8 检测范围（scope）：确立 **scope 只过滤报告、不过滤正确性** —— facts 按文件缓存（增量），图与全局谓词每轮全量重建（防 stale-cache 假绿）；支持 `full/changed/staged/since` + 路径/域/规则/等级/严重度/格式筛选；不可归属的全局违规默认仍然失败，禁止静默降级与静默丢弃；pre-commit 跑 index blob；CI 必须 full。据此把 R7 从"缺口"改为"已设计"。
- 2026-09-23 补充 §15 门禁本体的归属与抽取：本体收进 `tools/arch-guard/` 单目录（含自带 `package.json`、唯一导入面 `index.mjs`、通用范式 `PARADIGM.md`），项目只留 `arch.config.mjs` / `arch.baseline.json` / `ARCHITECTURE.md`；确立本体自包含三条可机检不变式 P1–P3（只依赖 `node:*`+`typescript`+本体相对路径、无项目字面量、项目事实只经 `--config`）；抽取时只改 config 一行 import，不引入 workspace。`scripts/arch-baseline.json` → `arch.baseline.json`，范式文档 → `tools/arch-guard/PARADIGM.md`。
  **（已过时，勿照做）** 本体后来独立成 `@arch-guard/core` 并以 npm 包发布：源码在 `src/`（TS，构建产物 `es/`），导入面是包名 `arch-guard/presets`，不再是单目录复制。现行口径见 §6.2 与本文件开头。
