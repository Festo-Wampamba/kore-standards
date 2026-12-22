import { createHash } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"

const base = "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9/"
const directory = ".models/minilm"
const artifacts = {
  "tokenizer.json": "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
  "tokenizer_config.json": "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
  "onnx/model_quantized.onnx": "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
}
const digest = data => createHash("sha256").update(data).digest("hex")
await mkdir(directory, { recursive: true })
for (const [name, expected] of Object.entries(artifacts)) {
  const path = join(directory, basename(name))
  if (await readFile(path).then(digest).catch(() => null) === expected) continue
  const response = await fetch(base + name, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok) throw new Error(`Model setup failed for ${name} (${response.status})`)
  const data = Buffer.from(await response.arrayBuffer())
  if (digest(data) !== expected) throw new Error(`Unexpected checksum for ${name}`)
  const temp = path + "." + process.pid
  await writeFile(temp, data)
  await rename(temp, path)
}
console.log("Verified local MiniLM model and tokenizer.")
