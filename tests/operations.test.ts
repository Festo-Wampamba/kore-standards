import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"
import { health } from "../src/features/operations/monitor"
import { escapeHtml, plainPage } from "../src/features/operations/plain"

test("health reports database failure without exposing errors or requiring a DB for liveness",async t => {
  const warn = t.mock.method(console,"warn",()=>{})
  const fail = async () => { throw new Error("private query values") }
  assert.equal((await health("live",fail)).status,200)
  assert.equal((await health("unknown",fail)).status,404)
  assert.equal((await health("ready",async()=>1)).status,200)
  const result = await health("ready",fail)
  assert.equal(result.status,503)
  assert.equal(result.headers.get("Cache-Control"),"no-store")
  assert.deepEqual(await result.json(),{status:"unavailable"})
  assert.equal(warn.mock.callCount(),1)
  assert.doesNotMatch(JSON.stringify(warn.mock.calls[0].arguments),/private query/)
})

test("low-data responses tell proxies to preserve script-free HTML",()=>{
  assert.equal(plainPage("Jobs","").headers.get("Cache-Control"),"no-store, no-transform")
})

test("low-data markup escapes vacancy text and search attributes",()=>{
  assert.equal(escapeHtml(`&<>"'`),"&amp;&lt;&gt;&quot;&#39;")
})

test("low-data Uganda search, pagination and detail enforce publication and employer verification",{
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t=>{
  assert.match(process.env.DB_NAME ?? "",/_test$/)
  const {db} = await import("../src/drizzle/db")
  const {JobListingTable: jobs, OrganizationTable: orgs} = await import("../src/drizzle/schema")
  const {GET} = await import("../src/app/lite/route")
  const id = randomUUID()
  const read = (query:string) => GET(new Request("http://localhost/lite?"+query))
  t.after(async()=>{
    await db.delete(orgs).where(eq(orgs.id,id))
    await db.$client.end()
  })
  await db.insert(orgs).values({id,name:id,verifiedAt:new Date()})
  const role = {organizationId:id,title:"Nurse <test>",description:"<script>unsafe</script>",city:"Jinja",
    district:"Jinja",type:"contract",locationRequirement:"hybrid",experienceLevel:"junior",
    approvedAt:new Date(),status:"published",postedAt:new Date(),wage:2000000,wageInterval:"monthly",
    approvalNote:"private-note"} as const
  const rows = await db.insert(jobs).values([...Array.from({length:11},()=>role),{...role,status:"draft"},
    {...role,approvedAt:null}]).returning({id:jobs.id})
  const query = "place=jinja&q="+id
  const first = await (await read(query)).text()
  assert.equal(first.match(/<article>/g)?.length,10)
  assert.equal((await (await read(query+"&page=2")).text()).match(/<article>/g)?.length,1)
  assert.match(first,/UGX.*2,000,000/)
  assert.doesNotMatch(first,/private-note|<script|<img|<test>/)
  assert.doesNotMatch(await (await read("place=Gulu&q="+id)).text(),/<article>/)
  const detail = "job="+rows[0].id
  const body = await (await read(detail)).text()
  assert.match(body,/&lt;script&gt;/)
  assert.doesNotMatch(body,/private-note|<script/)
  for (const row of rows.slice(11)) assert.equal((await read("job="+row.id)).status,404)
  await db.update(orgs).set({verifiedAt:null}).where(eq(orgs.id,id))
  assert.equal((await read(detail)).status,404)
  assert.equal((await read("page=-1")).status,400)
})

test("Dokploy HTTPS origin works over internal HTTP and rejects alternate origins",async()=>{
  const {sameOrigin} = await import("../src/features/operations/origin")
  const origin = "https://jobs.example.org"
  const make = (value:string) => new Request("http://web:3000/api/resume", {
    headers:{origin:value,"x-forwarded-host":"other.example.org"},
  })
  assert.ok(sameOrigin(make(origin),origin+"/"))
  assert.ok(!sameOrigin(make("https://other.example.org"),origin))
  assert.ok(!sameOrigin(make("http://web:3000"),origin))
  assert.ok(!sameOrigin(make("null"),"invalid"))
  assert.ok(sameOrigin(make("http://web:3000"),""))
})
