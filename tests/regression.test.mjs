import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { apply } from '../lib/index.js'
import { buildPluginInfoXml, buildVanillaPluginFiles } from '../lib/scripts.js'
import { sanitizeXmlKey } from '../lib/util.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

function createToolsHarness() {
  const tools = new Map()
  apply({
    tools: {
      register(def) {
        tools.set(def.name, def)
        return () => tools.delete(def.name)
      },
    },
    effect(fn) {
      return fn()
    },
  })
  return tools
}

test('zero-dependency registration exposes all 18 barotrauma_* tools', () => {
  const tools = createToolsHarness()
  assert.equal(tools.size, 18)
  assert.ok(tools.has('barotrauma_detect_env'))
  assert.ok(tools.has('barotrauma_gen_csharp'))
  assert.ok(tools.has('barotrauma_translate'))
  assert.ok(tools.has('barotrauma_validate'))
})

test('P0-1/P0-2/P0-4/P1-1: buildVanillaPluginFiles outputs valid MSBuild paths, 1.15.30+ metadata, lazy GetService, and item_component template', () => {
  const files = buildVanillaPluginFiles({
    modName: 'DemoTrackingMod',
    assemblyBaseName: 'DemoTracking',
    namespace: 'DemoTracking',
    className: 'DemoTrackingPlugin',
    gameVersion: '1.15.38.1',
    modVersion: '1.2.0',
    authors: 'OneLastTlipoca',
    referenceMode: 'local',
    gameDir: 'F:/SteamLibrary/steamapps/common/Barotrauma',
    platforms: ['Windows'],
    template: 'item_component',
    componentName: 'DemoGuidedWeapon',
    baseComponent: 'RangedWeapon',
  })

  const byPath = new Map(files.map((f) => [f.file, f.content]))

  // P0-1: no swallowed backslashes
  assert.ok(byPath.get('PluginSrc/SharedProject/SharedProject.projitems')?.includes('SharedSource/**/*.cs'))
  assert.ok(byPath.get('PluginSrc/ClientProject/ClientItems.props')?.includes('<Import Project="../BuildData.props" />'))
  assert.ok(byPath.get('PluginSrc/ClientProject/ClientItems.props')?.includes('<Compile Include="ClientSource/**/*.cs" />'))
  assert.ok(byPath.get('PluginSrc/ClientProject/ClientItems.props')?.includes('$(ModDeployDir)/$(PlatformName)/$(BuildTarget)'))
  assert.ok(byPath.get('PluginSrc/ServerProject/ServerItems.props')?.includes('<EnableDefaultCompileItems>false</EnableDefaultCompileItems>'))

  // P0-2: required metadata
  const buildData = byPath.get('PluginSrc/BuildData.props') ?? ''
  const sharedItems = byPath.get('PluginSrc/SharedProject/SharedItems.props') ?? ''
  assert.ok(buildData.includes('<Company>OneLastTlipoca</Company>'))
  assert.ok(buildData.includes('<Version>1.2.0</Version>'))
  assert.ok(buildData.includes('<BarotraumaGameVersion>1.15.38.1</BarotraumaGameVersion>'))
  assert.ok(sharedItems.includes('<AssemblyMetadata Include="GameVersion" Value="$(BarotraumaGameVersion)" />'))

  // P1-1: XNATypes.dll & Lidgren.NetStandard.dll in local mode
  assert.ok(sharedItems.includes('XNATypes.dll'))
  assert.ok(sharedItems.includes('Lidgren.NetStandard.dll'))

  // P0-4: GetService inside Init(), not static readonly field declaration
  const entryCs = byPath.get('PluginSrc/SharedProject/SharedSource/DemoTrackingPlugin.cs') ?? ''
  assert.ok(!/public\s+static\s+readonly\b/.test(entryCs))
  assert.ok(entryCs.includes('DebugConsole = PluginServiceProvider.GetService<IDebugConsole>();'))
  assert.ok(entryCs.includes('RegisterItemComponent<DemoGuidedWeapon>()'))

  // item_component template generated
  const compCs = byPath.get('PluginSrc/SharedProject/SharedSource/DemoGuidedWeapon.cs') ?? ''
  assert.ok(compCs.includes('class DemoGuidedWeapon : RangedWeapon, IServerSerializable'))

  // P2-2: platform filtering
  const pluginInfo = byPath.get('PluginInfo.xml') ?? ''
  assert.ok(pluginInfo.includes('platforms="Windows"'))
  assert.ok(!pluginInfo.includes('platforms="Linux"'))

  const fullPluginInfo = buildPluginInfoXml('FullMod')
  assert.ok(fullPluginInfo.includes('platforms="Linux"'))
  assert.ok(fullPluginInfo.includes('platforms="Mac"'))
})

test('P0-3/P1-2: barotrauma_translate handles multi-locale without cross-locale skipping, canonical filenames, quote stripping, and validate catches malformed gap tags', async () => {
  const tools = createToolsHarness()
  const tmpDir = await mkdtemp(join(tmpdir(), 'baro-reg-'))
  try {
    const createMod = tools.get('barotrauma_create_mod')
    const genItem = tools.get('barotrauma_gen_item')
    const translate = tools.get('barotrauma_translate')
    const validate = tools.get('barotrauma_validate')

    const created = await createMod.execute({
      name: 'RegTestMod',
      identifierPrefix: 'RegTest',
      outputRoot: tmpDir,
      features: ['items', 'localization'],
    })
    const modDir = created.modDir

    await genItem.execute({
      modDir,
      identifier: 'RegTestGun',
      kind: 'weapon_ranged',
      texture: 'Content/Items/Weapons/weapons_new.png',
    })

    // 1. Write zh-cn with quoted dotted key (simulating Antigravity dynamic key serialization)
    const zhRes = await translate.execute({
      modDir,
      locale: 'zh-cn',
      translations: {
        '"entityname.RegTestGun"': '回归测试枪',
        '"entitydescription.RegTestGun"': '用于验证多语言写入与引号清洗',
      },
    })
    assert.equal(zhRes.written, 2)
    assert.equal(zhRes.languageFile, 'Localization/SimplifiedChinese.xml')
    const zhXml = await readFile(join(modDir, 'Localization/SimplifiedChinese.xml'), 'utf8')
    assert.ok(zhXml.includes('<entityname.RegTestGun>回归测试枪</entityname.RegTestGun>'))
    assert.ok(!zhXml.includes('<"entityname.RegTestGun">'))

    // 2. Write en for the SAME keys — must NOT be skipped due to zh-cn, and file must be English.xml
    const enRes = await translate.execute({
      modDir,
      locale: 'en',
      entries: [
        { key: 'entityname.RegTestGun', text: 'Regression Test Gun' },
        { key: 'entitydescription.RegTestGun', text: 'Verifies multi-locale translation.' },
      ],
    })
    assert.equal(enRes.written, 2)
    assert.equal(enRes.skipped.length, 0)
    assert.equal(enRes.languageFile, 'Localization/English.xml')

    // 3. Invalid XML key must throw
    assert.throws(() => sanitizeXmlKey('bad key with space'), /INVALID_ARGUMENT|非法本地化/)

    // 4. Inject malformed tag in gap & verify validate catches XML_UNPARSED blocker
    const brokenPath = join(modDir, 'Localization/English.xml')
    const brokenXml = (await readFile(brokenPath, 'utf8')).replace(
      '</infotexts>',
      '  <"entityname.broken">oops</"entityname.broken">\n</infotexts>',
    )
    await writeFile(brokenPath, brokenXml, 'utf8')
    const valRes = await validate.execute({ modDir })
    const unparsed = valRes.issues.find((i) => i.code === 'XML_UNPARSED')
    assert.ok(unparsed, 'expected XML_UNPARSED blocker for malformed quoted tag in gap')
    assert.equal(unparsed.severity, 'blocker')

    // 5. Verify custom component misplaced in legacy CSharp/ triggers CUSTOM_COMPONENT_NEEDS_VANILLA_PLUGIN
    await mkdir(join(modDir, 'CSharp/Shared'), { recursive: true })
    await writeFile(
      join(modDir, 'Items/RegTestItems.xml'),
      '<?xml version="1.0" encoding="utf-8"?>\n<Items>\n  <Item name="" identifier="CustomCompTest"><CustomTrackingRangedWeapon /></Item>\n</Items>\n',
      'utf8',
    )
    const valComp = await validate.execute({ modDir })
    assert.ok(
      valComp.issues.some((i) => i.code === 'CUSTOM_COMPONENT_NEEDS_VANILLA_PLUGIN'),
      'expected CUSTOM_COMPONENT_NEEDS_VANILLA_PLUGIN major warning',
    )
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('MCP Stdio server (bin/barotrauma-mcp.mjs) responds to initialize, tools/list, and tools/call', async () => {
  const child = spawn(process.execPath, [join(ROOT, 'bin', 'barotrauma-mcp.mjs')], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const responses = []
  let buffer = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    let idx
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (line) responses.push(JSON.parse(line))
    }
  })

  const send = (obj) => child.stdin.write(`${JSON.stringify(obj)}\n`)
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } })
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'barotrauma_describe_component', arguments: { name: 'RangedWeapon' } } })

  await new Promise((resolveDone, rejectDone) => {
    const deadline = setTimeout(() => rejectDone(new Error('MCP server timed out')), 8000)
    const poll = setInterval(() => {
      if (responses.length >= 3) {
        clearTimeout(deadline)
        clearInterval(poll)
        resolveDone()
      }
    }, 30)
  })

  child.kill()

  const initRes = responses.find((r) => r.id === 1)
  const listRes = responses.find((r) => r.id === 2)
  const callRes = responses.find((r) => r.id === 3)

  assert.equal(initRes?.result?.serverInfo?.name, 'barotrauma-modder')
  assert.equal(listRes?.result?.tools?.length, 18)
  const translateTool = listRes.result.tools.find((t) => t.name === 'barotrauma_translate')
  assert.equal(translateTool?.inputSchema?.type, 'object')
  assert.ok(Array.isArray(translateTool?.inputSchema?.required))
  assert.ok(translateTool.inputSchema.required.includes('modDir'))
  assert.equal(callRes?.result?.isError, false)
  assert.ok(callRes?.result?.content?.[0]?.text?.includes('RangedWeapon'))
})
