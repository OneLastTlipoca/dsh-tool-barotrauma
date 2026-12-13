# 更新日志

版本号遵循[语义化版本](https://semver.org/lang/zh-CN/)，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

---

## [0.7.0] — 2026-12-13

全面升级为主流 Agent Harness 通用包（零第三方运行时依赖），并落地 Barotrauma **v1.15.38.1** 自定义 `ItemComponent` 扩展 Mod 实战中暴露的全部 P0~P3 修复：

### 重大新增：主流 Harness 通用化

- **彻底剥离 `@deepseek-ai/*` 运行时依赖**：内置轻量结构兼容类型与 `defineTool`，编译后的 `lib/` 与 `bin/barotrauma-mcp.mjs` 实现 0 第三方运行时依赖，`tsconfig.json` 移除本机硬编码路径，clone 后直接 `npm install && npm run verify` 即可构建。
- **官方标准 MCP Stdio CLI (`bin/barotrauma-mcp.mjs`)**：在 `package.json` 暴露 `dsh-tool-barotrauma` 与 `barotrauma-mcp` 两个 CLI 命令，支持 `npx -y dsh-tool-barotrauma` 一键接入 **Claude Code / Codex CLI / Cursor / Windsurf / Cline / Gemini CLI / VS Code**，并保留 DSH 原生 Cordis 插件 100% 兼容（`peerDependenciesMeta` 标为 `optional`）。
- **多端插件与开放技能资产**：随包附带 `.claude-plugin/plugin.json`、`.mcp.json`、`antigravity/plugin.json`、统一 `rules/AGENTS.md`、`skills/barotrauma-modding/SKILL.md` 及跨端安装同步脚本 `scripts/install-harness.mjs`。

### 修复（1.15.38.1 原生组件实战实证）

- **[P0] 修复 `src/scripts.ts` 原生插件工程生成损坏**：修复模板字符串单反斜杠被吞导致的 `.props`/`.projitems` 路径错误（统一改用 MSBuild 正斜杠）；注入 `1.15.30+` 强制校验的程序集元数据（`Version` / `AssemblyVersion` / `Company` / `Authors` / `<AssemblyMetadata Include="GameVersion" />`），彻底消除 `MissingMetadata` 拒载。
- **[P0] 修复 `PluginServiceProvider.GetService<T>()` 过早调用**：由 `static readonly` 字段初始化移至 `Init()` 内获取并在 `Dispose()` 置空，避免在 `Activator.CreateInstance` 阶段触发 Transient Service 异常。
- **[P0] 修复 `barotrauma_translate` 三处严重缺陷**：
  1. 查重集合改为仅取当前目标语言文件（解决写入第二门语言时全部误跳过）；
  2. 新建语言文件改按原版规范命名（如 `English.xml`、`SimplifiedChinese.xml`）；
  3. 自动清洗部分 MCP 宿主给含 `.` 动态对象键附加的首尾引号并严格校验 XML 标签名，补全结构化 `entries: [{ key, text }]` Schema。
- **[P1] 增强 `barotrauma_gen_csharp`**：补齐 `<EnableDefaultCompileItems>false</EnableDefaultCompileItems>` 与 `<CopyLocalLockFileAssemblies>false</CopyLocalLockFileAssemblies>`；新增 `referenceMode="local"` 本地离线引用（含 `1.15.38.1` 必需的 `XNATypes.dll` 与 `Lidgren.NetStandard.dll`）、`platforms` 按平台生成 `PluginInfo.xml`、以及 `template="item_component"` 自定义 `ItemComponent` + `IItemComponentRegistrar` 扩展脚手架。
- **[P1] 增强 `barotrauma_validate` 与 `src/pack-io.ts`**：修复 `checkXmlStructure` 漏检标签间隙非法 `<`；扫描 XML 自动跳过 `bin`/`obj`/`node_modules`；新增原生插件 DLL 元数据静态检查（`PLUGIN_METADATA_MISSING`）、自定义组件误放 `CSharp/` 告警（`CUSTOM_COMPONENT_NEEDS_VANILLA_PLUGIN`）及武器 `<Crosshair>` 缺少 `drawhudwhenequipped="true"` 提示。
- **[P2] 增强 `barotrauma_detect_env` 与 `barotrauma_gen_item`**：已装 Mod 清单支持识别 1.15.30+ `PluginInfo.xml`（区分 `Native C#` 与 `LuaCs C#`）；耐久弹匣模板改用 `<Conditional condition="gt 0.1" />` 两段式精确扣发防溢发。
- **[P3] 新增零依赖回归测试套件**（`tests/regression.test.mjs`），清理 `功能说明.md` 过时描述与重复段落。

---

## [0.6.1] — 2026-12-02

全面对齐《潜渊症》**v1.15.34.1（DLC Companion Update + Home & Harbor Expansion）** 官方源码（`FakeFishGames/Barotrauma@96009ea`）与新版 `BaroModDoc`：

### 新增

- **新增第 18 个工具 `barotrauma_gen_item_extension`**：生成 `1.15+` 官方非覆盖式 `<ItemExtensions>` 扩展文件（支持 `light` / `status_effect` / `custom` 预设及 `items` / `tags` / `identifier` 三种匹配模式），自动登记 `<ItemExtensions>`。
- **`barotrauma_gen_csharp` 与 `barotrauma_create_mod` 新增 `style="vanilla"`（并设为默认）**：生成官方 1.15.30+ 原生 C# 插件骨架（`IBarotraumaPlugin` + `PluginInfo.xml` + `.NET 8` `PluginSrc/` 项目结构，对照 `FakeFishGames/BaseBaroPlugin`）；兼容保留 LuaCs `legacy` / `modern`。
- **`barotrauma_create_mod` 支持 `dependencies` 参数**：可直接生成 `1.15.30+` `<Dependency>` 依赖声明。
- **`barotrauma_publish` 代码模组提示**：检测到 `PluginInfo.xml` / `CSharp/` 时自动提示官方新规（code mod 不可由服务端直连下载，必须发布到创意工坊且需 Release 全平台编译）。

### 修复与更新

- **内容类型表更新（[xml.ts](src/xml.ts)）**：补齐原版 1.15.34.1 新增的 `ContainerTag`、`DisembarkPerk`、`ItemExtensions`、`PluginInfo`、`Slideshows`、`NonPlayerSubmarine`、`MapCreature`、`None` 以及 DLC 动态内容类型（`PurchasableOutpostModules`、`EconomySettings`、`OutpostResources`、`Technology*`、`OutpostSwappableInfo`、`OutpostCatalog`）；对已弃用的 `TraitorMissions` 给出 `FILELIST_DEPRECATED_TYPE` 提示。
- **闭集枚举与组件表更新（[schemas.ts](src/schemas.ts)）**：
  - `StatusEffect.ActionType` +3：`OnTreatment`、`OnEquippedAsProsthetic`、`OnLatched`；
  - `StatusEffect.TargetType` +2：`LinkedItemComponent`、`ParentLinkedItemComponent`；
  - `StatTypes` +1：`AimWobble`；
  - `EVENT_ACTIONS` 移除已废除的 `SetTraitorEventStateAction`，补齐 11 个原版动作 + 22 个 DLC 动作；
  - `ITEM_COMPONENT_ELEMENTS` +8：`SwappableProsthetic`、`TurretAmmo`、`SelectiveColliderComponent`、`InheritConditionFromLinkedWall`、`LinkedControllerCharacterComponent`、`ConnectionSelectorComponent`、`PowerPriority`、`GrowableResourceGeneratorComponent`。
- **升级合作者词表 [vocabulary.ts](src/vocabulary.ts)**：从新版《渊深xml翻译工具》提取更新，词表扩充至 **元素名 205（+93）/ 属性名 597（+80）/ 枚举值 432（+80）/ 白名单属性 16（+3）**，补全职业（`Jobs`）、天赋树（`TalentTrees` / `Talents`）、命令（`Orders`）等词条。
- **重建 [known-names.ts](src/known-names.ts)**：合并 v1.15.34.1 `Content/` 与 `DLC/Home & Harbor/Content/` 的 690 个非文本 XML（11,767 元素名 / 4,001 属性名 / 1,793 枚举值）。
- **校验器升级（[validate.ts](src/validate.ts) / [pack-io.ts](src/pack-io.ts) / [util.ts](src/util.ts)）**：支持 `<Dependency>` / `<FileGroup>` / `%ModDir:<dep>%/` 跨包引用解析与校验；支持 `DynamicallyLoadedFile` 插件动态类型降级提示；识别 `<ItemExtensions>` 与未编译 `PluginSrc/` 的 DLL 占位（`PLUGIN_ASSEMBLY_NOT_BUILT`）。
- **环境探测修复（[env.ts](src/env.ts)）**：支持探测 Steam 工坊插件版 `LuaCsForBarotrauma`（`workshop/content/602960/2559634234`），排除仅有残留 `SettingsData.xml` 的旧目录误报；修复 `hasPreview` 识别 `PreviewImage.png`。

---

## [0.5.0] — 2026-10-17

### 新增

- **`barotrauma_gen_item` 新增 `kind="tool"`** —— 工具型物品（焊接工具、灭火器一类）。
  结构依据**原版** `Content/input.xml` 的 `weldingtool`（行 12693）与 `extinguisher`（行 12973），
  以及官方 ItemComponents 的 RepairTool 页（22 条属性）。

  可配置：`range`、`barrelPos`、`structureFixAmount`、`fireDamage`、`extinguishAmount`、
  `waterAmount`、`repairThroughHoles`、`ignoreCharacters`、`hitItems`、`repairMultiple`、
  `fuelTag`、`toolSkillLevel`。

  `fuelTag` 非空会生成 `<RequiredItems type="Contained">`（工具需要燃料）—— 这是原版焊接工具的写法：
  `<RepairTool>` 内部可以挂 `<RequiredItems>`、`<RequiredSkill>`、`<ParticleEmitter>`、`<sound>`。
  灭火器一类不需要燃料，传 `fuelTag: ""`。

### 修复

- **`AMMO_CONTAINER_MISSING` 误报工具类物品** —— `<RequiredItems type="Contained">` 有两种语义：
  武器的弹药、工具需要的燃料。原检查不区分，会把焊接工具误判成"缺 ItemContainer"。
  现在要求同一物品**同时存在 `<RangedWeapon>`** 才做该检查。
  全量 32 个真实内容包上，该类问题从 1 条降为 **0**。

---
## [0.4.0] — 2026-10-17

首个公开发布。**17 个工具**覆盖潜渊症 mod 的完整制作流程，零外部服务依赖。

### 新增

**探测与规划（3）**
- `barotrauma_detect_env` — 探测游戏目录、版本、Steam 库分布、LuaCsForBarotrauma 是否安装、LocalMods 已装 mod 清单
- `barotrauma_plan` — 生成制作方案（标识符前缀、要生成的文件、里程碑、风险清单）
- `barotrauma_create_mod` — 创建内容包骨架（filelist、物品/事件 XML、本地化、Lua/C# 入口、RunConfig）

**内容 XML（4）**
- `barotrauma_gen_item` — 物品生成，6 种：远程武器（自动配套弹药与弹丸）、近战武器、弹药、消耗品、穿戴装备、材料
- `barotrauma_gen_affliction` — 状态效果定义
- `barotrauma_gen_character` — 角色/怪物定义
- `barotrauma_gen_event` — 随机事件三件套（EventSprites / ScriptedEvent / EventSet）

**脚本（2）**
- `barotrauma_gen_lua` — LuaCsForBarotrauma 的 `Hook.Add` 钩子骨架
- `barotrauma_gen_csharp` — `ACsMod` 内存脚本骨架（含 CSharp/RunConfig.xml）

**本地化（2）**
- `barotrauma_scan_l10n` — 声明式识别需要本地化的条目并报告缺哪些语言
- `barotrauma_translate` — 只写**调用方提供的译文**；绝不自动编造；已有键不覆盖

**校验与发布（6）**
- `barotrauma_validate` — 内容包校验（详见下节）
- `barotrauma_convert_names` — 元素名/属性名/枚举值的中英互转（格式保真）
- `barotrauma_describe_component` — 查询 85 个物品组件的官方属性表（609 条）
- `barotrauma_gen_icon` — 生成物品图标 / 事件插图
- `barotrauma_pack` — 打包成可分发 zip（自带 store 模式写入器，不依赖外部压缩工具）
- `barotrauma_publish` — 生成创意工坊发布文案与检查清单（上传统计须在游戏内完成）

### 校验器覆盖

| 检查族 | 代码 | 级别 | 依据 |
|---|---|---|---|
| filelist 与实际文件一致性 | `XML_NOT_REGISTERED` | major | 实测 |
| filelist 子元素名是否为官方内容类型 | `FILELIST_UNKNOWN_TYPE` | **blocker** | 官方 ContentPackages·File list |
| identifier 重复 | `DUPLICATE_IDENTIFIER` | **blocker** | 官方 Troubleshooting：会**禁用整个 mod** |
| 属性重复 / 多根元素 / 引号不成对 / 标签不配对 | `XML_DUPLICATE_ATTRIBUTE` 等 | blocker~major | 官方 XML 页硬约束 |
| 贴图音效引用缺失（含 `Content/` 原版） | `ASSET_MISSING` / `VANILLA_ASSET_MISSING` / `ASSET_CROSS_MOD` | major | 实测 |
| 本地化缺口 | `L10N_MISSING` / `L10N_EMPTY` / `L10N_DUPLICATE_KEY` | major~minor | 官方 Item / Character / Afflictions / Text 页 |
| `<conditional>` 运算符 | `CONDITIONAL_UNKNOWN_OPERATOR` | major | 官方 Conditional 页全表 |
| StatusEffect 的 type / target | `STATUSEFFECT_BAD_TYPE` / `STATUSEEFFECT_BAD_TARGET` | major | 官方闭集（游戏实测 ∪ 文档） |
| Item 的 category | `ITEM_BAD_CATEGORY` | minor | 同上 |
| 弹药与容器配套 | `AMMO_CONTAINER_MISSING` | major | 实测 |
| 组件名拼写 | `ITEM_COMPONENT_TYPO` | major | 官方 85 个组件名 |
| 属性名 / 枚举值拼写（可选） | `SUSPECT_TYPO_ATTRIBUTE` / `SUSPECT_TYPO_VALUE` | major~minor | 原版名称全集（`checkTypos=true` 时启用） |

### 数据文件

`src/` 下 4 个**生成文件**（已入库，保证 clone 后可直接编译）：

| 文件 | 规模 | 来源 |
|---|---|---|
| `vocabulary.ts` | 元素名 112 / 属性名 517 / 枚举值 352 | 合作者「渊深 XML 翻译工具」的内置词表 |
| `known-names.ts` | 元素名 11,635 / 属性名 3,327 / 枚举值 1,600 | 本机安装的游戏 `Content` 目录 617 个 XML 抽取 |
| `schemas.ts` | StatusEffect type 29 / target 12、Item category 17、StatTypes 82、AbilityFlags 13、EventAction 61 | 游戏实测 ∪ 官方 BaroModDoc |
| `components.ts` | 85 个物品组件 / 609 条属性 | 官方 BaroModDoc 的 `ItemComponents/*` 85 页 |

### 验证情况

- `tsc` 编译零错误；端到端 10 步流程全通（建包 → 物品 → 状态 → 角色 → 事件 → Lua → C# → 本地化 → 校验 → 打包 → 发布）
- 本机 34 个目录 / 32 个真实内容包全量回归：**blocker 级误报 0**
- 校验器误报率校准过程（真实 mod 语料）：

  | 检查 | 校准前 | 校准后 |
  |---|---|---|
  | `ASSET_MISSING` | 185 | 16 |
  | `DUPLICATE_IDENTIFIER` | 152 | 0 |
  | `XML_NOT_REGISTERED` | 80 | 12 |
  | `CONDITIONAL_UNKNOWN_OPERATOR` | 66 | 0 |
  | `VANILLA_ASSET_MISSING` | 44 | 5（21 条改判为 `ASSET_CROSS_MOD`） |

- 名称互转往返对称：58 标签 / 190 属性 / 27 枚举值，**行数 72→72→72 不变**，回译后忽略大小写等于原文
- 在真实 mod 中核实的问题：`XML_DUPLICATE_ATTRIBUTE` 17 条（抽源文件确认）、`AMMO_CONTAINER_MISSING` 1 条

### 已知边界

- **C# modern 写法（`IAssemblyPlugin`）未实测**；`legacy`（`ACsMod`）已在 LuaCsForBarotrauma 1.0.109 上验证可加载
- 物品组件的属性表**尚未接进生成器**（数据已就位）
- 拼写检测默认关闭：基准虽为原版全集，但大量 mod 自有属性与某个原版名只差 1–2 字符，噪声偏大
- 官方组件属性表**不完整**（原版 XML 有用到而表里没列的字段），因此 `describe_component` 只作查询参考，不作"未收录即非法"的判据
- 官方文档标注 v0.17.12.0，比当前游戏版本旧；相关枚举一律取「游戏实测 ∪ 文档」并集
- 官方引擎仓库（`github.com/FakeFishGames/Barotrauma`）未能直接取用，凡只有源码能定性的结论均标注为推断

### 备注

- 项目目录由 `_barotrauma_tool` 更名为 `dsh-tool-barotrauma`
- 公开仓库不收录 `refs/`（第三方派生资料：合作者工具分析、官方文档整段摘录），该目录仅随分发包提供
- `lib/` 不入库，克隆后需 `pnpm install && pnpm build`

---

## [0.3.0] — 2026-10-17

- 新增 `barotrauma_convert_names`（16 个工具）：元素名/属性名/枚举值中英互转，格式保真、值映射受白名单约束、绝不覆盖原文件
- 校验器新增官方封闭枚举检查（`STATUSEFFECT_BAD_TYPE` / `STATUSEEFFECT_BAD_TARGET` / `ITEM_BAD_CATEGORY`）
- 校验器新增 `FILELIST_UNKNOWN_TYPE`（官方 45 种内容类型）、`XML_DUPLICATE_ATTRIBUTE`、`XML_MULTIPLE_ROOTS`
- `DUPLICATE_IDENTIFIER` 由 major 升为 **blocker**，并修正说明（撞 identifier 会禁用整个 mod）
- `<Conditional>` 运算符按官方表修正（移除文档没有、本机也无实例的 `l`/`le`/`g`；保留原版在用的 `ge`）
- 弹药检查同时认单数 `<RequiredItem>`
- 本地化识别补 `descriptionidentifier`、`TranslationOverride`、`Affliction*` 变体
- `Config/`、`Assets/` 改为**仅在存在 `ModConfig.xml` 时**豁免 filelist 登记
- 识别跨 mod 路径 `%ModDir:[MOD NAME]%`
- 事件 `EventSet` 默认 `additive="true"`；新增 `chooseRandom` / `ignoreCooldown` 参数

## [0.2.0] — 2026-10-17

- 修复三类误报：文件名含空格被截断、`folder=`/`path=` 按目录加载的 XML 被判漏登记、`<override>` 与语言键被当成内容条目
- 校验器只在**实际加载**的文件上检查
- 新增 `barotrauma_convert_names` 的数据基础（中英词表）

## [0.1.1] — 2026-10-10

- 首个可用版本：15 个工具，Lua/C# 脚手架、本地化、校验、打包发布
