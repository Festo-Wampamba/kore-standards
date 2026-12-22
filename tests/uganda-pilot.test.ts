import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"
import { embed, cosine } from "../src/features/matching/embeddings"
import { rankJobs, type MatchJob, type RankedJob } from "../src/features/matching/rank"

const vacancy = (
  id: string,
  title: string,
  description: string,
  overrides: Partial<MatchJob> = {},
): MatchJob => ({
  id,
  title,
  description,
  city: "Kampala",
  district: "Kampala",
  wage: 2_000_000,
  wageInterval: "monthly",
  type: "full-time",
  experienceLevel: "mid-level",
  locationRequirement: "hybrid",
  ...overrides,
})

// Synthetic, non-personal vacancies spanning Uganda districts, occupations, wages,
// work arrangements, levels, and employment types.
const vacancies: MatchJob[] = [
  vacancy("kampala-backend", "Senior backend software engineer", "Build Node.js APIs, PostgreSQL services, and secure systems for Kampala teams.", { wage: 3_500_000, experienceLevel: "senior" }),
  vacancy("remote-backend", "Remote software engineer", "Develop TypeScript APIs, PostgreSQL integrations, and cloud services for distributed teams.", { city: null, district: null, wage: 3_000_000, experienceLevel: "senior", locationRequirement: "remote" }),
  vacancy("wakiso-frontend", "Frontend developer", "Build accessible React web applications and collaborate with product teams in Wakiso.", { city: "Kira", district: "Wakiso", wage: 1_800_000 }),
  vacancy("gulu-it-support", "IT support technician", "Resolve device, network, and user support issues for a Gulu office.", { city: "Gulu", district: "Gulu", wage: 1_200_000, experienceLevel: "junior", locationRequirement: "in-office" }),
  vacancy("remote-data", "Remote data analyst", "Analyze health programme data with Excel, SQL, and dashboards for distributed teams.", { city: null, district: null, wage: 2_200_000, locationRequirement: "remote" }),
  vacancy("mbarara-cyber", "Cybersecurity analyst", "Monitor security events, investigate incidents, and harden systems in Mbarara.", { city: "Mbarara", district: "Mbarara", wage: 2_800_000, experienceLevel: "senior", locationRequirement: "in-office" }),
  vacancy("kampala-nurse", "Registered nurse", "Provide patient assessment, clinical care, triage, and health education in Kampala.", { wage: 2_200_000 }),
  vacancy("mbarara-nurse", "Staff nurse", "Deliver maternal and medical nursing services in an Mbarara hospital.", { city: "Mbarara", district: "Mbarara", wage: 1_700_000, locationRequirement: "in-office" }),
  vacancy("gulu-midwife", "Midwife", "Support antenatal care, safe delivery, and postnatal follow-up in Gulu.", { city: "Gulu", district: "Gulu", wage: 1_500_000, locationRequirement: "in-office" }),
  vacancy("remote-health", "Remote telehealth coordinator", "Coordinate virtual patient follow-up, appointments, and clinical referrals.", { city: null, district: null, wage: 1_600_000, experienceLevel: "junior", locationRequirement: "remote" }),
  vacancy("jinja-pharmacy", "Pharmacy assistant", "Dispense medicines, manage stock, and support patients at a Jinja pharmacy.", { city: "Jinja", district: "Jinja", wage: 1_000_000, experienceLevel: "junior", locationRequirement: "in-office" }),
  vacancy("kampala-accountant", "Accountant", "Prepare ledgers, bank reconciliations, and monthly financial reports in Kampala.", { wage: 2_400_000, locationRequirement: "in-office" }),
  vacancy("entebbe-procurement", "Procurement officer", "Manage supplier quotations, contracts, and purchasing in Entebbe.", { city: "Entebbe", district: "Wakiso", wage: 1_800_000 }),
  vacancy("mbale-cashier", "Cashier", "Handle point of sale, receipts, and daily reconciliation in Mbale.", { city: "Mbale", district: "Mbale", wage: 850_000, experienceLevel: "junior", locationRequirement: "in-office" }),
  vacancy("kampala-finance-manager", "Senior finance manager", "Lead budgeting, financial controls, and annual reporting for a Kampala organisation.", { wage: 36_000_000, wageInterval: "yearly", experienceLevel: "senior" }),
  vacancy("remote-bookkeeper", "Remote bookkeeper", "Maintain cloud ledgers, invoices, and reconciliations for distributed clients.", { city: null, district: null, wage: 1_200_000, type: "part-time", locationRequirement: "remote" }),
  vacancy("wakiso-agronomist", "Agronomist", "Advise farmers on soil health, crop planning, and extension visits in Wakiso.", { city: "Kira", district: "Wakiso", wage: 1_200_000 }),
  vacancy("gulu-field-officer", "Agriculture field officer", "Train smallholder farmers and collect crop data during Gulu field visits.", { city: "Gulu", district: "Gulu", wage: 900_000, experienceLevel: "junior", type: "contract", locationRequirement: "in-office" }),
  vacancy("mbale-vet", "Veterinary officer", "Provide livestock health services and vaccination support to Mbale farmers.", { city: "Mbale", district: "Mbale", wage: 2_500_000, experienceLevel: "senior", locationRequirement: "in-office" }),
  vacancy("remote-agri-data", "Remote agriculture data coordinator", "Clean farm survey data and prepare dashboards for agriculture programmes.", { city: null, district: null, wage: 2_000_000, type: "contract", locationRequirement: "remote" }),
  vacancy("kampala-project", "Project coordinator", "Coordinate a donor-funded community health project, budgets, and reporting in Kampala.", { wage: 2_000_000, type: "contract" }),
  vacancy("arua-monitoring", "Monitoring and evaluation officer", "Lead indicator tracking, field verification, and donor reports for NGO projects in Arua.", { city: "Arua", district: "Arua", wage: 2_500_000, experienceLevel: "senior", type: "contract", locationRequirement: "in-office" }),
  vacancy("soroti-community", "Community outreach officer", "Mobilise communities and deliver public health education in Soroti.", { city: "Soroti", district: "Soroti", wage: 1_100_000, experienceLevel: "junior", type: "contract", locationRequirement: "in-office" }),
  vacancy("remote-program", "Remote program manager", "Lead distributed NGO programmes, grants, and partner reporting.", { city: null, district: null, wage: 4_000_000, experienceLevel: "senior", locationRequirement: "remote" }),
  vacancy("kira-teacher", "Secondary school teacher", "Teach mathematics, prepare lessons, and assess learners in Kira.", { city: "Kira", district: "Wakiso", wage: 1_400_000, locationRequirement: "in-office" }),
  vacancy("jinja-ict-trainer", "ICT trainer", "Teach computer literacy, office software, and coding in Jinja.", { city: "Jinja", district: "Jinja", wage: 1_300_000, experienceLevel: "junior", type: "contract" }),
  vacancy("remote-instruction", "Remote instructional designer", "Create online courses, lesson plans, and learner assessments.", { city: null, district: null, wage: 2_000_000, locationRequirement: "remote" }),
  vacancy("masaka-driver", "Delivery driver", "Drive goods safely, maintain vehicle logs, and deliver across Masaka.", { city: "Masaka", district: "Masaka", wage: 50_000, wageInterval: "daily", experienceLevel: "junior", type: "contract", locationRequirement: "in-office" }),
  vacancy("hoima-warehouse", "Warehouse supervisor", "Manage stock counts, dispatch, and warehouse safety in Hoima.", { city: "Hoima", district: "Hoima", wage: 1_800_000, experienceLevel: "senior", locationRequirement: "in-office" }),
  vacancy("tororo-mechanic", "Motor vehicle mechanic", "Repair diesel engines and service fleet vehicles in Tororo.", { city: "Tororo", district: "Tororo", wage: 2_000_000, locationRequirement: "in-office" }),
  vacancy("remote-customer", "Remote customer support agent", "Respond to customer questions through chat and email for distributed teams.", { city: null, district: null, wage: 900_000, experienceLevel: "junior", locationRequirement: "remote" }),
]

type PilotCase = { name: string; query: string; expected: string[] }

const pilotCases: PilotCase[] = [
  {
    name: "remote software with Kampala salary constraint",
    query: "senior remote full-time software engineer in Kampala earning at least UGX 2,000,000 per month",
    expected: ["remote-backend"],
  },
  {
    name: "Wakiso hybrid frontend",
    query: "hybrid frontend developer in Wakiso earning at least UGX 1,500,000 monthly",
    expected: ["wakiso-frontend"],
  },
  {
    name: "Mbarara nursing",
    query: "registered nurse in Mbarara in-office earning at least UGX 1,500,000 monthly",
    expected: ["mbarara-nurse"],
  },
  { name: "Gulu midwife", query: "midwife in Gulu", expected: ["gulu-midwife"] },
  { name: "remote customer support", query: "remote customer support full-time", expected: ["remote-customer"] },
  { name: "Wakiso agronomist", query: "agronomist in Wakiso hybrid", expected: ["wakiso-agronomist"] },
  { name: "Arua contract monitoring", query: "contract monitoring officer in Arua", expected: ["arua-monitoring"] },
  { name: "Masaka daily driver", query: "driver in Masaka earning at least UGX 50,000 daily", expected: ["masaka-driver"] },
  { name: "Kampala yearly finance", query: "senior finance manager in Kampala earning at least UGX 30m yearly", expected: ["kampala-finance-manager"] },
  { name: "Mbale salary ceiling", query: "junior cashier in Mbale paying up to UGX 900,000 monthly", expected: ["mbale-cashier"] },
  { name: "remote data analyst", query: "remote data analyst paying at least UGX 2m monthly", expected: ["remote-data"] },
  { name: "part-time remote bookkeeper", query: "part-time remote bookkeeper", expected: ["remote-bookkeeper"] },
  { name: "Kampala contract project", query: "community health project coordinator in Kampala contract", expected: ["kampala-project"] },
  { name: "Jinja ICT contract", query: "ICT trainer in Jinja hybrid contract", expected: ["jinja-ict-trainer"] },
  { name: "Hoima warehouse", query: "warehouse supervisor in Hoima", expected: ["hoima-warehouse"] },
  { name: "Mbale veterinary", query: "veterinary officer in Mbale", expected: ["mbale-vet"] },
]

type Metrics = {
  queries: number
  top1: number
  recallAt5: number
  empty: number
  meanResults: number
}

function evaluate(run: (query: string) => RankedJob[]): Metrics {
  let top1 = 0
  let hitsAt5 = 0
  let empty = 0
  let resultCount = 0

  for (const pilot of pilotCases) {
    const results = run(pilot.query)
    resultCount += results.length
    if (results.length === 0) empty++
    if (pilot.expected.includes(results[0]?.id ?? "")) top1++
    if (results.slice(0, 5).some(result => pilot.expected.includes(result.id))) hitsAt5++
  }

  return {
    queries: pilotCases.length,
    top1: top1 / pilotCases.length,
    recallAt5: hitsAt5 / pilotCases.length,
    empty,
    meanResults: resultCount / pilotCases.length,
  }
}

function metricLine(label: string, metrics: Metrics) {
  return `${label}: top1=${(metrics.top1 * 100).toFixed(1)}% recall@5=${(metrics.recallAt5 * 100).toFixed(1)}% empty=${metrics.empty}/${metrics.queries} meanResults=${metrics.meanResults.toFixed(1)}`
}

test("Uganda vacancy pilot keeps fallback relevance across local constraints", () => {
  const metrics = evaluate(query => rankJobs(query, vacancies))
  console.log(`[uganda-pilot] ${metricLine("fallback", metrics)} sample=${vacancies.length}`)

  assert.equal(metrics.empty, 0, "every representative query should retrieve a vacancy")
  assert.ok(metrics.top1 >= 0.8, metricLine("fallback", metrics))
  assert.ok(metrics.recallAt5 >= 0.95, metricLine("fallback", metrics))

  for (const pilot of pilotCases) {
    const results = rankJobs(pilot.query, vacancies)
    assert.ok(results.every(result => result.score >= 0 && result.score <= 1), pilot.name)
    assert.ok(results.slice(0, 5).some(result => pilot.expected.includes(result.id)), pilot.name)
  }
})

const hasLocalModel = existsSync(".models/minilm/model_quantized.onnx")

test("local semantic model is compared with the fallback on the same Uganda sample", { skip: !hasLocalModel }, async () => {
  const fallback = evaluate(query => rankJobs(query, vacancies))
  const texts = pilotCases.flatMap(pilot => [pilot.query, ...vacancies.map(job =>
    [job.title, job.description, job.city, job.district, job.locationRequirement, job.experienceLevel, job.type]
      .filter(Boolean).join(". ").slice(0, 1800))])
  const vectors = await embed(texts)
  assert.ok(vectors, "the checked-in local model should be loadable without network access")

  let offset = 0
  const localResults = new Map<string, RankedJob[]>()
  for (const pilot of pilotCases) {
    const queryVector = vectors[offset++]
    const similarities = new Map(vacancies.map((job, index) => [job.id, cosine(queryVector, vectors[offset + index])]))
    offset += vacancies.length
    localResults.set(pilot.query, rankJobs(pilot.query, vacancies, similarities))
  }
  const local = evaluate(query => localResults.get(query) ?? [])
  const changedTop1 = pilotCases.filter(pilot =>
    (rankJobs(pilot.query, vacancies)[0]?.id ?? "") !== (localResults.get(pilot.query)?.[0]?.id ?? ""),
  ).length

  console.log(`[uganda-pilot] ${metricLine("local semantic", local)} changedTop1=${changedTop1}/${pilotCases.length}`)
  console.log(`[uganda-pilot] fallback-vs-local recall delta=${((local.recallAt5 - fallback.recallAt5) * 100).toFixed(1)}pp; model=local MiniLM`)

  assert.equal(local.empty, 0, metricLine("local semantic", local))
  assert.ok(local.top1 >= 0.75, metricLine("local semantic", local))
  assert.ok(local.recallAt5 >= 0.9, metricLine("local semantic", local))
  for (const pilot of pilotCases) {
    const results = localResults.get(pilot.query) ?? []
    assert.ok(results.slice(0, 5).some(result => pilot.expected.includes(result.id)), pilot.name)
  }
})
