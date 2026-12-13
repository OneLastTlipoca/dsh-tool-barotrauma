#!/usr/bin/env node
/**
 * 跨 Harness 安装 / 同步脚本：将构建后的 dsh-tool-barotrauma 同步到本机已安装的 Harness 环境。
 *
 * 用法：
 *   node scripts/install-harness.mjs --target dsh,antigravity
 *   node scripts/install-harness.mjs --target claude
 *   node scripts/install-harness.mjs --target all
 */

import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const HOME = homedir()

function parseArgs(argv) {
  let targetRaw = 'dsh,antigravity'
  let dshProfile = 'desktop'
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--target' && argv[i + 1]) {
      targetRaw = argv[i + 1]
      i += 1
    } else if (a === '--dsh-profile' && argv[i + 1]) {
      dshProfile = argv[i + 1]
      i += 1
    }
  }
  const list = targetRaw === 'all'
    ? ['dsh', 'antigravity', 'claude', 'codex', 'cursor']
    : targetRaw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  return { targets: [...new Set(list)], dshProfile }
}

async function copyIfExists(src, dst) {
  if (!existsSync(src)) return
  await mkdir(dirname(dst), { recursive: true })
  await cp(src, dst, { recursive: true, force: true })
}

async function syncSkillReference() {
  const srcDoc = join(ROOT, '功能说明.md')
  const dstDoc = join(ROOT, 'skills', 'barotrauma-modding', 'references', '功能说明.md')
  await copyIfExists(srcDoc, dstDoc)
}

async function installDsh(dshProfile) {
  const dstRoot = join(HOME, '.dsh', 'profiles', dshProfile, 'node_modules', 'dsh-tool-barotrauma')
  if (!existsSync(dirname(dstRoot))) {
    console.log(`[DSH] 未检测到 profile 目录 ${dirname(dstRoot)}，跳过。`)
    return
  }
  await mkdir(dstRoot, { recursive: true })
  const items = [
    'lib',
    'bin',
    'src',
    'skills',
    'rules',
    '.claude-plugin',
    '.mcp.json',
    'antigravity',
    'scripts',
    'tools',
    'cordis.patch.yml',
    'install.ps1',
    'package.json',
    'README.md',
    'INSTALL.md',
    'CHANGELOG.md',
    '功能说明.md',
    'LICENSE',
  ]
  for (const item of items) {
    await copyIfExists(join(ROOT, item), join(dstRoot, item))
  }
  console.log(`[DSH] 已同步到 ${dstRoot}`)
}

async function installAntigravity() {
  const dstRoot = join(HOME, '.gemini', 'config', 'plugins', 'barotrauma-modder')
  await mkdir(dstRoot, { recursive: true })

  // 1. plugin.json & README
  await copyIfExists(join(ROOT, 'antigravity', 'plugin.json'), join(dstRoot, 'plugin.json'))
  await copyIfExists(join(ROOT, 'README.md'), join(dstRoot, 'README.md'))

  // 2. rules & skills（含最新功能说明）
  await copyIfExists(join(ROOT, 'rules', 'AGENTS.md'), join(dstRoot, 'rules', 'AGENTS.md'))
  await copyIfExists(join(ROOT, 'skills', 'barotrauma-modding'), join(dstRoot, 'skills', 'barotrauma-modding'))

  // 3. server（零第三方依赖：直接拷贝 lib/ + bin/barotrauma-mcp.mjs + package.json，移除旧假 node_modules shim）
  const serverDir = join(dstRoot, 'server')
  await mkdir(serverDir, { recursive: true })
  await copyIfExists(join(ROOT, 'lib'), join(serverDir, 'lib'))
  await copyIfExists(join(ROOT, 'package.json'), join(serverDir, 'package.json'))

  const rawMcp = await readFile(join(ROOT, 'bin', 'barotrauma-mcp.mjs'), 'utf8')
  const adaptedMcp = rawMcp
    .replace("import { apply } from '../lib/index.js'", "import { apply } from './lib/index.js'")
    .replace("join(__dirname, '..', 'package.json')", "join(__dirname, 'package.json')")
  await writeFile(join(serverDir, 'mcp-server.mjs'), adaptedMcp, 'utf8')

  const legacyShimDir = join(serverDir, 'node_modules')
  if (existsSync(legacyShimDir)) {
    await rm(legacyShimDir, { recursive: true, force: true })
  }

  // 4. mcp_config.json（使用正斜杠绝对路径）
  const mcpServerPath = join(serverDir, 'mcp-server.mjs').replace(/\\/g, '/')
  const mcpConfig = {
    mcpServers: {
      baro: {
        command: 'node',
        args: [mcpServerPath],
      },
    },
  }
  await writeFile(join(dstRoot, 'mcp_config.json'), `${JSON.stringify(mcpConfig, null, 2)}\n`, 'utf8')
  console.log(`[Antigravity] 已同步到 ${dstRoot}（已移除旧 node_modules shim）`)
}

function printGenericSnippet(name) {
  if (name === 'codex') {
    console.log('\n[Codex CLI] 在 ~/.codex/config.toml 追加：')
    console.log('[mcp_servers.baro]\ncommand = "npx"\nargs = ["-y", "dsh-tool-barotrauma"]')
  } else {
    console.log(`\n[${name}] 在 MCP 配置文件中加入：`)
    console.log(JSON.stringify({ mcpServers: { baro: { command: 'npx', args: ['-y', 'dsh-tool-barotrauma'] } } }, null, 2))
  }
}

async function main() {
  if (!existsSync(join(ROOT, 'lib', 'index.js'))) {
    console.error('错误：找不到 lib/index.js，请先执行 npm run build。')
    process.exit(1)
  }
  await syncSkillReference()
  const { targets, dshProfile } = parseArgs(process.argv.slice(2))
  for (const target of targets) {
    if (target === 'dsh') await installDsh(dshProfile)
    else if (target === 'antigravity') await installAntigravity()
    else if (target === 'claude' || target === 'codex' || target === 'cursor') printGenericSnippet(target)
    else console.warn(`未知目标：${target}`)
  }
}

await main()
