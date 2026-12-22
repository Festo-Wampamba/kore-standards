type Incident = "request_error" | "database_unavailable" | "board_unavailable" | "slow_board"

export function report(incident: Incident, durationMs?: number) {
  // Only fixed event names and timing. Never serialize requests, errors, SQL or identifiers.
  console.warn(JSON.stringify({
    service: "kore", incident, at: new Date().toISOString(),
    durationMs: durationMs == null ? undefined : Math.round(durationMs),
  }))
}

export async function health(check: string, database: () => Promise<unknown>) {
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  if (check === "live") return Response.json({status:"live"}, {headers})
  if (check !== "ready") return new Response(null, {status:404,headers})
  try {
    await database()
    return Response.json({status:"ready"}, {headers})
  } catch {
    report("database_unavailable")
    return Response.json({status:"unavailable"}, {status:503,headers})
  }
}
