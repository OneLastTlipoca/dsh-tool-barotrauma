/**
 * dsh-tool-barotrauma — 阶段三：脚本脚手架（`barotrauma_gen_lua` / `barotrauma_gen_csharp`）。
 *
 * 关键事实（1.15.30+ & LuaCs 文档）：
 *   - `Lua/Autorun/` 是**硬编码目录**，配合工坊版 `LuaCsForBarotrauma` 自动执行；
 *   - Lua 钩子是**大写** `Hook.Add(事件名, 唯一钩子名, 回调)`；mod 根路径 = `table.pack(...)[1]`；
 *     `CLIENT` / `SERVER` / `Game.IsMultiplayer` 是全局；
 *   - **原版官方 C# 插件（1.15.30+ `style="vanilla"`）**：基于 .NET 8 与 `IBarotraumaPlugin`，
 *     通过 `filelist.xml` 的 `<PluginInfo file="%ModDir%/PluginInfo.xml" />` 加载编译后的 Client/Server DLL；
 *   - **LuaCs 内存脚本（`style="legacy"` / `"modern"`）**：`CSharp/{Shared,Client,Server}/` + `CSharp/RunConfig.xml`。
 * @module dsh-tool-barotrauma/scripts
 */

import type { BarotraumaPluginConfig } from './config.js'
import { appendXmlBlock, ensureRegistered, readFilelist } from './pack-io.js'
import { XML_HEADER, CONTENT_TAGS } from './xml.js'
import {
  asBoolean,
  asString,
  asStringArray,
  BarotraumaError,
  defineTool,
  nowIso,
  pascalCase,
  pathExists,
  registerTool,
  requireString,
  resolveInside,
  writeFileEnsured,
  type PluginContext,
} from './util.js'

/** 真实出现过的 Lua 事件名（用于 description 提示与校验告警，不做硬性限制）。 */
const KNOWN_LUA_EVENTS = [
  'loaded', 'roundStart', 'think', 'chatMessage', 'characterCreated',
  'character.applyDamage', 'character.giveJobItems', 'item.applyTreatment',
  'changeFallDamage', 'human.CPRSuccess', 'human.CPRFailed',
]

function hookNameWarning(_prefix: string, event: string): string | null {
  if (!(KNOWN_LUA_EVENTS as readonly string[]).includes(event)) return null
  return null
}

/** 生成 Lua autorun 脚本。 */
function luaScript(i: {
  modName: string
  prefix: string
  hooks: readonly string[]
  side: 'both' | 'client' | 'server'
}): string {
  const hooks = i.hooks.length > 0 ? i.hooks : ['roundStart']
  const guard = i.side === 'client'
    ? '    if not CLIENT then return end'
    : i.side === 'server'
      ? '    if CLIENT and Game.IsMultiplayer then return end'
      : '    -- 两端都会执行'

  const blocks = hooks.map((event, index) => `
-- ${event} → ${i.prefix}.${event}.${index + 1}
Hook.Add("${event}", "${i.prefix}.${event}.${index + 1}", function(...)
${guard}
    local args = table.pack(...)
    -- TODO: ${event} 的处理逻辑
    -- print("[${i.modName}] ${event} fired, argc=" .. tostring(args.n))
end)`).join('\n')

  return `-- ${i.modName} — LuaCsForBarotrauma 脚本
-- 由 dsh-tool-barotrauma 生成于 ${nowIso()}
--
-- 硬编码目录：Lua/Autorun/ 下的脚本会被自动执行，**不需要**写进 filelist.xml。
-- 依赖 LuaCsForBarotrauma（1.15.30+ 为工坊原版插件）；F3 控制台可用 cl_reloadluacs / reloadluacs 重载。
-- 钩子签名：Hook.Add(事件名, 唯一钩子名, 回调)  —— 注意是大写 Hook.Add。
-- 钩子名一律带 "${i.prefix}." 前缀：LuaCs 的 require 命名空间是跨 mod 共享的，裸名字会撞车。

---@diagnostic disable-next-line: undefined-global
local MOD_PATH = table.pack(...)[1]
local MOD_NAME = "${i.modName}"

-- 脚本加载时机较早，很多游戏对象还没准备好；
-- 需要操作游戏对象时请挂到 "roundStart" / "loaded" 这类钩子上，或者用 Timer.Wait 推迟。
${blocks}
`
}

export type PluginPlatform = 'Windows' | 'Linux' | 'Mac'

/** 构造原版 1.15.30+ 插件的 `PluginInfo.xml`（对照官方 BaseBaroPlugin，支持按平台精简声明）。 */
export function buildPluginInfoXml(
  assemblyBaseName: string,
  notSyncedInMp = false,
  platforms: readonly PluginPlatform[] = ['Windows', 'Linux', 'Mac'],
): string {
  const activePlatforms: readonly PluginPlatform[] =
    platforms.length > 0 ? platforms : ['Windows', 'Linux', 'Mac']
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8" ?>',
    `<PluginInfos notsyncedinmultiplayer="${notSyncedInMp ? 'true' : 'false'}">`,
  ]
  for (let idx = 0; idx < activePlatforms.length; idx += 1) {
    const plat = activePlatforms[idx]
    if (plat === undefined) continue
    if (idx > 0) lines.push('')
    lines.push(`  <MainAssemblyInfo assemblypath="%ModDir%/${plat}/Server/${assemblyBaseName}Server.dll" platforms="${plat}" targets="Server" />`)
    lines.push(`  <MainAssemblyInfo assemblypath="%ModDir%/${plat}/Client/${assemblyBaseName}Client.dll" platforms="${plat}" targets="Client" />`)
  }
  lines.push('</PluginInfos>', '')
  return lines.join('\n')
}

/** 构造自定义 ItemComponent 实战模板（1.15.38.1+ 原生插件实证规范）。 */
function buildCustomItemComponentTemplate(input: {
  modName: string
  componentName: string
  baseComponent: string
}): string {
  const { modName, componentName, baseComponent } = input
  return `using Barotrauma.Networking;
using Microsoft.Xna.Framework;
using System;

namespace Barotrauma.Items.Components
{
    /// <summary>
    /// ${modName} — 自定义 ItemComponent（继承自 ${baseComponent}）。
    /// 由 dsh-tool-barotrauma 生成于 ${nowIso()}
    ///
    /// Barotrauma 1.15.38.1+ 实战要点：
    /// 1. 必须在 IBarotraumaPlugin.Init() 中调用 IItemComponentRegistrar.RegisterItemComponent&lt;${componentName}&gt;()；
    /// 2. 判断实体移除请用 item.Removed（ItemComponent 自身没有 Removed 属性）；
    /// 3. PlaySound 仅在 #if CLIENT 下可用；多人联机以服务端为准，通过 IServerSerializable 同步状态；
    /// 4. 若继承 Projectile 做慢速冷发射，注意原版 Update 在 LinearVelocity.LengthSquared() &lt; 25f 时会自动失活。
    /// </summary>
    public partial class ${componentName} : ${baseComponent}, IServerSerializable
    {
        private readonly record struct CustomStateEventData(float Value) : IEventData;

        [Serialize(1.0f, IsPropertySaveable.No,
            description: "示例可序列化 XML 属性（在物品 XML 中可直接配置）。")]
        public float ExampleFactor { get; set; }

        public ${componentName}(Item item, ContentXElement element)
            : base(item, element)
        {
        }

        public override void Update(float deltaTime, Camera cam)
        {
            base.Update(deltaTime, cam);
            if (item.Removed) { return; }
            // TODO: 每帧更新逻辑（权威判定放在 GameMain.NetworkMember is not { IsClient: true }）
        }

#if SERVER
        public override bool ValidateEventData(NetEntityEvent.IData data)
            => TryExtractEventData<CustomStateEventData>(data, out _) || base.ValidateEventData(data);

        public void ServerEventWrite(IWriteMessage msg, Client c, NetEntityEvent.IData? extraData = null)
        {
            CustomStateEventData data = ExtractEventData<CustomStateEventData>(extraData);
            msg.WriteSingle(data.Value);
        }
#endif

#if CLIENT
        public void ClientEventRead(IReadMessage msg, float sendingTime)
        {
            float syncedValue = msg.ReadSingle();
            ExampleFactor = syncedValue;
        }
#endif
    }
}
`
}

/** 生成原版 1.15.30+ 官方插件全套骨架文件（`IBarotraumaPlugin` + .NET 8 项目）。 */
export function buildVanillaPluginFiles(input: {
  modName: string
  assemblyBaseName: string
  namespace: string
  className: string
  deployParentDir?: string
  gameVersion?: string
  modVersion?: string
  authors?: string
  referenceMode?: 'nuget' | 'local'
  gameDir?: string
  platforms?: readonly PluginPlatform[]
  registerItemComponents?: boolean
  template?: 'basic' | 'item_component'
  componentName?: string
  baseComponent?: string
}): Array<{ file: string; content: string }> {
  const { modName, assemblyBaseName, namespace, className } = input
  const deployDir = (input.deployParentDir ?? '../..').replace(/\\/g, '/')
  const gameVersion = (input.gameVersion ?? '1.15.38.1').trim() || '1.15.38.1'
  const modVersion = (input.modVersion ?? '1.0.0').trim() || '1.0.0'
  const assemblyVersion = /^\d+\.\d+\.\d+\.\d+$/.test(modVersion)
    ? modVersion
    : /^\d+\.\d+\.\d+$/.test(modVersion)
      ? `${modVersion}.0`
      : '1.0.0.0'
  const authors = (input.authors ?? 'ModAuthor').trim() || 'ModAuthor'
  const template = input.template === 'item_component' ? 'item_component' : 'basic'
  const registerComponents = input.registerItemComponents ?? (template === 'item_component')
  const componentName = pascalCase(input.componentName ?? '') || `${className}Component`
  const baseComponent = pascalCase(input.baseComponent ?? '') || 'ItemComponent'
  const rawGameDir = (input.gameDir ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '')
  const referenceMode: 'nuget' | 'local' =
    input.referenceMode === 'local'
      ? 'local'
      : input.referenceMode === 'nuget'
        ? 'nuget'
        : rawGameDir !== ''
          ? 'local'
          : 'nuget'
  const platforms: readonly PluginPlatform[] =
    input.platforms && input.platforms.length > 0 ? input.platforms : ['Windows', 'Linux', 'Mac']
  const guid = '7c1c5d04-3108-447b-8ce6-9f5effa614ec'

  const componentImport = template === 'item_component' ? 'using Barotrauma.Items.Components;\n' : ''
  const registerSnippet = template === 'item_component'
    ? `        ItemComponentRegistrar = PluginServiceProvider.GetService<IItemComponentRegistrar>();\n        ItemComponentRegistrar?.RegisterItemComponent<${componentName}>();\n`
    : registerComponents
      ? `        ItemComponentRegistrar = PluginServiceProvider.GetService<IItemComponentRegistrar>();\n        // 自定义 ItemComponent 必须在此显式注册，否则 XML 加载报错 Could not find the component：\n        // ItemComponentRegistrar?.RegisterItemComponent<MyCustomComponent>();\n`
      : ''
  const registrarProp = (template === 'item_component' || registerComponents)
    ? '    public static IItemComponentRegistrar? ItemComponentRegistrar { get; private set; }\n'
    : ''
  const registrarDispose = (template === 'item_component' || registerComponents)
    ? '        ItemComponentRegistrar = null;\n'
    : ''

  const sharedCs = `using Barotrauma;
${componentImport}using Barotrauma.Plugins;
using Microsoft.Xna.Framework;

// ${modName} — 原版 1.15.30+ 官方插件入口（IBarotraumaPlugin）
// 由 dsh-tool-barotrauma 生成于 ${nowIso()}
// 参考：https://regalis11.github.io/BaroModDoc/Plugins/GettingStarted.html
// 注意：所有 PluginServiceProvider.GetService<T>() 必须在 Init() 内调用（不可放 static readonly），
// 否则在 Activator.CreateInstance 阶段尚未加入 loadedPlugins 会触发 Transient Service 异常。
namespace ${namespace};

public partial class ${className} : IBarotraumaPlugin
{
    public static IDebugConsole? DebugConsole { get; private set; }
    public static ISimpleHookService? HookService { get; private set; }
${registrarProp}
    public void Init()
    {
        DebugConsole = PluginServiceProvider.GetService<IDebugConsole>();
        HookService = PluginServiceProvider.GetService<ISimpleHookService>();
${registerSnippet}        DebugConsole?.NewMessage("[${modName}] Plugin loaded", Color.Lime);
        InitProjectSpecific();
    }

    public void OnContentLoaded()
    {
        // 本 mod 的 XML 内容加载完成后执行
    }

    partial void InitProjectSpecific();

    public void Dispose()
    {
        // 通过 PluginServiceProvider 服务注册的 hook/组件会自动卸载；
        // 自定义静态缓存与服务引用请在此清空，避免阻断可卸载 PluginLoadContext。
        DebugConsole?.NewMessage("[${modName}] Plugin unloaded", Color.Orange);
${registrarDispose}        HookService = null;
        DebugConsole = null;
    }
}
`

  const clientCs = `using Barotrauma;
using Barotrauma.Plugins;

namespace ${namespace};

public partial class ${className}
{
    partial void InitProjectSpecific()
    {
        // 仅客户端逻辑
    }
}
`

  const serverCs = `using Barotrauma;
using Barotrauma.Plugins;

namespace ${namespace};

public partial class ${className}
{
    partial void InitProjectSpecific()
    {
        // 仅服务端逻辑
    }
}
`

  const buildDataProps = `<Project>
  <PropertyGroup>
    <ModName>${assemblyBaseName}</ModName>
    <RepositoryURL></RepositoryURL>
    <UsePublicizedAssemblies>false</UsePublicizedAssemblies>
    <!-- Barotrauma 1.15.30+ PluginLoader.GetMetadata 强制校验 Version / Company(Authors) / GameVersion -->
    <Version>${modVersion}</Version>
    <AssemblyVersion>${assemblyVersion}</AssemblyVersion>
    <Authors>${authors}</Authors>
    <Company>${authors}</Company>
    <BarotraumaGameVersion>${gameVersion}</BarotraumaGameVersion>
${referenceMode === 'local' ? `    <BarotraumaGameDir>${rawGameDir || 'F:/SteamLibrary/steamapps/common/Barotrauma'}</BarotraumaGameDir>\n` : ''}  </PropertyGroup>

  <Import Project="UserBuildData.props" Condition="Exists('UserBuildData.props')" />
</Project>
`

  const userBuildDataProps = `<Project>
  <PropertyGroup>
    <ModDeployDir>${deployDir}</ModDeployDir>
  </PropertyGroup>
</Project>
`

  const sharedProjItems = `<?xml version="1.0" encoding="utf-8"?>
<Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003">
  <PropertyGroup>
    <HasSharedItems>true</HasSharedItems>
    <SharedGUID>${guid}</SharedGUID>
  </PropertyGroup>
  <PropertyGroup Label="Configuration">
    <Import_RootNamespace>${namespace}</Import_RootNamespace>
  </PropertyGroup>
  <ItemGroup>
    <Content Include="$(MSBuildThisFileDirectory)SharedItems.props" />
    <Compile Include="$(MSBuildThisFileDirectory)SharedSource/**/*.cs" />
  </ItemGroup>
</Project>
`

  const sharedItemsProps = referenceMode === 'local'
    ? `<Project>
  <!-- 1.15.30+ 必需的 GameVersion 程序集元数据（缺失会报 MissingMetadata） -->
  <ItemGroup>
    <AssemblyMetadata Include="GameVersion" Value="$(BarotraumaGameVersion)" />
  </ItemGroup>

  <!-- 本地离线引用游戏目录 DLL（1.15.38.1+ 必须包含 XNATypes.dll 与 Lidgren.NetStandard.dll） -->
  <ItemGroup Condition="'$(BuildTarget)' == 'Client'">
    <Reference Include="Barotrauma">
      <HintPath>$(BarotraumaGameDir)/Barotrauma.dll</HintPath>
      <Private>false</Private>
    </Reference>
  </ItemGroup>
  <ItemGroup Condition="'$(BuildTarget)' == 'Server'">
    <Reference Include="DedicatedServer">
      <HintPath>$(BarotraumaGameDir)/DedicatedServer.dll</HintPath>
      <Private>false</Private>
    </Reference>
  </ItemGroup>
  <ItemGroup>
    <Reference Include="BarotraumaCore">
      <HintPath>$(BarotraumaGameDir)/BarotraumaCore.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="XNATypes">
      <HintPath>$(BarotraumaGameDir)/XNATypes.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="Farseer.NetStandard">
      <HintPath>$(BarotraumaGameDir)/Farseer.NetStandard.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="MonoGame.Framework.Windows.NetStandard">
      <HintPath>$(BarotraumaGameDir)/MonoGame.Framework.Windows.NetStandard.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="Lidgren.NetStandard">
      <HintPath>$(BarotraumaGameDir)/Lidgren.NetStandard.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="0Harmony">
      <HintPath>$(BarotraumaGameDir)/0Harmony.dll</HintPath>
      <Private>false</Private>
    </Reference>
    <Reference Include="System.Collections.Immutable">
      <HintPath>$(BarotraumaGameDir)/System.Collections.Immutable.dll</HintPath>
      <Private>false</Private>
    </Reference>
  </ItemGroup>
</Project>
`
    : `<Project>
  <!-- 1.15.30+ 必需的 GameVersion 程序集元数据（缺失会报 MissingMetadata） -->
  <ItemGroup>
    <AssemblyMetadata Include="GameVersion" Value="$(BarotraumaGameVersion)" />
  </ItemGroup>
  <ItemGroup Condition="'$(UsePublicizedAssemblies)' != 'true'">
    <PackageReference Include="Barotrauma.ReferenceAssemblies.Vanilla" GeneratePathProperty="true" Version="*" />
  </ItemGroup>
  <ItemGroup Condition="'$(UsePublicizedAssemblies)' == 'true'">
    <PackageReference Include="Barotrauma.ReferenceAssemblies.Vanilla.Publicized" GeneratePathProperty="true" Version="*" />
  </ItemGroup>
  <ItemGroup>
    <PackageReference Include="Barotrauma.ReferenceAssemblies.Libraries" Version="*" />
    <PackageReference Include="HarmonyX" Version="2.16.0" />
    <PackageReference Include="System.Collections.Immutable" Version="9.0.0" />
  </ItemGroup>
</Project>
`

  const clientItemsProps = `<Project>
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
    <EnableDefaultCompileItems>false</EnableDefaultCompileItems>
    <DefineConstants>$(DefineConstants);CLIENT</DefineConstants>
    <BuildTarget>Client</BuildTarget>
    <CopyLocalLockFileAssemblies>false</CopyLocalLockFileAssemblies>
  </PropertyGroup>

  <Import Project="../BuildData.props" />
  <Import Project="../SharedProject/SharedProject.projitems" Label="Shared" />
  <Import Project="../SharedProject/SharedItems.props" />

  <PropertyGroup>
    <RootNamespace>${namespace}</RootNamespace>
    <AssemblyName>$(ModName)$(BuildTarget)</AssemblyName>
  </PropertyGroup>

  <ItemGroup>
    <Compile Include="ClientSource/**/*.cs" />
  </ItemGroup>

  <Target Name="CopyFiles" AfterTargets="Build">
    <ItemGroup>
      <FilesToCopy Include="$(TargetDir)$(TargetName).dll" />
      <FilesToCopy Include="$(TargetDir)$(TargetName).pdb" Condition="Exists('$(TargetDir)$(TargetName).pdb')" />
    </ItemGroup>
    <Copy SourceFiles="@(FilesToCopy)" DestinationFolder="$(ModDeployDir)/$(PlatformName)/$(BuildTarget)" />
  </Target>
</Project>
`

  const serverItemsProps = `<Project>
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
    <EnableDefaultCompileItems>false</EnableDefaultCompileItems>
    <DefineConstants>$(DefineConstants);SERVER</DefineConstants>
    <BuildTarget>Server</BuildTarget>
    <CopyLocalLockFileAssemblies>false</CopyLocalLockFileAssemblies>
  </PropertyGroup>

  <Import Project="../BuildData.props" />
  <Import Project="../SharedProject/SharedProject.projitems" Label="Shared" />
  <Import Project="../SharedProject/SharedItems.props" />

  <PropertyGroup>
    <RootNamespace>${namespace}</RootNamespace>
    <AssemblyName>$(ModName)$(BuildTarget)</AssemblyName>
  </PropertyGroup>

  <ItemGroup>
    <Compile Include="ServerSource/**/*.cs" />
  </ItemGroup>

  <Target Name="CopyFiles" AfterTargets="Build">
    <ItemGroup>
      <FilesToCopy Include="$(TargetDir)$(TargetName).dll" />
      <FilesToCopy Include="$(TargetDir)$(TargetName).pdb" Condition="Exists('$(TargetDir)$(TargetName).pdb')" />
    </ItemGroup>
    <Copy SourceFiles="@(FilesToCopy)" DestinationFolder="$(ModDeployDir)/$(PlatformName)/$(BuildTarget)" />
  </Target>
</Project>
`

  const winClientCsproj = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <PlatformName>Windows</PlatformName>
    <DefineConstants>$(DefineConstants);WINDOWS</DefineConstants>
  </PropertyGroup>
  <Import Project="ClientItems.props" />
</Project>
`

  const winServerCsproj = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <PlatformName>Windows</PlatformName>
    <DefineConstants>$(DefineConstants);WINDOWS</DefineConstants>
  </PropertyGroup>
  <Import Project="ServerItems.props" />
</Project>
`

  const files: Array<{ file: string; content: string }> = [
    { file: 'PluginInfo.xml', content: buildPluginInfoXml(assemblyBaseName, false, platforms) },
    { file: 'PluginSrc/BuildData.props', content: buildDataProps },
    { file: 'PluginSrc/UserBuildData.props', content: userBuildDataProps },
    { file: 'PluginSrc/SharedProject/SharedProject.projitems', content: sharedProjItems },
    { file: 'PluginSrc/SharedProject/SharedItems.props', content: sharedItemsProps },
    { file: `PluginSrc/SharedProject/SharedSource/${className}.cs`, content: sharedCs },
    { file: 'PluginSrc/ClientProject/ClientItems.props', content: clientItemsProps },
    { file: 'PluginSrc/ClientProject/WindowsClient.csproj', content: winClientCsproj },
    { file: `PluginSrc/ClientProject/ClientSource/${className}Client.cs`, content: clientCs },
    { file: 'PluginSrc/ServerProject/ServerItems.props', content: serverItemsProps },
    { file: 'PluginSrc/ServerProject/WindowsServer.csproj', content: winServerCsproj },
    { file: `PluginSrc/ServerProject/ServerSource/${className}Server.cs`, content: serverCs },
  ]

  if (template === 'item_component') {
    files.push({
      file: `PluginSrc/SharedProject/SharedSource/${componentName}.cs`,
      content: buildCustomItemComponentTemplate({ modName, componentName, baseComponent }),
    })
  }

  return files
}

/** 生成 LuaCs 内存 C# 脚本（legacy=ACsMod / modern=IAssemblyPlugin）。 */
function csharpScript(i: {
  modName: string
  namespace: string
  className: string
  style: 'legacy' | 'modern'
}): string {
  if (i.style === 'legacy') {
    return `using System;
using System.Collections.Generic;
using System.Reflection;
using Barotrauma;
using Barotrauma.Networking;

// ${i.modName} — LuaCsForBarotrauma 内存脚本（ACsMod 旧写法）
// 由 dsh-tool-barotrauma 生成于 ${nowIso()}
//
// 如无需 LuaCs、直接针对原版 1.15.30+ 开发代码模组，请改用 style="vanilla"（IBarotraumaPlugin）。
namespace ${i.namespace} {
    partial class ${i.className} : ACsMod {
        public ${i.className}() {
            LuaCsSetup.PrintCsMessage("${i.modName}: ${i.className} constructed");
#if CLIENT
            InitClient();
#endif
        }

        public override void Start() {
            LuaCsSetup.PrintCsMessage("${i.modName}: started");
        }

        public override void Stop() {
        }

#if CLIENT
        private void InitClient() {
            // 客户端补丁/钩子写这里
        }
#endif
    }
}
`
  }

  return `using System;
using Barotrauma;

// ${i.modName} — LuaCsForBarotrauma 内存脚本（IAssemblyPlugin）
// 由 dsh-tool-barotrauma 生成于 ${nowIso()}
//
// ⚠️ 若无需 LuaCs 生态、直接编写原版 1.15.30+ 原生插件，请使用 style="vanilla"（IBarotraumaPlugin）。
[assembly: IgnoreAccessChecksTo("Barotrauma")]
[assembly: IgnoreAccessChecksTo("BarotraumaCore")]
[assembly: IgnoreAccessChecksTo("DedicatedServer")]

namespace ${i.namespace} {
    partial class ${i.className} : IAssemblyPlugin {
        public void Initialize() {
            LuaCsLogger.Log("${i.modName}: ${i.className} initialized");
        }

        public void OnLoadCompleted() {
        }

        public void PreInitPatching() {
        }

        public void Dispose() {
            LuaCsLogger.Log("${i.modName}: ${i.className} disposed");
        }
    }
}
`
}

/** RunConfig.xml（LuaCs 内存脚本编译目标声明）。 */
function runConfigXml(): string {
  return `${XML_HEADER}\n<RunConfig>\n  <Server>Standard</Server>\n  <Client>Forced</Client>\n</RunConfig>\n`
}

/** 注册脚本脚手架工具。 */
export function registerScriptTools(ctx: PluginContext, config: BarotraumaPluginConfig): void {
  // ── barotrauma_gen_lua ───────────────────────────────────────────────────
  registerTool(ctx, defineTool({
    name: 'barotrauma_gen_lua',
    description:
      '生成 LuaCsForBarotrauma 的 Lua 脚本骨架：按给定事件名生成 大写 Hook.Add(...) 钩子桩，' +
      '带 CLIENT/SERVER 分支与 mod 路径获取。默认写到 Lua/Autorun/（硬编码自动执行目录，无需 filelist 记录）。',
    parameters: {
      modDir: { type: 'string', required: true, description: 'mod 根目录。' },
      modName: { type: 'string', description: 'mod 显示名（仅用于注释与日志）；默认取插件配置或目录名。' },
      hooks: { type: 'array', items: { type: 'string' }, description: '要挂钩子的事件名，默认 ["roundStart"]；常用：loaded / roundStart / think / chatMessage / characterCreated。' },
      side: { type: 'string', enum: ['both', 'client', 'server'], description: '脚本执行侧，默认 both。' },
      fileName: { type: 'string', description: '文件名（不含路径），默认 init.lua；写到 Lua/Autorun/<fileName>。' },
      targetFile: { type: 'string', description: '完整相对路径，给了就覆盖 fileName。' },
      registerInFilelist: { type: 'boolean', description: '是否把 .lua 作为 <Other> 写进 filelist，默认 false（官方建议可不写）。' },
      overwrite: { type: 'boolean', description: '已存在时是否覆盖，默认 false。' },
      dryRun: { type: 'boolean', description: '只生成不写盘，默认 false。' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          targetFile: { type: 'string', required: true },
          written: { type: 'boolean', required: true },
          hooks: { type: 'array', required: true, items: { type: 'string' } },
          filelistAdded: { type: 'boolean', required: true },
          dryRun: { type: 'boolean', required: true },
          content: { type: 'string', required: true },
          warnings: { type: 'array', required: true, items: { type: 'string' } },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `Lua 脚本 → ${value.targetFile}（${value.written ? '已写入' : '未写入'}）`,
          `钩子：${value.hooks.join(', ')}　filelist 登记：${value.filelistAdded ? '是' : '否'}`,
          '',
          value.content,
          ...value.warnings.map((warning) => `⚠️ ${warning}`),
        ].join('\n'),
      }],
    },
    timeoutMs: 60_000,
    isConcurrencySafe: () => false,
    async execute(args) {
      const modDir = asString(args.modDir).trim()
      if (modDir === '') throw new BarotraumaError('MISSING_ARGUMENT', '缺少必填参数 modDir')
      const modName = asString(args.modName).trim() || modDir.split(/[\\/]/).pop() || 'MyMod'
      const prefix = pascalCase(modName) || 'MyMod'
      const hooks = asStringArray(args.hooks)
      const side = asString(args.side, 'both')
      const sideNormalized: 'both' | 'client' | 'server' =
        side === 'client' || side === 'server' ? side : 'both'
      const fileName = asString(args.fileName).trim() || 'init.lua'
      const targetFile = (asString(args.targetFile).trim() || `Lua/Autorun/${fileName}`).replace(/\\/g, '/')

      const warnings: string[] = []
      for (const event of hooks) {
        const warning = hookNameWarning(prefix, event)
        if (warning !== null) warnings.push(warning)
      }
      if (!config.gameDir && !(await pathExists(modDir))) {
        warnings.push('modDir 不存在，请确认路径。')
      }

      const content = luaScript({ modName, prefix, hooks, side: sideNormalized })
      const dryRun = asBoolean(args.dryRun, false)
      let written = false
      let filelistAdded = false

      if (!dryRun) {
        const target = resolveInside(modDir, targetFile)
        if (await pathExists(target) && !asBoolean(args.overwrite, false)) {
          warnings.push(`${targetFile} 已存在且 overwrite=false —— 未覆盖。`)
        } else {
          await writeFileEnsured(target, content)
          written = true
          if (asBoolean(args.registerInFilelist, false)) {
            const registration = await ensureRegistered(modDir, CONTENT_TAGS.other, targetFile)
            filelistAdded = registration.added
          }
        }
      } else {
        warnings.push('dryRun=true：未写盘。')
      }

      return {
        ok: true,
        targetFile,
        written,
        hooks: hooks.length > 0 ? hooks : ['roundStart'],
        filelistAdded,
        dryRun,
        content,
        warnings,
      }
    },
  }))

  // ── barotrauma_gen_csharp ─────────────────────────────────────────────────
  registerTool(ctx, defineTool({
    name: 'barotrauma_gen_csharp',
    description:
      '生成潜渊症 C# 插件/脚本骨架。默认 style="vanilla"（1.15.30+ 原版原生 IBarotraumaPlugin 插件 + .NET 8 项目 + PluginInfo.xml，无需 LuaCs）；' +
      '也兼容 LuaCs 内存脚本：style="legacy"（ACsMod）与 style="modern"（LuaCs IAssemblyPlugin + CSharp/RunConfig.xml）。',
    parameters: {
      modDir: { type: 'string', required: true, description: 'mod 根目录。' },
      className: { type: 'string', required: true, description: '类名（ASCII，例如 PlasmaRifleMod）。' },
      namespace: { type: 'string', description: '命名空间，默认与类名同名。' },
      modName: { type: 'string', description: 'mod 显示名（仅用于日志文本）。' },
      style: { type: 'string', enum: ['vanilla', 'legacy', 'modern'], description: '写法，默认 vanilla（原版 1.15.30+ 原生插件）；legacy/modern 为 LuaCs 内存脚本。' },
      template: { type: 'string', enum: ['basic', 'item_component'], description: 'vanilla 专用：basic（基础入口）或 item_component（自动生成自定义 ItemComponent + IItemComponentRegistrar 注册骨架）。' },
      componentName: { type: 'string', description: 'template="item_component" 专用：自定义组件类名（例如 TrackingRangedWeapon）。' },
      baseComponent: { type: 'string', description: 'template="item_component" 专用：继承的基类组件名（默认 ItemComponent，如 RangedWeapon / Projectile）。' },
      registerItemComponents: { type: 'boolean', description: 'vanilla 专用：是否在 Init() 中注入 IItemComponentRegistrar 注册桩，template="item_component" 时默认 true。' },
      gameVersion: { type: 'string', description: 'vanilla 专用：写入 AssemblyMetadata("GameVersion") 的目标游戏版本，默认从 filelist.xml 读取或回退 1.15.38.1。' },
      modVersion: { type: 'string', description: 'vanilla 专用：插件程序集版本号，默认 1.0.0。' },
      authors: { type: 'string', description: 'vanilla 专用：写入 Company/Authors 元数据的作者名（必填元数据，默认 ModAuthor）。' },
      referenceMode: { type: 'string', enum: ['nuget', 'local'], description: 'vanilla 专用：引用模式；local 使用本机 gameDir 离线 DLL（含 XNATypes.dll），nuget 使用官方引用包。给了 gameDir 时默认 local。' },
      gameDir: { type: 'string', description: 'vanilla 专用：本机潜渊症安装目录（referenceMode="local" 时写入 BarotraumaGameDir）。' },
      platforms: { type: 'array', items: { type: 'string', enum: ['Windows', 'Linux', 'Mac'] }, description: 'vanilla 专用：PluginInfo.xml 声明的目标平台列表，默认按需或全平台。' },
      targetFolder: { type: 'string', enum: ['Shared', 'Client', 'Server'], description: 'legacy/modern 专用：放到哪个编译目标目录，默认 Shared（两端都编译）。' },
      registerInFilelist: { type: 'boolean', description: '是否登记进 filelist，默认 true（vanilla 登记 <PluginInfo>，legacy/modern 登记 <Other>）。' },
      overwrite: { type: 'boolean', description: '已存在时是否覆盖，默认 false。' },
      dryRun: { type: 'boolean', description: '只生成不写盘，默认 false。' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          className: { type: 'string', required: true },
          targetFile: { type: 'string', required: true },
          runConfigPath: { type: 'string', required: true },
          runConfigWritten: { type: 'boolean', required: true },
          written: { type: 'boolean', required: true },
          filelistAdded: { type: 'boolean', required: true },
          style: { type: 'string', required: true },
          dryRun: { type: 'boolean', required: true },
          content: { type: 'string', required: true },
          warnings: { type: 'array', required: true, items: { type: 'string' } },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `C#（${value.style}）→ ${value.targetFile}（${value.written ? '已写入' : '未写入'}）`,
          `配置/清单文件：${value.runConfigPath || '(无)'}（${value.runConfigWritten ? '已创建' : '已存在/跳过'}）`,
          `filelist 登记：${value.filelistAdded ? '新增记录' : '已有记录/跳过'}`,
          '',
          value.content,
          ...value.warnings.map((warning) => `⚠️ ${warning}`),
        ].join('\n'),
      }],
    },
    timeoutMs: 60_000,
    isConcurrencySafe: () => false,
    async execute(args) {
      const modDir = asString(args.modDir).trim()
      if (modDir === '') throw new BarotraumaError('MISSING_ARGUMENT', '缺少必填参数 modDir')
      const className = pascalCase(requireString(args.className, 'className'))
      if (className === '') {
        throw new BarotraumaError('INVALID_ARGUMENT', 'className 必须是含 ASCII 字母/数字的合法 C# 标识符。')
      }
      const namespace = pascalCase(asString(args.namespace).trim()) || className
      const styleRaw = asString(args.style, 'vanilla')
      const style: 'vanilla' | 'legacy' | 'modern' =
        styleRaw === 'legacy' ? 'legacy' : styleRaw === 'modern' ? 'modern' : 'vanilla'
      const folderRaw = asString(args.targetFolder, 'Shared')
      const folder = folderRaw === 'Client' || folderRaw === 'Server' ? folderRaw : 'Shared'
      const modName = asString(args.modName).trim() || modDir.split(/[\\/]/).pop() || 'MyMod'

      const warnings: string[] = []
      const dryRun = asBoolean(args.dryRun, false)
      const overwrite = asBoolean(args.overwrite, false)
      let written = false
      let filelistAdded = false
      let runConfigWritten = false
      let runConfigPath = ''
      let content = ''
      let targetFile = ''

      if (style === 'vanilla') {
        let detectedGameVersion = asString(args.gameVersion).trim()
        if (detectedGameVersion === '') {
          try {
            const fl = await readFilelist(modDir)
            const gvEntry = Object.entries(fl.attributes).find(([k]) => k.toLowerCase() === 'gameversion')
            if (gvEntry?.[1]?.trim()) detectedGameVersion = gvEntry[1].trim()
          } catch {
            // filelist 尚未创建时回退默认版本
          }
        }
        const rawPlatforms = asStringArray(args.platforms).filter(
          (p): p is PluginPlatform => p === 'Windows' || p === 'Linux' || p === 'Mac',
        )
        const gameDirArg = asString(args.gameDir).trim() || (config.gameDir ?? '')
        const refModeRaw = asString(args.referenceMode).trim()
        const referenceMode: 'nuget' | 'local' | undefined =
          refModeRaw === 'local' ? 'local' : refModeRaw === 'nuget' ? 'nuget' : undefined
        const templateRaw = asString(args.template, 'basic')
        const template: 'basic' | 'item_component' = templateRaw === 'item_component' ? 'item_component' : 'basic'

        const files = buildVanillaPluginFiles({
          modName,
          assemblyBaseName: className,
          namespace,
          className,
          gameVersion: detectedGameVersion || '1.15.38.1',
          modVersion: asString(args.modVersion, '1.0.0').trim() || '1.0.0',
          authors: asString(args.authors, 'ModAuthor').trim() || 'ModAuthor',
          referenceMode,
          gameDir: gameDirArg,
          platforms: rawPlatforms.length > 0 ? rawPlatforms : undefined,
          registerItemComponents: args.registerItemComponents === undefined ? undefined : asBoolean(args.registerItemComponents, false),
          template,
          componentName: asString(args.componentName).trim() || undefined,
          baseComponent: asString(args.baseComponent).trim() || undefined,
        })
        const mainEntry = files.find((f) => f.file.endsWith(`/${className}.cs`)) ?? files[0]
        targetFile = mainEntry?.file ?? `PluginSrc/SharedProject/SharedSource/${className}.cs`
        content = mainEntry?.content ?? ''
        runConfigPath = resolveInside(modDir, 'PluginInfo.xml')

        if (!dryRun) {
          for (const item of files) {
            const abs = resolveInside(modDir, item.file)
            if (await pathExists(abs) && !overwrite) {
              if (item.file === targetFile) warnings.push(`${targetFile} 已存在且 overwrite=false —— 未覆盖。`)
            } else {
              await writeFileEnsured(abs, item.content)
              if (item.file === targetFile) written = true
              if (item.file === 'PluginInfo.xml') runConfigWritten = true
            }
          }
          if (asBoolean(args.registerInFilelist, true)) {
            const registration = await ensureRegistered(modDir, CONTENT_TAGS.pluginInfo, 'PluginInfo.xml')
            filelistAdded = registration.added
          }
          warnings.push('已生成原版 1.15.30+ IBarotraumaPlugin 骨架（含 GameVersion/Company/Version 元数据）：请用 .NET 8 SDK（dotnet build -c Release）编译 WindowsClient.csproj 与 WindowsServer.csproj 生成 DLL。')
        } else {
          warnings.push('dryRun=true：未写盘。')
        }
      } else {
        if (style === 'modern') {
          warnings.push('style="modern" 使用 LuaCs IAssemblyPlugin 写法；若无需 LuaCs，建议改用原版官方 style="vanilla"。')
        }
        content = csharpScript({ modName, namespace, className, style })
        targetFile = `CSharp/${folder}/${className}.cs`
        if (!dryRun) {
          const target = resolveInside(modDir, targetFile)
          if (await pathExists(target) && !overwrite) {
            warnings.push(`${targetFile} 已存在且 overwrite=false —— 未覆盖。`)
          } else {
            await writeFileEnsured(target, content)
            written = true
          }

          const runConfigTarget = resolveInside(modDir, 'CSharp/RunConfig.xml')
          runConfigPath = runConfigTarget
          if (!await pathExists(runConfigTarget)) {
            await writeFileEnsured(runConfigTarget, runConfigXml())
            runConfigWritten = true
          }

          if (written && asBoolean(args.registerInFilelist, true)) {
            const registration = await ensureRegistered(modDir, CONTENT_TAGS.other, targetFile)
            filelistAdded = registration.added
          }
        } else {
          warnings.push('dryRun=true：未写盘。')
        }
      }

      void appendXmlBlock
      void readFilelist

      return {
        ok: true,
        className,
        targetFile,
        runConfigPath,
        runConfigWritten,
        written,
        filelistAdded,
        style,
        dryRun,
        content,
        warnings,
      }
    },
  }))
}
