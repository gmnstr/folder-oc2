// Minimal ambient declarations so the suite typechecks without node_modules.
// Runtime is Bun/Node; these cover only the node: modules this suite imports.

declare module "node:fs" {
  export interface Stats { isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean; size: number }
  export interface Dirent { name: string; isFile(): boolean; isDirectory(): boolean }
  export function readFileSync(path: string, encoding: "utf8"): string
  export function readFileSync(path: string): Uint8Array
  export function writeFileSync(path: string, data: string | Uint8Array, options?: { encoding?: "utf8"; mode?: number }): void
  export function appendFileSync(path: string, data: string | Uint8Array, options?: { encoding?: "utf8" }): void
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options?: { recursive?: boolean; mode?: number }): string | undefined
  export function mkdtempSync(prefix: string): string
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
  export function readdirSync(path: string): string[]
  export function readdirSync(path: string, options: { withFileTypes: true }): Dirent[]
  export function statSync(path: string): Stats
  export function lstatSync(path: string): Stats
  export function realpathSync(path: string): string
  export function renameSync(oldPath: string, newPath: string): void
  export function symlinkSync(target: string, path: string): void
  export function chmodSync(path: string, mode: number): void
  export function cpSync(source: string, destination: string, options?: { recursive?: boolean }): void
  export function copyFileSync(source: string, destination: string): void
  export function openSync(path: string, flags: string): number
  export function closeSync(fd: number): void
  export function writeSync(fd: number, data: string): number
}

declare module "node:path" {
  export function join(...parts: string[]): string
  export function resolve(...parts: string[]): string
  export function dirname(path: string): string
  export function basename(path: string, suffix?: string): string
  export function relative(from: string, to: string): string
  export function isAbsolute(path: string): boolean
  export const delimiter: string
}

declare module "node:os" {
  export function tmpdir(): string
  export function homedir(): string
  export function hostname(): string
}

declare module "node:crypto" {
  export interface Hash { update(data: string | Uint8Array, encoding?: string): Hash; digest(encoding: "hex"): string; digest(): Uint8Array }
  export function createHash(algorithm: string): Hash
  export function randomBytes(size: number): { toString(encoding: "hex"): string }
}

declare module "node:http" {
  export interface IncomingHttpHeaders { [key: string]: string | string[] | undefined }
  export interface IncomingMessage {
    method?: string
    url?: string
    headers: IncomingHttpHeaders
    on(event: "data", listener: (chunk: string | Uint8Array) => void): void
    on(event: "end", listener: () => void): void
    on(event: "error", listener: (error: Error) => void): void
    on(event: "close", listener: () => void): void
  }
  export interface ServerResponse {
    statusCode: number
    setHeader(name: string, value: string): void
    writeHead(status: number, headers?: Record<string, string>): void
    write(chunk: string | Uint8Array): boolean
    end(chunk?: string | Uint8Array): void
    flushHeaders?(): void
  }
  export interface Server {
    listen(port: number, host: string, listener?: () => void): Server
    close(callback?: () => void): Server
    address(): { port: number; address: string } | string | null
    on(event: string, listener: (...args: unknown[]) => void): Server
  }
  export function createServer(handler?: (req: IncomingMessage, res: ServerResponse) => void): Server
}

declare module "node:child_process" {
  export interface ChildProcess {
    pid?: number
    exitCode: number | null
    signalCode: string | null
    killed: boolean
    stdout: { on(event: "data", listener: (chunk: string | Uint8Array) => void): void } | null
    stderr: { on(event: "data", listener: (chunk: string | Uint8Array) => void): void } | null
    on(event: "exit", listener: (code: number | null, signal: string | null) => void): void
    on(event: "error", listener: (error: Error) => void): void
    kill(signal?: string): boolean
  }
  export interface SpawnOptions {
    cwd?: string
    env?: Record<string, string>
    stdio?: Array<"ignore" | "pipe" | "inherit">
    detached?: boolean
  }
  export function spawn(command: string, args: string[], options?: SpawnOptions): ChildProcess
  export function spawnSync(command: string, args: string[], options?: SpawnOptions & { timeout?: number }): {
    status: number | null
    signal: string | null
    stdout: string | Uint8Array
    stderr: string | Uint8Array
    error?: Error
  }
}

declare module "node:assert/strict" {
  export function equal(actual: unknown, expected: unknown, message?: string): void
  export function notEqual(actual: unknown, expected: unknown, message?: string): void
  export function deepEqual(actual: unknown, expected: unknown, message?: string): void
  export function ok(value: unknown, message?: string): void
  export function match(value: string, pattern: RegExp, message?: string): void
}

declare module "node:url" {
  export function fileURLToPath(url: string | URL): string
}

declare interface NodeJSProcess {
  argv: string[]
  env: Record<string, string | undefined>
  exitCode: number | undefined
  exit(code?: number): never
  cwd(): string
  platform: string
  pid: number
  stdout: { write(text: string): boolean }
  stderr: { write(text: string): boolean }
  on(event: string, listener: (...args: unknown[]) => void): NodeJSProcess
  kill(pid: number, signal?: string): boolean
  versions: Record<string, string>
}
declare const process: NodeJSProcess

declare interface BufferLike {
  [index: number]: number
  length: number
  toString(encoding?: "utf8" | "hex" | "base64"): string
  slice(start?: number, end?: number): BufferLike
  subarray(start?: number, end?: number): BufferLike
}
declare const Buffer: {
  from(data: string, encoding?: "utf8" | "hex" | "base64"): BufferLike
  from(data: Uint8Array): BufferLike
  concat(chunks: BufferLike[]): BufferLike
  byteLength(text: string, encoding?: "utf8"): number
  isBuffer(value: unknown): boolean
}

declare interface ImportMeta { url: string }

declare module "node:net" {
  export interface AddressInfo { address: string; port: number; family: string }
  export interface Server {
    listen(port: number, host: string, listener?: () => void): Server
    once(event: string, listener: (...args: unknown[]) => void): Server
    close(callback?: () => void): Server
    address(): AddressInfo | string | null
    on(event: string, listener: (...args: unknown[]) => void): Server
    unref(): void
  }
  export interface Socket {
    setTimeout(ms: number, callback: () => void): void
    on(event: "connect" | "error", listener: (...args: unknown[]) => void): Socket
    destroy(): void
  }
  export function createServer(): Server
  export function connect(options: { host: string; port: number }): Socket
}

declare module "node:https" {
  import type { IncomingMessage, ServerResponse, Server } from "node:http"
  export function createServer(options: { key: string | Uint8Array; cert: string | Uint8Array }, handler?: (req: IncomingMessage, res: ServerResponse) => void): Server
}

declare module "bun:sqlite" {
  export class Database {
    constructor(path: string, options?: { readonly?: boolean })
    query(sql: string): { get(...params: unknown[]): Record<string, unknown> | null; all(...params: unknown[]): Array<Record<string, unknown>> }
    close(): void
  }
}

declare namespace Bun {
  interface SpawnOptions {
    cwd?: string
    env?: Record<string, string> | NodeJS.ProcessEnvLike
    stdout?: "pipe" | "inherit" | "ignore" | number
    stderr?: "pipe" | "inherit" | "ignore" | number
    stdin?: "pipe" | "inherit" | "ignore" | number
    detached?: boolean
    timeout?: number
  }
  interface SpawnedProcess {
    pid: number
    exitCode: number | null
    stdout: ReadableStream<Uint8Array> | null
    stderr: ReadableStream<Uint8Array> | null
    kill(signal?: number | string): void
    exited: Promise<number>
  }
  interface SyncResult {
    exitCode: number
    signalCode: string | null
    success: boolean
    stdout: Uint8Array
    stderr: Uint8Array
  }
  function spawn(cmd: string[], options?: SpawnOptions): SpawnedProcess
  function spawnSync(cmd: string[], options?: SpawnOptions): SyncResult
  function sleep(ms: number): Promise<void>
  function write(path: string, data: string | Uint8Array): Promise<number>
  function file(path: string): { text(): Promise<string>; exists(): Promise<boolean> }
}

declare interface NodeJS {
  namespace: never
}
declare interface NodeJSProcess {
  version: string
  pid: number
}
