# S27 全目录口径（判定集合 + 预算选择器 + 与 S26 的关系）

Status: done

## 场景（对应 REQUIREMENTS.md 的 R-185）

- `src/packs/core/rules/` 平铺 36 个规则文件（默认预算 20），`src/packs/` 只有 `core` 一个子项：
  当前 S27 0 命中，门禁全绿。**现在：不报。**
- canonical 的 `src/modules/` 有 25 个域，宿主没声明 S26：当前 S27 只判各域目录，`src/modules` 本身没人判。
  **现在：不报。**
- `src/modules/crews/components/ui/forms/` 有 30 个文件：角色 pattern 只到 `components/**`，
  S27 只数 `components/` 的直属子项，`forms/` 在盲区。**现在：不报。**
- 同一个超限目录用 `--scope=changed` 跑：S27 已标 `global`，但前提是它曾经判过这个目录；上面几类它从来没判过。
  **现在：不报。**

## 背景与问题

S27 现在的判定集合是 `unitDirsOf(role)`：角色 pattern 的目录部分展开成实际目录，然后只数这些目录的
直属子项。R-168 修好了带捕获的角色（`{domain}` 不再当字面段），但没有动"只看根"这层。于是：

1. **嵌套目录全盲**：`src/packs/**` 的角色根是 `src/packs`，`src/packs/core/rules` 再宽也没人判；
   `components/ui/forms` 同理。
2. **容器全盲**：`src/modules`、`src/features`、`src/shared` 这类"只装子目录"的目录没有角色指向它们，
   而 S26 是声明驱动的 —— canonical 不声明 `groupCountLimits` 时域数量没人管。
3. **判定随角色表切法漂移**：角色切得粗，嵌套看不见；切得细，容器看不见。同一个目录树，换一种角色
   切法就换一个结论。
4. **"要判就给那个目录建角色"走不通**：新角色与上层角色重叠会让 `resolveRole` 返回 `ambiguous`
   （报"角色歧义"），只能靠 `exclusive` + 顺序做优先级；那条路还会连带改层号、组与其它规则。

R-169 的默认预算已经把"没人声明的目录"纳入，但只纳入了角色根这一层。本规格把判定集合改成物理目录树。

## 目标

- S27 判**每一个含产品文件的目录**（容器也算），不只判角色根。
- 计数口径不变：直属产品文件 + 含产品文件的直属子目录；`foldersOnly` 只数子目录；
  测试脚手架与 `structure.generated` 不计。
- `DirectoryItemLimit` 增加 `dir` / `glob` 两种选择器（保留 `role`）；优先级：
  `dir` > `role` > `glob` > 默认（同一优先级取最严）。
- `directoryItemLimits` 的合并键改成选择器键（`role:` / `dir:` / `glob:`）；同一选择器在预设与
  `overrides` 之间仍按现有语义覆盖，旧的 `{ role }` 写法不变。
- S26 保持独立：纯组容器可能被两条规则各报一条（两个事实）；不跨规则让位。
- S27 的每个目录级发现项标 `global`，`--scope=changed` 默认仍阻断。
- 0 命中的 `dir` / `glob` 声明进 `declaration-no-match` notice，不静默。
- 本仓、示例、夹具、文档在同一轮同步；CHANGELOG 标破坏性与迁移方式。

## 非目标

- 不做"角色总量 / 递归子树总量"上限：S27 只判每个目录的**直属宽度**；总量是另一个不变量，
  会和 S26 / 组规模建议重叠。
- 不自动拆目录、不生成 `utils` / `common` / `misc`；不新增规则 id / 等级 / 严重度。
- 不改 S26 的组语义、默认值、发现项形态；不引入"规则 A 依赖规则 B 是否在跑"的耦合。
- 不把生成物 / 测试脚手架计入宽度（与 S16 同口径）；生成物由 H13 管。
- 不新增文件级豁免；仍用 `exceptions`。
- 不改 `specVersion`：选择器是向后兼容的增量（旧的 `{ role }` 写法继续有效）。

## 验收标准

- `tests/structure-groups-rules.test.mjs`：
  - 嵌套目录超默认预算必报（锚点在该目录内，且与父目录的发现项可区分）；
  - 容器 `src/sections` 3 个一级子目录 > 默认 2 必报；
  - 测试脚手架 / `structure.generated` 不计：只含它们的目录不判，也不因它们形成子目录；
  - `dir: 'src/modules'` / `glob: 'src/packs/**'` 能放宽；`dir` > `role` > `glob` > 默认；
    同一优先级多份取最严；`max` 平手取 `foldersOnly: false`；`dir` 能盖过同目录的 role 预算；
  - 纯组容器：S27 与 S26 各报一条（`S27` 的 `global: true`），互不抑制；
  - `--only=S27` / `disable: ['S26']` 下纯组容器仍由 S27 报（不留盲区）。
- `tests/structure-declarations.test.mjs`：三种选择器各合法；缺选择器 / 多个选择器 / 非整数 `max` /
  非归一化 `dir` / 空 `glob` 直接报配置错误；`overrides` 能替换预设的同选择器。
- `tests/notices.test.mjs`：0 命中的 `dir` / `glob` 进 `declaration-no-match`。
- 夹具 `__fixtures__/structure-limits`：新增嵌套目录必报（锚点与现有条目不同）× 纯组容器 S26/S27 两条 ×
  测试 / 生成物不计；`exact` 通过。
- `node es/cli.js --stats`：本仓 S27 至少命中 `src/packs/core/rules`（或该目录已拆 / 已配预算后为 0，
  但必须有夹具证明新口径）。
- `pnpm check` 全绿。

## 边界与取舍

- **容器也判**意味着默认 20 会给 `src/modules` / `src/features` 一条红线；这是有意的（R-185 的用户前提：
  任意目录都不能无限膨胀）。天生更宽的容器用 `dir` / `glob` 给预算，不用 `exceptions` 遮。
- **纯组容器**可能同时被 S26 / S27 各报一条：S26 数组数、S27 数总宽度；数字通常相同，但处方不同。
  不跨规则让位（`--only` / `disable` 下会留盲区）；想只留一条就调预算或显式 `dir` 放宽，不靠关规则。
- S26 的 `max` **不会自动成为** S27 的预算：两条规则各读各的声明。纯组容器要让 S26 的 30 生效，
  还要给 S27 配 `dir` / `glob` 30（或者让两边取同一个数）；这是独立规则的成本，换来的是不互相留盲区。
- `role` 预算只覆盖角色单元目录本身，不再覆盖整棵子树 —— 要给子树放宽用 `glob`
  （`src/packs/**` 的语义是"后代"，不含 `src/packs` 本身；基目录用 `dir` 或 role）。
- 根目录 `''` 不判；`srcRoot: '.'` 的项目只判其下的具名目录。
- 生成物不计入宽度：生成物的形状由生成器负责（R-181 同口径）。
- 已知会漏：没有产品记录的空目录（不是问题）；`srcRoot` 之外（不属契约）。
- 被否掉的方案：只判角色子树根（现状，嵌套全盲）；只判角色子树内所有目录（容器仍可能无界，
  依赖 S26 声明）；S27 对纯组容器让位（`--only` / `disable` 下留盲区，且规则间耦合）；
  判"角色总量/递归总量"（会和组规模建议、S26 重叠，且给不出"拆哪个目录"的处方）。
- 夹具注意：父目录与子目录的发现项可能锚在同一个文件上，`expect.json` 按 `rule:file` 的 Set 比对会折叠；
  夹具要用不同锚点或由单测断言条数与正文。

## Comments

- 2026-12-18 设计落盘：全目录 + `role`/`dir`/`glob` 预算；S26 保持独立（不让位、不继承预算）。
- 2026-12-18 落地：本仓 `src/packs/core/rules` 36 先配 `dir: 40`（平铺规则注册表）；按域拆另立，
  不混在本条。夹具新增嵌套目录 + 容器 + S26/S27 两条的样例。
