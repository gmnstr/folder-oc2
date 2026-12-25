#!/usr/bin/env bun
// Angle Suite offline tier CLI.
// Safety: default is dry-run/plan; files are written ONLY when --out <dir> is
// supplied and neither --dry-run nor --plan is set. No network/provider calls;
// never prints secrets. Writes stay under the supplied --out directory.
//
// Usage: bun run angle-suite/bin/offline.ts --out <dir> [--arms all|folder,bili,control]
//   [--tasks all|id,id] [--opencode <bin>] [--folder-daemon <bin>]
//   [--folder-plugin <path>] [--bili-plugin <path>] [--mode scripted|replay]
//   [--prices <json>] [--seed <seed>] [--scratch-root <abs-dir>]
//   [--dry-run|--plan] [--no-extra-cases]

import { resolve } from "node:path"
import { runSuite } from "../src/runner"
import { suiteDirFromModule } from "../src/manifest"
import type { Arm, Mode } from "../src/types"
import { ARMS } from "../src/types"

interface Args {
  out: string | null
  arms: Arm[] | null
  tasks: string[] | null
  opencode: string | null
  folderDaemon: string | null
  folderPlugin: string | null
  biliPlugin: string | null
  biliDist: string | null
  mode: Mode
  prices: string | null
  seed: string | null
  scratchRoot: string | null
  plan: boolean
  extraCases: boolean
  timeoutMs: number | null
  summaryMs: number | null
  stepMs: number | null
  help: boolean
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    out: null, arms: null, tasks: null, opencode: null, folderDaemon: null,
    folderPlugin: null, biliPlugin: null, biliDist: null, mode: "replay", prices: null,
    seed: null, scratchRoot: null, plan: false, extraCases: true, timeoutMs: null, summaryMs: null,
    stepMs: null, help: false,
  }
  const need = (i: number, flag: string): string => {
    const v = argv[i + 1]
    if (!v || v.startsWith("--")) throw new Error(`missing value for ${flag}`)
    return v
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    switch (a) {
      case "--help": case "-h": args.help = true; break
      case "--out": args.out = need(i, a); i++; break
      case "--arms": {
        const v = need(i, a); i++
        if (v === "all") args.arms = [...ARMS]
        else args.arms = v.split(",").map((s) => s.trim()).filter(Boolean) as Arm[]
        break
      }
      case "--tasks": {
        const v = need(i, a); i++
        if (v === "all") args.tasks = null
        else args.tasks = v.split(",").map((s) => s.trim()).filter(Boolean)
        break
      }
      case "--opencode": args.opencode = need(i, a); i++; break
      case "--folder-daemon": args.folderDaemon = need(i, a); i++; break
      case "--folder-plugin": args.folderPlugin = need(i, a); i++; break
      case "--bili-plugin": case "--bili-dist": args.biliPlugin = need(i, a); i++; break
      case "--mode": {
        const v = need(i, a); i++
        if (v !== "scripted" && v !== "replay") throw new Error(`invalid --mode: ${v}`)
        args.mode = v
        break
      }
      case "--prices": args.prices = need(i, a); i++; break
      case "--seed": args.seed = need(i, a); i++; break
      case "--scratch-root": args.scratchRoot = need(i, a); i++; break
      case "--dry-run": case "--plan": args.plan = true; break
      case "--no-extra-cases": args.extraCases = false; break
      case "--timeout-ms": { args.timeoutMs = Number(need(i, a)); i++; break }
      case "--summary-ms": { args.summaryMs = Number(need(i, a)); i++; break }
      case "--step-ms": { args.stepMs = Number(need(i, a)); i++; break }
      default:
        throw new Error(`unknown argument: ${a}`)
    }
  }
  return args
}

const HELP = `Angle Suite offline tier (no paid/live calls)
Usage: bun run angle-suite/bin/offline.ts [options]
  --out <dir>            Write outputs here (omit for dry-run plan)
  --arms all|a,b,c       Arms: folder,bili,control (default all)
  --tasks all|id,id      Tasks: long-coding,long-synthesis,needle (default all)
  --mode scripted|replay Replay (default, deterministic offline-proxy) or scripted
                         (actual pinned OpenCode/arm binaries against local stub)
  --opencode <bin>       OpenCode binary for scripted mode
  --folder-daemon <bin>  folder-oc2d binary for scripted mode
  --folder-plugin <path> folder-oc2 plugin path for scripted mode
  --bili-plugin <path>   billion-context plugin file for scripted mode
  --bili-dist <path>     alias for --bili-plugin (directory or file accepted)
  --folder-daemon/--folder-plugin/--opencode also honor env:
                         ANGLE_FOLDER_DAEMON, ANGLE_FOLDER_PLUGIN,
                         ANGLE_BILI_PLUGIN/ANGLE_BILI_DIST, ANGLE_OPENCODE_BIN
                         (explicit path missing => arm reported unavailable)
  --prices <json>        Override proxy price sheet
  --seed <seed>          Deterministic seed (default angle-suite-v1)
  --scratch-root <dir>   Absolute permitted scratch root for --out, run dirs and
                         fixture temp dirs (default /tmp/work; never /)
  --dry-run, --plan      Print plan only; never write
  --no-extra-cases       Skip auxiliary window-200k/window-1m case matrix
  --help                 Show this help
`

async function main(): Promise<void> {
  let args: Args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`offline: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 2
    return
  }
  if (args.help) {
    process.stdout.write(HELP)
    return
  }
  const { suiteDir, workspaceDir } = suiteDirFromModule(import.meta.url)
  const planOnly = args.plan || !args.out
  try {
    const result = await runSuite({
      suiteDir,
      workspaceDir,
      mode: args.mode,
      arms: args.arms,
      tasks: args.tasks,
      seed: args.seed ?? undefined,
      outDir: args.out,
      scratchRoot: args.scratchRoot ?? undefined,
      planOnly,
      overrides: {
        opencode: args.opencode ? resolve(args.opencode) : null,
        folderDaemon: args.folderDaemon ? resolve(args.folderDaemon) : null,
        folderPlugin: args.folderPlugin ? resolve(args.folderPlugin) : null,
        biliPlugin: args.biliPlugin ? resolve(args.biliPlugin) : null,
        biliDist: args.biliDist ?? null,
      },
      pricesPath: args.prices ? resolve(args.prices) : null,
      extraCases: args.extraCases,
      timeoutMs: args.timeoutMs ?? undefined,
      summaryMs: args.summaryMs ?? undefined,
      stepMs: args.stepMs ?? undefined,
    })
    if (!result.wrote) {
      process.stdout.write(JSON.stringify(result.plan, null, 2) + "\n")
      return
    }
    const doc = result.metrics
    process.stdout.write(JSON.stringify({
      wrote: true,
      out_dir: result.outDir,
      metrics_hash: doc?.hash ?? null,
      runs: doc?.runs.length ?? 0,
      angles: doc?.angles ?? [],
      report: result.outDir ? resolve(result.outDir, "report.md") : null,
    }, null, 2) + "\n")
  } catch (error) {
    process.stderr.write(`offline: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}

await main()
