#!/usr/bin/env node
/**
 * dsh-tool-barotrauma — 通用标准 MCP Stdio Server（零第三方运行时依赖）。
 *
 * 适用于所有支持 MCP 2024-11-05 Stdio 协议的主流 Agent Harness：
 *   - Antigravity / Claude Code / Codex CLI / Cursor / Windsurf / Cline / Gemini CLI / VS Code
 *
 * 用法：
 *   npx -y dsh-tool-barotrauma
 *   npx -y -p dsh-tool-barotrauma barotrauma-mcp
 *
 * 可选环境变量：
 *   BAROTRAUMA_GAME_DIR         潜渊症安装目录（省略则自动探测）
 *   BAROTRAUMA_LOCAL_MODS_DIR   LocalMods 目录（省略则自动探测）
 *   BAROTRAUMA_OUTPUT_ROOT      导出/打包默认输出目录
 *   BAROTRAUMA_IMAGE_MODEL      AI 生图模型覆盖
 */

// 确保 stdout 仅输出干净的 JSON-RPC 帧
console.log = (...args) => console.error(...args)
console.info = (...args) => console.error(...args)
console.debug = (...args) => console.error(...args)

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import readline from 'node:readline'
import { apply } from '../lib/index.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'))

const SERVER_NAME = 'barotrauma-modder'
const SERVER_VERSION = String(pkg.version || '0.7.0')

const cliArgs = process.argv.slice(2)
if (cliArgs.includes('--version') || cliArgs.includes('-v')) {
  process.stdout.write(`${pkg.name} ${SERVER_VERSION}\n`)
  process.exit(0)
}
if (cliArgs.includes('--help') || cliArgs.includes('-h')) {
  process.stdout.write([
    `${pkg.name} v${SERVER_VERSION} — Barotrauma Modding MCP Server (18 barotrauma_* tools)`,
    '',
    'Usage:',
    '  npx -y dsh-tool-barotrauma              Start Stdio MCP server',
    '  barotrauma-mcp --version                Print version',
    '',
    'Environment variables:',
    '  BAROTRAUMA_GAME_DIR        Override Barotrauma installation directory',
    '  BAROTRAUMA_LOCAL_MODS_DIR  Override LocalMods directory',
    '  BAROTRAUMA_OUTPUT_ROOT     Override default output directory',
    '  BAROTRAUMA_IMAGE_MODEL     Override icon generation model',
    '',
  ].join('\n'))
  process.exit(0)
}

const REGISTERED_TOOLS = new Map()

const ctx = {
  tools: {
    register(toolDef) {
      REGISTERED_TOOLS.set(toolDef.name, toolDef)
      return () => REGISTERED_TOOLS.delete(toolDef.name)
    },
  },
  effect(fn) {
    return fn()
  },
  get() {
    return undefined
  },
}

const config = {}
if (process.env.BAROTRAUMA_GAME_DIR) config.gameDir = process.env.BAROTRAUMA_GAME_DIR
if (process.env.BAROTRAUMA_LOCAL_MODS_DIR) config.localModsDir = process.env.BAROTRAUMA_LOCAL_MODS_DIR
if (process.env.BAROTRAUMA_OUTPUT_ROOT) config.outputRoot = process.env.BAROTRAUMA_OUTPUT_ROOT
if (process.env.BAROTRAUMA_IMAGE_MODEL) config.imageModel = process.env.BAROTRAUMA_IMAGE_MODEL

apply(ctx, config)

/**
 * 将工具定义中的参数表归一化为标准 JSON Schema（type: "object", properties, required）。
 */
function normalizeInputSchema(parameters) {
  if (!parameters || typeof parameters !== 'object') {
    return { type: 'object', properties: {} }
  }
  if (parameters.type === 'object' && parameters.properties) {
    return parameters
  }
  const properties = {}
  const required = []
  for (const [key, rawDef] of Object.entries(parameters)) {
    if (!rawDef || typeof rawDef !== 'object') continue
    const { required: isReq, ...rest } = rawDef
    properties[key] = rest
    if (isReq === true) required.push(key)
  }
  const schema = { type: 'object', properties }
  if (required.length > 0) schema.required = required
  return schema
}

/**
 * 兼容部分 MCP 宿主（如 Antigravity）在序列化含 `.` 的动态对象键时在外层包裹双引号的行为。
 */
function sanitizeToolArguments(toolName, rawArgs) {
  if (toolName !== 'barotrauma_translate' || !rawArgs || typeof rawArgs !== 'object') {
    return rawArgs
  }
  const args = { ...rawArgs }
  if (args.translations && typeof args.translations === 'object' && !Array.isArray(args.translations)) {
    const cleaned = {}
    for (const [rawKey, value] of Object.entries(args.translations)) {
      const m = /^"([A-Za-z_][\w.:-]*)"$/.exec(rawKey.trim()) ?? /^'([A-Za-z_][\w.:-]*)'$/.exec(rawKey.trim())
      cleaned[m ? m[1] : rawKey] = value
    }
    args.translations = cleaned
  }
  return args
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`)
}

function sendResult(id, result) {
  send({ jsonrpc: '2.0', id, result })
}

function sendError(id, code, message, data) {
  const err = { code, message }
  if (data !== undefined) err.data = data
  send({ jsonrpc: '2.0', id, error: err })
}

async function handleRequest(msg) {
  const { id, method, params } = msg
  const isNotification = id === undefined || id === null

  if (method === 'initialize') {
    if (!isNotification) {
      sendResult(id, {
        protocolVersion: params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      })
    }
    return
  }

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return
  }

  if (method === 'ping') {
    if (!isNotification) sendResult(id, {})
    return
  }

  if (method === 'tools/list') {
    const tools = [...REGISTERED_TOOLS.values()].map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: normalizeInputSchema(t.parameters),
    }))
    if (!isNotification) sendResult(id, { tools })
    return
  }

  if (method === 'tools/call') {
    const toolName = params?.name
    const args = sanitizeToolArguments(toolName, params?.arguments ?? {})
    const tool = REGISTERED_TOOLS.get(toolName)
    if (!tool) {
      if (!isNotification) sendError(id, -32602, `Unknown tool: ${toolName}`)
      return
    }

    const ac = new AbortController()
    const timer = tool.timeoutMs ? setTimeout(() => ac.abort(), tool.timeoutMs) : null
    try {
      const value = await tool.execute(args, { signal: ac.signal })
      const blocks = tool.output?.render
        ? tool.output.render(args, value)
        : [{ type: 'text', text: JSON.stringify(value, null, 2) }]
      const content = Array.isArray(blocks)
        ? blocks.map((b) => (b && b.type === 'text' ? { type: 'text', text: String(b.text) } : { type: 'text', text: JSON.stringify(b) }))
        : [{ type: 'text', text: String(blocks) }]
      if (!isNotification) sendResult(id, { content, isError: false })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!isNotification) {
        sendResult(id, {
          content: [{ type: 'text', text: `Error executing ${toolName}: ${message}` }],
          isError: true,
        })
      }
    } finally {
      if (timer) clearTimeout(timer)
    }
    return
  }

  if (!isNotification) {
    sendError(id, -32601, `Method not found: ${method}`)
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line) => {
  const trimmed = line.trim()
  if (!trimmed) return
  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch (err) {
    sendError(null, -32700, `Parse error: ${err.message}`)
    return
  }
  void handleRequest(parsed).catch((err) => {
    if (parsed?.id !== undefined && parsed?.id !== null) {
      sendError(parsed.id, -32603, err instanceof Error ? err.message : String(err))
    }
  })
})
