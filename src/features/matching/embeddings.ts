import { readFile } from "node:fs/promises"
import { join } from "node:path"

async function loadEncoder() {
  const dir = join(process.cwd(), ".models", "minilm")
  const json = async (file: string) => JSON.parse(await readFile(join(dir, file), "utf8"))
  const [{ Tokenizer }, { InferenceSession, Tensor }] = await Promise.all([
    import("@huggingface/tokenizers"), import("onnxruntime-node"),
  ])
  const tokenizer = new Tokenizer(await json("tokenizer.json"), await json("tokenizer_config.json"))
  const session = await InferenceSession.create(join(dir, "model_quantized.onnx"), {
    intraOpNumThreads: 2, interOpNumThreads: 1, executionProviders: ["cpu"],
  })
  return async (texts: string[]) => {
    const rows = texts.map(text => {
      const ids = tokenizer.encode(text.slice(0, 4000)).ids
      return ids.length > 256 ? [...ids.slice(0, 255), ids[ids.length - 1]] : ids
    })
    const width = Math.max(...rows.map(row => row.length))
    const shape = [rows.length, width]
    const input = new BigInt64Array(width * rows.length)
    const mask = new BigInt64Array(input.length)
    rows.forEach((row, i) => {
      input.set(row.map(BigInt), i * width)
      mask.fill(BigInt(1), i * width, i * width + row.length)
    })
    const { last_hidden_state: hidden } = await session.run({
      input_ids: new Tensor("int64", input, shape),
      attention_mask: new Tensor("int64", mask, shape),
      token_type_ids: new Tensor("int64", new BigInt64Array(input.length), shape),
    })
    // Pool non-padding tokens only. Normalized vectors allow direct cosine comparisons.
    const dimensions = hidden.dims[2]
    const values = hidden.data as Float32Array
    return rows.map((row, i) => {
      const vector = Array<number>(dimensions).fill(0)
      for (let j = 0; j < row.length; j++) {
        const offset = (i * width + j) * dimensions
        for (let k = 0; k < dimensions; k++) vector[k] += values[offset + k]
      }
      const norm = Math.hypot(...vector) || 1
      return vector.map(value => value / norm)
    })
  }
}

let encoder: ReturnType<typeof loadEncoder> | undefined
export async function embed(texts: string[]): Promise<number[][] | null> {
  if (!texts.length) return []
  try {
    const encode = await (encoder ??= loadEncoder())
    const results: number[][] = []
    for (let start = 0; start < texts.length; start += 8) {
      results.push(...await encode(texts.slice(start, start + 8)))
    }
    return results
  } catch {
    // A deployment without the model still supports ordinary text search.
    return null
  }
}

export function cosine(a: number[], b: number[]) {
  return a.reduce((sum, value, index) => sum + value * b[index], 0)
}
