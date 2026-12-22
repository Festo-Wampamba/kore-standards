import { isIP } from "node:net"
import { createConnection, type Socket } from "node:net"
import { maxResumeBytes } from "./resumeLimits"

const defaultClamavPort = 3310
const scanTimeoutMs = 10_000
const maxClamavResponseBytes = 4 * 1024
const streamChunkBytes = 64 * 1024
const instreamCommand = Buffer.from("zINSTREAM\0", "ascii")
const cleanResponse = Buffer.from("stream: OK\0", "ascii")

export type ResumeScanOptions = {
  host?: string
  port?: number
  timeoutMs?: number
}

export type ResumeScanResult =
  | { ok: true; status: "clean" | "disabled" }
  | {
      ok: false
      reason: "infected" | "unavailable" | "malformed" | "timeout"
      message: string
    }

type FailureReason = "infected" | "unavailable" | "malformed" | "timeout"

const unavailableMessage = "Résumé security scanning is temporarily unavailable. Please try again later."
const malformedMessage = "The résumé could not be verified by the security scanner. Please upload the PDF again."
const infectedMessage = "The résumé was rejected by the security scanner. Please upload a different PDF."

function failure(reason: FailureReason, message: string): ResumeScanResult {
  return { ok: false, reason, message }
}

function validHost(host: string): boolean {
  if (host.length === 0 || host.length > 253 || /\s|[/:#?]/.test(host)) return false
  if (isIP(host)) return true
  return host.split(".").every(label =>
    label.length > 0 && label.length <= 63 && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label),
  )
}

function configuredClamav(options: ResumeScanOptions):
  | { enabled: false }
  | { enabled: true; host: string; port: number; timeoutMs: number }
  | { enabled: true; invalid: true } {
  const host = (options.host ?? process.env.CLAMAV_HOST ?? "").trim()
  const required = process.env.CLAMAV_REQUIRED === "true" || process.env.CLERK_SECRET_KEY?.startsWith("sk_live_")
  if (!host) return required ? { enabled: true, invalid: true } : { enabled: false }

  const rawPort = options.port ?? process.env.CLAMAV_PORT ?? String(defaultClamavPort)
  const port = typeof rawPort === "number" ? rawPort : Number(rawPort)
  const timeoutMs = options.timeoutMs ?? scanTimeoutMs
  if (!validHost(host) || !Number.isInteger(port) || port < 1 || port > 65_535 ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    return { enabled: true, invalid: true }
  }
  return { enabled: true, host, port, timeoutMs }
}

function isPdf(content: Buffer): boolean {
  return /^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(content.subarray(0, 10).toString("latin1"))
}

function parseClamavResponse(response: Buffer): ResumeScanResult {
  if (response.length === cleanResponse.length && response.equals(cleanResponse)) {
    return { ok: true, status: "clean" }
  }
  const terminator = response.indexOf(0)
  if (terminator < 0 || terminator !== response.length - 1 || response.lastIndexOf(0) !== terminator) {
    return failure("malformed", malformedMessage)
  }
  const text = response.subarray(0, terminator).toString("utf8")
  if (/^stream:\s+.+\s+FOUND$/.test(text)) return failure("infected", infectedMessage)
  return failure("malformed", malformedMessage)
}

function sendInstream(socket: Socket, content: Buffer) {
  socket.write(instreamCommand)
  for (let offset = 0; offset < content.length; offset += streamChunkBytes) {
    const chunk = content.subarray(offset, Math.min(offset + streamChunkBytes, content.length))
    const length = Buffer.alloc(4)
    length.writeUInt32BE(chunk.length)
    socket.write(length)
    socket.write(chunk)
  }
  socket.end(Buffer.alloc(4))
}

async function scanWithClamav(
  content: Buffer,
  config: Extract<ReturnType<typeof configuredClamav>, { enabled: true; host: string }>,
): Promise<ResumeScanResult> {
  return new Promise(resolve => {
    let socket: Socket
    let settled = false
    let response = Buffer.alloc(0)
    const timer = setTimeout(() => finish(failure("timeout", unavailableMessage)), config.timeoutMs)
    timer.unref()

    const finish = (result: ResumeScanResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket?.destroy()
      resolve(result)
    }

    try {
      socket = createConnection({ host: config.host, port: config.port })
    } catch {
      finish(failure("unavailable", unavailableMessage))
      return
    }

    socket.setNoDelay(true)
    socket.setTimeout(config.timeoutMs, () => finish(failure("timeout", unavailableMessage)))
    socket.on("connect", () => {
      try {
        sendInstream(socket, content)
      } catch {
        finish(failure("unavailable", unavailableMessage))
      }
    })
    socket.on("data", chunk => {
      if (settled) return
      const next = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      response = Buffer.concat([response, next])
      if (response.length > maxClamavResponseBytes) {
        finish(failure("malformed", malformedMessage))
        return
      }
      if (response.includes(0)) finish(parseClamavResponse(response))
    })
    socket.on("error", () => finish(failure("unavailable", unavailableMessage)))
    socket.on("close", () => {
      if (!settled) finish(response.length === 0
        ? failure("unavailable", unavailableMessage)
        : parseClamavResponse(response))
    })
  })
}

/**
 * Scans a validated résumé through clamd's INSTREAM protocol. No temporary
 * files are written. With no CLAMAV_HOST configured, local development keeps
 * the existing upload path and reports the scan as disabled.
 */
export async function scanResume(content: Buffer, options: ResumeScanOptions = {}): Promise<ResumeScanResult> {
  if (!Buffer.isBuffer(content) || content.length === 0 || content.length > maxResumeBytes || !isPdf(content)) {
    return failure("malformed", malformedMessage)
  }

  const config = configuredClamav(options)
  if (!config.enabled) return { ok: true, status: "disabled" }
  if ("invalid" in config) return failure("unavailable", unavailableMessage)

  try {
    return await scanWithClamav(content, config)
  } catch {
    return failure("unavailable", unavailableMessage)
  }
}
