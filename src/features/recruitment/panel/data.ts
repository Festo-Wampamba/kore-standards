import { and, desc, eq, isNotNull, ne } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  HiringEventTable as events,
  JobListingApplicationTable as applications,
  JobListingTable as jobs,
  OrganizationTable as organizations,
  PanelCardTable as cards,
  UserTable as users,
} from "@/drizzle/schema"
import type { HiringEvent } from "@/drizzle/schema"
import { activeAppointment } from "../workflow"
import type { Actor } from "../access"
import { panelCardSchema, type PanelCardInput, type PanelRecommendation } from "./schema"
import { alias } from "drizzle-orm/pg-core"
import { z } from "zod"

const reviewers = alias(users, "panel_card_reviewer")

export type PanelCard = {
  jobListingId: string
  userId: string
  reviewerId: string
  reviewerName: string | null
  technical: number
  communication: number
  problemSolving: number
  evidence: string
  recommendation: PanelRecommendation
  updatedAt: Date
}

export type PanelCandidate = {
  userId: string
  name: string
  stage: string
  introducedAt: Date
  /** Latest hiring-event version, used to prevent stale final actions. */
  version: number
  cards: PanelCard[]
  /** True only while this actor may submit a new/updated card. */
  canWrite: boolean
}

export type PanelComparison = {
  jobListingId: string
  title: string
  organizationId: string
  organizationName: string
  candidates: PanelCandidate[]
}

function canRead(a: Actor): a is Actor & { orgId: string } {
  return !!a.orgId && (a.rate || a.stage)
}

function canWrite(a: Actor): a is Actor & { orgId: string } {
  return !!a.orgId && a.rate
}

async function interviewEvents(jobListingId: string, userId?: string) {
  const rows = await db.select({
    jobListingId: events.jobListingId,
    userId: events.userId,
    version: events.version,
    kind: events.kind,
    scheduledAt: events.scheduledAt,
    createdAt: events.createdAt,
    actorId: events.actorId,
    message: events.message,
  }).from(events)
    .where(and(
      eq(events.jobListingId, jobListingId),
      userId ? eq(events.userId, userId) : undefined,
    ))
    .orderBy(desc(events.version))
  return rows
}

function appointmentHasStarted(history: ReadonlyArray<Pick<HiringEvent, "kind" | "scheduledAt">>) {
  const appointment = activeAppointment(history)
  return appointment != null && appointment.getTime() <= Date.now()
}

/**
 * Save only the current actor's card. The row is writable after the scheduled
 * interview starts (or once the existing workflow marks the application
 * interviewed); this function intentionally has no stage/hiring side effect.
 */
export async function saveCard(a: Actor, input: PanelCardInput): Promise<boolean> {
  const parsed = panelCardSchema.safeParse(input)
  if (!parsed.success || !canWrite(a) || !z.uuid().safeParse(input.jobListingId).success) return false
  const value = parsed.data

  try {
    return await db.transaction(async tx => {
      const organizationId = a.orgId
      if (!organizationId) return false
      // Serialize the eligibility check and the upsert on the application. A
      // stale page cannot sneak a card in after the application is finalized.
      const [scope] = await tx.select({
        organizationId: jobs.organizationId,
        candidateStage: applications.stage,
      }).from(applications)
        .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
        .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
        .where(and(
          eq(applications.jobListingId, value.jobListingId),
          eq(applications.userId, value.userId),
          eq(jobs.organizationId, organizationId),
          isNotNull(organizations.verifiedAt),
          isNotNull(jobs.approvedAt),
          isNotNull(applications.introducedAt),
          ne(applications.userId, a.userId),
        ))
        .for("update", { of: applications })
        .limit(1)
      if (!scope || (scope.candidateStage !== "interviewed" && scope.candidateStage !== "interested")) return false
      if (scope.candidateStage === "interested") {
        const history = await tx.select({
          kind: events.kind,
          scheduledAt: events.scheduledAt,
        }).from(events)
          .where(and(eq(events.jobListingId, value.jobListingId), eq(events.userId, value.userId)))
          .orderBy(desc(events.version))
        if (!appointmentHasStarted(history)) return false
      }
      await tx.insert(cards).values({
        jobListingId: value.jobListingId,
        userId: value.userId,
        reviewerId: a.userId,
        technical: value.technical,
        communication: value.communication,
        problemSolving: value.problemSolving,
        evidence: value.evidence,
        recommendation: value.recommendation,
        updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: [cards.jobListingId, cards.userId, cards.reviewerId],
        set: {
          technical: value.technical,
          communication: value.communication,
          problemSolving: value.problemSolving,
          evidence: value.evidence,
          recommendation: value.recommendation,
          updatedAt: new Date(),
        },
      })
      return true
    })
  } catch {
    return false
  }
}

async function readVacancy(a: Actor, jobListingId: string) {
  const organizationId = a.orgId
  if (!canRead(a) || !organizationId || !z.uuid().safeParse(jobListingId).success) return null
  const [row] = await db.select({
    jobListingId: jobs.id,
    title: jobs.title,
    organizationId: jobs.organizationId,
    organizationName: organizations.name,
  }).from(jobs)
    .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
    .where(and(
      eq(jobs.id, jobListingId),
      eq(jobs.organizationId, organizationId),
      isNotNull(jobs.approvedAt),
      isNotNull(organizations.verifiedAt),
    ))
    .limit(1)
  return row ?? null
}

/**
 * Load one vacancy's introduced candidates and their independent reviewer
 * cards. The permission gate runs before candidate or card data is queried.
 */
export async function loadComparison(a: Actor, jobListingId: string): Promise<PanelComparison | null> {
  const vacancy = await readVacancy(a, jobListingId)
  if (!vacancy) return null

  const candidateRows = await db.select({
    userId: applications.userId,
    name: users.name,
    stage: applications.stage,
    introducedAt: applications.introducedAt,
  }).from(applications)
    .innerJoin(users, eq(users.id, applications.userId))
    .where(and(
      eq(applications.jobListingId, jobListingId),
      isNotNull(applications.introducedAt),
      ne(applications.userId, a.userId),
    ))
    .orderBy(desc(applications.introducedAt), applications.userId)

  if (!candidateRows.length) {
    return { ...vacancy, candidates: [] }
  }

  const cardRows = await db.select({
    jobListingId: cards.jobListingId,
    userId: cards.userId,
    reviewerId: cards.reviewerId,
    reviewerName: reviewers.name,
    technical: cards.technical,
    communication: cards.communication,
    problemSolving: cards.problemSolving,
    evidence: cards.evidence,
    recommendation: cards.recommendation,
    updatedAt: cards.updatedAt,
  }).from(cards)
    .innerJoin(applications, and(
      eq(applications.jobListingId, cards.jobListingId),
      eq(applications.userId, cards.userId),
    ))
    .innerJoin(jobs, eq(jobs.id, cards.jobListingId))
    .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
    .leftJoin(reviewers, eq(reviewers.id, cards.reviewerId))
    .where(and(
      eq(cards.jobListingId, jobListingId),
      eq(jobs.organizationId, vacancy.organizationId),
      isNotNull(jobs.approvedAt),
      isNotNull(organizations.verifiedAt),
      isNotNull(applications.introducedAt),
      ne(applications.userId, a.userId),
    ))
    .orderBy(desc(cards.updatedAt), cards.reviewerId)

  const cardsByCandidate = new Map<string, PanelCard[]>()
  for (const row of cardRows) {
    const card: PanelCard = {
      jobListingId: row.jobListingId,
      userId: row.userId,
      reviewerId: row.reviewerId,
      reviewerName: row.reviewerName,
      technical: row.technical,
      communication: row.communication,
      problemSolving: row.problemSolving,
      evidence: row.evidence,
      recommendation: row.recommendation as PanelRecommendation,
      updatedAt: row.updatedAt,
    }
    const list = cardsByCandidate.get(row.userId) ?? []
    list.push(card)
    cardsByCandidate.set(row.userId, list)
  }

  const histories = new Map<string, HiringEvent[]>()
  for (const event of await interviewEvents(jobListingId)) {
    const history = histories.get(event.userId) ?? []
    history.push(event)
    histories.set(event.userId, history)
  }

  return {
    ...vacancy,
    candidates: candidateRows.map(row => ({
      userId: row.userId,
      name: row.name,
      stage: row.stage,
      introducedAt: row.introducedAt as Date,
      version: histories.get(row.userId)?.[0]?.version ?? 0,
      cards: cardsByCandidate.get(row.userId) ?? [],
      canWrite: a.rate && (row.stage === "interviewed" || row.stage === "interested" &&
        appointmentHasStarted(histories.get(row.userId) ?? [])),
    })),
  }
}

/** List only approved vacancies this organization may compare. */
export async function comparisonVacancies(a: Actor) {
  const organizationId = a.orgId
  if (!canRead(a) || !organizationId) return []
  return db.select({
    jobListingId: jobs.id,
    title: jobs.title,
  }).from(jobs)
    .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
    .where(and(
      eq(jobs.organizationId, organizationId),
      isNotNull(jobs.approvedAt),
      isNotNull(organizations.verifiedAt),
    ))
    .orderBy(desc(jobs.updatedAt), jobs.id)
}
