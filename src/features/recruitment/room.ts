import {and, desc, eq, isNotNull, lte} from "drizzle-orm"
import {z} from "zod"
import {db} from "@/drizzle/db"
import {HiringEventTable as events, InterviewRoomTable as rooms, JobListingApplicationTable as applications,
  JobListingTable as jobs, OrganizationTable as orgs} from "@/drizzle/schema"
import type {Actor} from "./access"

export const roomKey = z.object({jobId:z.uuid(),candidateId:z.string().min(1).max(255),version:z.coerce.number().int().positive().max(2147483647)})
export type RoomKey = z.infer<typeof roomKey>
export const roomCommand = z.discriminatedUnion("action",[
  z.strictObject({action:z.enum(["offer","answer"]),sdp:z.string().startsWith("v=0").max(48000)}),
  z.strictObject({action:z.literal("prompt"),revision:z.int().nonnegative(),text:z.string().trim().min(5).max(1600)}),
  z.strictObject({action:z.literal("response"),revision:z.int().nonnegative(),text:z.string().trim().min(1).max(5000)}),
  z.strictObject({action:z.literal("leave")}),
])
type Command = z.infer<typeof roomCommand>

export async function accessRoom(a:Actor, key:RoomKey, command?:Command, now = new Date()) {
  const {jobId,candidateId,version} = key
  return db.transaction(async tx => {
    // Share the application lock with scheduling. A superseded booking can never reopen.
    const query = tx.select({orgId:jobs.organizationId,title:jobs.title,employer:orgs.name})
      .from(applications).innerJoin(jobs,eq(jobs.id,applications.jobListingId))
      .innerJoin(orgs,eq(orgs.id,jobs.organizationId))
      .where(and(eq(applications.jobListingId,jobId),eq(applications.userId,candidateId),
        eq(applications.stage,"interested"),isNotNull(applications.introducedAt),
        isNotNull(jobs.approvedAt),isNotNull(orgs.verifiedAt)))
    const [job] = await query.for(command ? "update" : "share",{of:applications})
    if (!job) return null
    const [latest,booking] = await tx.select().from(events)
      .where(and(eq(events.jobListingId,jobId),eq(events.userId,candidateId)))
      .orderBy(desc(events.version)).limit(2)
    if (latest?.kind !== "candidate_confirmed" || latest.version !== version ||
        booking?.kind !== "schedule" || !booking.scheduledAt || latest.actorId !== candidateId) return null
    const role = a.userId === candidateId ? "candidate" as const : "employer" as const
    if (role === "employer" && (!a.stage || a.orgId !== job.orgId || a.userId !== booking.actorId)) return null
    const starts = booking.scheduledAt.getTime()
    const expiresAt = new Date(starts+30*60000)
    if (now >= expiresAt) return null
    const base = {role,title:job.title,employer:job.employer,starts,ends:expiresAt.getTime()}
    const empty = {offer:null,answer:null,prompt:null,response:null,revision:0}
    if (now.getTime() < starts-300000) return command ? null : {...base,...empty,open:false}
    const where = and(eq(rooms.jobListingId,jobId),eq(rooms.userId,candidateId),eq(rooms.version,version))
    const [row] = await tx.select({offer:rooms.offer,answer:rooms.answer,prompt:rooms.prompt,
      response:rooms.response,revision:rooms.revision}).from(rooms).where(where)
    const state = row ?? empty
    if (!command) return {...base,...state,open:true}
    const host = role === "employer"
    switch(command.action) {
      case "offer":
        if (!host) return null
        state.offer = command.sdp
        state.answer = null
        break
      case "answer":
        if (host || !state.offer) return null
        state.answer = command.sdp
        break
      case "leave":
        state.offer = state.answer = null
        break
      case "prompt":
        if (!host || command.revision !== state.revision || state.response) return null
        state.prompt = command.text
        state.revision++
        break
      case "response":
        if (host || !state.prompt || command.revision !== state.revision) return null
        state.response = command.text
        state.revision++
        break
    }
    await tx.insert(rooms).values({jobListingId:jobId,userId:candidateId,version,expiresAt,...state})
      .onConflictDoUpdate({target:[rooms.jobListingId,rooms.userId,rooms.version],set:state})
    return {...base,...state,open:true}
  })
}
export async function purgeExpiredRooms(now = new Date()) {
  const result = await db.delete(rooms).where(lte(rooms.expiresAt,now))
  return result.rowCount
}
