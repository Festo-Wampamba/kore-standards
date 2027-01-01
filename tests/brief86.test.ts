import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { eq, inArray } from "drizzle-orm"
import { extractBrief } from "../src/features/recruitment/brief"
import type { Actor } from "../src/features/recruitment/access"
import { planSchema } from "../src/features/recruitment/plan-input"

test("summary selects only attributed passages and clearly labels fallback", async () => {
  const cards = [{name:"Reviewer", evidence:"Opening. Matched both receipts."},{name:null,evidence:"Asked for an independent check."}]
  const result = await extractBrief("Ledger",cards,async()=>[[1,0],[0,1],[1,0],[1,0]])
  assert.equal(result.method,"Local AI")
  assert.deepEqual(result.excerpts,[{name:"Reviewer",text:"Matched both receipts."},{name:"Panel member",text:"Asked for an independent check."}])
  const fallback = await extractBrief("Ledger",cards,async()=>null)
  assert.equal(fallback.method,"First passages")
  assert.equal(fallback.excerpts[0].text,"Opening.")
  assert.equal(planSchema.safeParse({action:"summary_consent",candidateId:"another",allow:"yes"}).success,false)
})

test("summary requires consent, current employer permission and an introduction", {
  skip: process.env.RUN_DB_TESTS !== "1",
},async t=>{
  assert.match(process.env.DB_NAME ?? "",/_test$/)
  const {db}=await import("../src/drizzle/db")
  const {OrganizationTable:orgs,UserTable:users,JobListingTable:jobs,JobListingApplicationTable:apps,PanelCardTable:cards}=await import("../src/drizzle/schema")
  const {loadBrief}=await import("../src/features/recruitment/brief-data")
  const {updatePlan}=await import("../src/features/recruitment/plans")
  const [orgId,id,userId,reviewerId]=Array.from({length:4},()=>randomUUID())
  const panel:Actor={orgId,userId:reviewerId,rate:true,stage:false,request:false,reviewer:false,verifier:false}
  const candidate={...panel,userId,orgId:undefined,rate:false}
  t.after(async()=>{
    await db.delete(orgs).where(eq(orgs.id,orgId))
    await db.delete(users).where(inArray(users.id,[userId,reviewerId]))
    await db.$client.end()
  })
  await db.insert(orgs).values({id:orgId,name:"Synthetic panel",verifiedAt:new Date()})
  await db.insert(users).values([userId,reviewerId].map(id=>({id,name:"Tester",email:id+"@example.invalid",imageUrl:""})))
  await db.insert(jobs).values({id,organizationId:orgId,title:"Cashier",description:"Sales",type:"contract",locationRequirement:"hybrid",experienceLevel:"junior",status:"published",approvedAt:new Date()})
  await db.insert(apps).values({jobListingId:id,userId})
  const allow={action:"summary_consent",allow:"yes"} as const
  const revoke={...allow,allow:"no"} as const
  assert.equal(await updatePlan(candidate,id,allow),false)
  await db.update(apps).set({introducedAt:new Date(),stage:"interviewed"}).where(eq(apps.jobListingId,id))
  await db.insert(cards).values({jobListingId:id,userId,reviewerId,technical:3,communication:4,problemSolving:4,evidence:"Checked the balance.",recommendation:"discuss"})
  const summarize:typeof extractBrief=async(title,input)=>extractBrief(title,input,async()=>null)
  assert.equal(await loadBrief(panel,id,userId,summarize),null)
  assert.equal(await updatePlan(panel,id,allow),false)
  assert(await updatePlan(candidate,id,allow))
  for(const actor of [{...panel,orgId:randomUUID()},{...panel,rate:false},{...panel,userId}])
    assert.equal(await loadBrief(actor,id,userId,summarize),null)
  assert.equal((await loadBrief(panel,id,userId,summarize))?.excerpts[0].text,"Checked the balance.")
  assert.equal(await loadBrief(panel,id,userId,async(title,input)=>{
    await updatePlan(candidate,id,revoke)
    return summarize(title,input)
  }),null)
  assert.equal(await loadBrief(panel,id,userId,summarize),null)
})
