/**
 * dsh-tool-barotrauma — Barotrauma XML 文本构造。
 *
 * 所有字段名与元素名都来自本机真实 mod 实测（见 `refs/reference.md`），
 * 未取证的字段一律不写，宁缺毋滥 —— 多写一个不存在的属性只会让 mod 加载失败。
 * @module dsh-tool-barotrauma/xml
 */

import { xmlAttr, xmlEscape } from './util.js'

/** XML 声明（真实 mod 全部使用小写 utf-8）。 */
export const XML_HEADER = '<?xml version="1.0" encoding="utf-8"?>'

/** 内容包清单里的一条记录；`tag` 是内容类型元素名，`file` 是相对 mod 根的路径。 */
export interface FilelistEntry {
  tag: string
  file: string
}

/**
 * 内容类型 → filelist 元素名。
 * 实测出现过的 28 种里挑出生成器会用到的；元素名大小写不敏感，这里统一用官方常见写法。
 */
export const CONTENT_TAGS = {
  item: 'Item',
  itemExtensions: 'ItemExtensions',
  character: 'Character',
  randomEvents: 'RandomEvents',
  text: 'Text',
  afflictions: 'Afflictions',
  sounds: 'Sounds',
  particles: 'Particles',
  submarine: 'Submarine',
  pluginInfo: 'PluginInfo',
  other: 'Other',
} as const

export type ContentKind = keyof typeof CONTENT_TAGS

/** 依赖声明（`<Dependency ... />`，Barotrauma 1.15.30+）。 */
export interface FilelistDependency {
  identifier: string
  names?: string
  ids?: string
  steamAppIds?: string
  isOptional?: boolean
  order?: 'None' | 'Above' | 'Below'
}

/**
 * 原版官方内置内容类型（`FakeFishGames/Barotrauma@96009ea` v1.15.34.1 `ContentFile` 子类 ∪ 别名）。
 *
 * 依据源码 `BarotraumaShared/SharedSource/ContentManagement/ContentFile/*.cs`：
 *   - 1.15.x 新增：`ContainerTag` / `DisembarkPerk` / `ItemExtensions` / `PluginInfo` / `Slideshows`
 *   - `NonPlayerSubmarineFile`（`[TypePreviouslyKnownAs("EnemySubmarineFile")]`）同时接受 `NonPlayerSubmarine` 与 `EnemySubmarine`
 *   - `BallastFloraFile`（`[AlternativeContentTypeNames("MapCreature")]`）同时接受 `BallastFlora` 与 `MapCreature`
 *   - `OtherFile`（`[AlternativeContentTypeNames("None")]`）同时接受 `Other` 与 `None`
 *   - `TraitorMissions` 在 `ContentFile.IsLegacyContentType` 中已弃用（跳过并报警告），见 `DEPRECATED_CONTENT_TYPES`
 */
export const VANILLA_CONTENT_TYPES: readonly string[] = [
  // 编辑器创建/编辑
  'Submarine', 'BeaconStation', 'EnemySubmarine', 'NonPlayerSubmarine', 'Outpost', 'OutpostModule', 'Wreck',
  // 核心内容
  'Item', 'ItemExtensions', 'Character', 'Afflictions', 'PluginInfo',
  // 全量内置 ContentFile 类型与别名
  'BackgroundCreaturePrefabs', 'BallastFlora', 'MapCreature', 'CaveGenerationParameters',
  'ContainerTag', 'Corpses', 'Decals', 'DisembarkPerk', 'EventManagerSettings', 'Factions',
  'ItemAssembly', 'Jobs', 'LevelGenerationParameters', 'LevelObjectPrefabs', 'LocationTypes',
  'MapGenerationParameters', 'Missions', 'NPCConversations', 'NPCPersonalityTraits', 'NPCSets',
  'Orders', 'OutpostConfig', 'Particles', 'RandomEvents', 'RuinConfig', 'ServerExecutable',
  'SkillSettings', 'Slideshows', 'Sounds', 'StartItems', 'Structure', 'Talents', 'TalentTrees',
  'Text', 'Tutorials', 'UIStyle', 'UpgradeModules', 'WreckAIConfig', 'Other', 'None',
]

/** 官方《Home & Harbor》DLC 插件通过 `IContentFileRegistrar` 动态注册的内容类型（实测自 `DLC/Home & Harbor/filelist.xml`）。 */
export const DLC_CONTENT_TYPES: readonly string[] = [
  'PurchasableOutpostModules', 'EconomySettings', 'OutpostResources',
  'Technology', 'TechnologyTree', 'TechnologyRecipeUnlock',
  'OutpostSwappableInfo', 'OutpostCatalog',
]

/** 已弃用的内容类型（1.15.34.1 `IsLegacyContentType` 会跳过并提示警告）。 */
export const DEPRECATED_CONTENT_TYPES: readonly string[] = [
  'TraitorMissions',
]

/** **官方内容类型全表**（原版内置 ∪ DLC 官方注册）。 */
export const CONTENT_TYPES: readonly string[] = [
  ...VANILLA_CONTENT_TYPES,
  ...DLC_CONTENT_TYPES,
]

/** 内容类型的 lower 集合（Barotrauma 的 XML 名称大小写不敏感）。 */
export const CONTENT_TYPES_LOWER: ReadonlySet<string> = new Set(
  CONTENT_TYPES.map((name) => name.toLowerCase()),
)

/** 已弃用内容类型的 lower 集合。 */
export const DEPRECATED_CONTENT_TYPES_LOWER: ReadonlySet<string> = new Set(
  DEPRECATED_CONTENT_TYPES.map((name) => name.toLowerCase()),
)

/** 构造 `filelist.xml` 全文。 */
export function buildFilelist(input: {
  name: string
  modVersion: string
  gameVersion: string
  corePackage?: boolean
  dependencies?: readonly FilelistDependency[]
  entries: readonly FilelistEntry[]
}): string {
  const attrs = [
    `name="${xmlAttr(input.name)}"`,
    `modversion="${xmlAttr(input.modVersion)}"`,
    `corepackage="${input.corePackage === true ? 'True' : 'False'}"`,
    `gameversion="${xmlAttr(input.gameVersion)}"`,
  ].join(' ')
  const depLines = (input.dependencies ?? []).map((dep) => {
    const depAttrs = [`identifier="${xmlAttr(dep.identifier)}"`]
    if (dep.names) depAttrs.push(`names="${xmlAttr(dep.names)}"`)
    if (dep.ids) depAttrs.push(`ids="${xmlAttr(dep.ids)}"`)
    if (dep.steamAppIds) depAttrs.push(`steamappids="${xmlAttr(dep.steamAppIds)}"`)
    if (dep.isOptional !== undefined) depAttrs.push(`isoptional="${dep.isOptional ? 'true' : 'false'}"`)
    if (dep.order) depAttrs.push(`order="${xmlAttr(dep.order)}"`)
    return `  <Dependency ${depAttrs.join(' ')} />`
  })
  const entryLines = input.entries
    .map((entry) => `  <${entry.tag} file="%ModDir%/${xmlAttr(entry.file)}" />`)
  const body = [...depLines, ...entryLines].join('\n')
  return `${XML_HEADER}\n<contentpackage ${attrs}>\n${body}\n</contentpackage>\n`
}

/** 构造本地化语言文件全文（`<infotexts>` 根）。 */
export function buildLanguageFile(input: {
  language: string
  translatedName: string
  noWhitespace: boolean
  entries: ReadonlyArray<{ key: string; text: string }>
}): string {
  const lines = [
    XML_HEADER,
    `<infotexts language="${xmlAttr(input.language)}" nowhitespace="${input.noWhitespace ? 'true' : 'false'}" translatedname="${xmlAttr(input.translatedName)}">`,
  ]
  for (const entry of input.entries) {
    lines.push(`  <${entry.key}>${xmlEscape(entry.text)}</${entry.key}>`)
  }
  lines.push('</infotexts>')
  return `${lines.join('\n')}\n`
}

/**
 * 语言区域 → (language, translatedname, nowhitespace)。
 * 三条实测来源：English / Korean / Simplified Chinese（见 reference.md G.2）。
 */
export const LANGUAGES: Record<string, { language: string; translatedName: string; noWhitespace: boolean }> = {
  en: { language: 'English', translatedName: 'English', noWhitespace: false },
  'zh-cn': { language: 'Simplified Chinese', translatedName: '中文(简体)', noWhitespace: true },
  'zh-tw': { language: 'Traditional Chinese', translatedName: '中文(繁體)', noWhitespace: true },
  ko: { language: 'Korean', translatedName: '한국어', noWhitespace: false },
  ru: { language: 'Russian', translatedName: 'Русский', noWhitespace: false },
  de: { language: 'German', translatedName: 'Deutsch', noWhitespace: false },
  fr: { language: 'French', translatedName: 'Français', noWhitespace: false },
  es: { language: 'Spanish', translatedName: 'Español', noWhitespace: false },
  pt: { language: 'Portuguese', translatedName: 'Português', noWhitespace: false },
  pl: { language: 'Polish', translatedName: 'Polski', noWhitespace: false },
  tr: { language: 'Turkish', translatedName: 'Türkçe', noWhitespace: false },
  ja: { language: 'Japanese', translatedName: '日本語', noWhitespace: true },
}

/** 把语言代码规整成 LANGUAGES 的键；认不出返回 null。 */
export function normalizeLocale(input: string): string | null {
  const raw = input.trim().toLowerCase().replace(/_/g, '-')
  if (raw === '') return null
  if (raw in LANGUAGES) return raw
  // zh-Hans / zh-CN / zh 都归到简中
  if (raw.startsWith('zh')) {
    if (raw.includes('tw') || raw.includes('hk') || raw.includes('hant')) return 'zh-tw'
    return 'zh-cn'
  }
  const base = raw.split('-')[0] ?? ''
  return base in LANGUAGES ? base : null
}

/** 生成器统一使用的 `name=""` 写法：显示名走本地化键 `entityname.<identifier>`。 */
export const LOCALIZED_NAME = ''

/** 本地化键：物品名。 */
export function entityNameKey(identifier: string): string {
  return `entityname.${identifier}`
}

/** 本地化键：物品描述。 */
export function entityDescriptionKey(identifier: string): string {
  return `entitydescription.${identifier}`
}

/** 本地化键：状态效果名。 */
export function afflictionNameKey(identifier: string): string {
  return `afflictionname.${identifier}`
}

/** 本地化键：状态效果描述。 */
export function afflictionDescriptionKey(identifier: string): string {
  return `afflictiondescription.${identifier}`
}

/** 本地化键：角色/物种名。 */
export function characterNameKey(speciesName: string): string {
  return `character.${speciesName}`
}

/** 本地化键：事件文本（`eventtext.<key>`）。 */
export function eventTextKey(key: string): string {
  return `eventtext.${key}`
}
