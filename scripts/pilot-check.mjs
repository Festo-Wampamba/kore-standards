// Read-only smoke test. Limit traffic to a single explicitly supplied app origin.
import { performance } from "node:perf_hooks"

const origin = new URL(process.argv[2] || "http://localhost:3178")
if (!["https:", "http:"].includes(origin.protocol) || origin.username || origin.password || origin.href !== origin.origin+"/") {
  throw new Error("Supply an application origin without credentials or a path")
}

async function read(path, expected = 200) {
  const start = performance.now()
  const response = await fetch(new URL(path, origin), {
    redirect:"manual", signal:AbortSignal.timeout(8000), headers:{"accept-encoding":"identity"},
  })
  const body = await response.text()
  const ms = Math.round(performance.now() - start)
  if (![expected].flat().includes(response.status)) throw new Error(path + " returned " + response.status)
  return { body, ms, bytes:Buffer.byteLength(body), headers:response.headers }
}

async function main() {
  for (const check of ["live","ready"]) {
    const result = await read("/health/"+check)
    if (JSON.parse(result.body).status !== check || !result.headers.get("cache-control")?.includes("no-store")) {
      throw new Error("Unexpected health response")
    }
  }
  await read("/api/resume",[302,303,307,401,403,404])
  await read("/applications",[302,303,307,401,403,404])
  const privacy = await read("/privacy")
  if (!privacy.body.includes("Your account and CV")) throw new Error("Privacy information unavailable")
  const full = await read("/")
  const lite = await read("/lite")
  if (!lite.body.includes("Jobs in Uganda") || /<(script|img|iframe|link)\b/i.test(lite.body) ||
      !lite.headers.get("content-security-policy")?.includes("default-src 'none'")) {
    throw new Error("Unexpected low-data document")
  }
  const times = []
  for (let batch=0;batch<5;batch++) {
    const group = await Promise.all(["Kampala","Jinja","Wakiso","Gulu"].map(place=>read("/lite?place="+place)))
    for (const page of group) {
      if (!page.body.includes("Low-data view")) throw new Error("Missing search page")
      times.push(page.ms)
    }
  }
  times.sort((a,b)=>a-b)
  const p95 = times[Math.ceil(times.length*0.95)-1]
  console.log(JSON.stringify({fullHtmlBytes:full.bytes,liteHtmlBytes:lite.bytes,requests:times.length,
    concurrency:4,medianMs:Math.round((times[9]+times[10])/2),p95Ms:p95}))
  if (p95>1500 || lite.bytes>32768) throw new Error("Low-data pilot budget exceeded")
}
main().catch(error=>{
  console.error("Pilot check failed.", error.message)
  process.exitCode=1
})
