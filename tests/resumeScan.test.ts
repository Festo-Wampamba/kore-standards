import assert from "node:assert/strict"
import { createServer, type Socket } from "node:net"
import test from "node:test"
import { maxResumeBytes } from "../src/features/users/resumeLimits"
import { scanResume } from "../src/features/users/resumeScan"

const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "ascii")

async function withClamd(
  respond: ((socket: Socket, payload: Buffer) => void) | null,
  run: (port: number, received: () => Buffer) => Promise<void>,
) {
  let received = Buffer.alloc(0)
  const sockets = new Set<Socket>()
  const server = createServer({ allowHalfOpen: true }, socket => {
    sockets.add(socket)
    socket.once("close", () => sockets.delete(socket))
    socket.on("data", chunk => { received = Buffer.concat([received, chunk]) })
    socket.on("end", () => { if (respond) respond(socket, received) })
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => resolve())
  })
  const address = server.address()
  assert(address && typeof address !== "string")
  try {
    await run(address.port, () => received)
  } finally {
    for (const socket of sockets) socket.destroy()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
}

function streamPayload(data: Buffer): Buffer {
  const prefix = Buffer.from("zINSTREAM\0", "ascii")
  assert.ok(data.subarray(0, prefix.length).equals(prefix))
  let offset = prefix.length
  const chunks: Buffer[] = []
  for (;;) {
    assert.ok(offset + 4 <= data.length)
    const length = data.readUInt32BE(offset)
    offset += 4
    if (length === 0) break
    assert.ok(offset + length <= data.length)
    chunks.push(data.subarray(offset, offset + length))
    offset += length
  }
  return Buffer.concat(chunks)
}

test("unconfigured local development skips ClamAV without rejecting a valid PDF", async () => {
  const previous = process.env.CLAMAV_HOST
  const previousRequired = process.env.CLAMAV_REQUIRED
  const previousClerkSecret = process.env.CLERK_SECRET_KEY
  delete process.env.CLAMAV_HOST
  delete process.env.CLAMAV_REQUIRED
  delete process.env.CLERK_SECRET_KEY
  try {
    assert.deepEqual(await scanResume(pdf), { ok: true, status: "disabled" })
  } finally {
    if (previous == null) delete process.env.CLAMAV_HOST
    else process.env.CLAMAV_HOST = previous
    if (previousRequired == null) delete process.env.CLAMAV_REQUIRED
    else process.env.CLAMAV_REQUIRED = previousRequired
    if (previousClerkSecret == null) delete process.env.CLERK_SECRET_KEY
    else process.env.CLERK_SECRET_KEY = previousClerkSecret
  }
})

test("fails closed when scanning is required but no ClamAV host is configured", async () => {
  const previousHost = process.env.CLAMAV_HOST
  const previousRequired = process.env.CLAMAV_REQUIRED
  const previousClerkSecret = process.env.CLERK_SECRET_KEY
  delete process.env.CLAMAV_HOST
  try {
    process.env.CLAMAV_REQUIRED = "true"
    delete process.env.CLERK_SECRET_KEY
    const required = await scanResume(pdf)
    assert.equal(required.ok, false)
    if (!required.ok) assert.equal(required.reason, "unavailable")

    delete process.env.CLAMAV_REQUIRED
    process.env.CLERK_SECRET_KEY = "sk_live_test"
    const live = await scanResume(pdf)
    assert.equal(live.ok, false)
    if (!live.ok) assert.equal(live.reason, "unavailable")
  } finally {
    if (previousHost == null) delete process.env.CLAMAV_HOST
    else process.env.CLAMAV_HOST = previousHost
    if (previousRequired == null) delete process.env.CLAMAV_REQUIRED
    else process.env.CLAMAV_REQUIRED = previousRequired
    if (previousClerkSecret == null) delete process.env.CLERK_SECRET_KEY
    else process.env.CLERK_SECRET_KEY = previousClerkSecret
  }
})

test("sends the PDF through clamd INSTREAM and accepts a clean response", async () => {
  await withClamd(
    (socket, payload) => {
      assert.deepEqual(streamPayload(payload), pdf)
      socket.end(Buffer.from("stream: OK\0", "ascii"))
    },
    async port => {
      assert.deepEqual(await scanResume(pdf, { host: "127.0.0.1", port }), { ok: true, status: "clean" })
    },
  )

  await withClamd(
    socket => socket.end(Buffer.from("stream: NOT OK\0", "ascii")),
    async port => {
      const result = await scanResume(pdf, { host: "127.0.0.1", port })
      assert.equal(result.ok, false)
      if (!result.ok) assert.equal(result.reason, "malformed")
    },
  )
})

test("rejects infected and malformed scanner responses without exposing scanner details", async () => {
  await withClamd(
    socket => socket.end(Buffer.from("stream: Eicar-Test-Signature FOUND\0", "ascii")),
    async port => {
      const result = await scanResume(pdf, { host: "127.0.0.1", port })
      assert.equal(result.ok, false)
      if (!result.ok) {
        assert.equal(result.reason, "infected")
        assert.equal(result.message, "The résumé was rejected by the security scanner. Please upload a different PDF.")
        assert.doesNotMatch(result.message, /Eicar|Signature/i)
      }
    },
  )

  await withClamd(
    socket => socket.end(Buffer.from("not clamd", "ascii")),
    async port => {
      const result = await scanResume(pdf, { host: "127.0.0.1", port })
      assert.equal(result.ok, false)
      if (!result.ok) assert.equal(result.reason, "malformed")
    },
  )
})

test("fails closed on timeout, unavailable hosts, invalid ports, and malformed PDFs", async () => {
  await withClamd(null, async port => {
    const result = await scanResume(pdf, { host: "127.0.0.1", port, timeoutMs: 40 })
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(result.reason, "timeout")
  })

  const unavailable = await scanResume(pdf, { host: "127.0.0.1", port: 1, timeoutMs: 100 })
  assert.equal(unavailable.ok, false)
  if (!unavailable.ok) assert.equal(unavailable.reason, "unavailable")

  const invalidPort = await scanResume(pdf, { host: "127.0.0.1", port: 0 })
  assert.equal(invalidPort.ok, false)
  if (!invalidPort.ok) assert.equal(invalidPort.reason, "unavailable")

  const malformed = await scanResume(Buffer.from("not a PDF"), { host: "127.0.0.1", port: 3310 })
  assert.equal(malformed.ok, false)
  if (!malformed.ok) assert.equal(malformed.reason, "malformed")
  const oversized = await scanResume(Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(maxResumeBytes)]), {
    host: "127.0.0.1",
    port: 3310,
  })
  assert.equal(oversized.ok, false)
  if (!oversized.ok) assert.equal(oversized.reason, "malformed")
})
