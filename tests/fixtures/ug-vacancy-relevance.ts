import type { MatchJob } from "../../src/features/matching/rank"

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

/** Synthetic, non-personal Ugandan vacancy records for a repeatable relevance check. */
export const ugVacancies: MatchJob[] = [
  vacancy("kampala-backend", "Senior backend software engineer", "Build Node.js APIs, PostgreSQL services, and secure systems for Kampala teams.", { wage: 3_500_000, experienceLevel: "senior" }),
  vacancy("remote-backend", "Remote software engineer", "Develop TypeScript APIs, PostgreSQL integrations, and cloud services for distributed teams.", { city: null, district: null, wage: 3_000_000, experienceLevel: "senior", locationRequirement: "remote" }),
  vacancy("wakiso-frontend", "Frontend developer", "Build accessible React web applications and collaborate with product teams in Wakiso.", { city: "Kira", district: "Wakiso", wage: 1_800_000 }),
  vacancy("gulu-support", "IT support technician", "Resolve device, network, and user support issues for a Gulu office.", { city: "Gulu", district: "Gulu", wage: 1_200_000, experienceLevel: "junior", locationRequirement: "in-office" }),
  vacancy("mbarara-nurse", "Staff nurse", "Deliver maternal and medical nursing services in an Mbarara hospital.", { city: "Mbarara", district: "Mbarara", wage: 1_700_000, locationRequirement: "in-office" }),
  vacancy("kampala-nurse", "Registered nurse", "Provide patient assessment, clinical care, triage, and health education in Kampala.", { wage: 2_200_000 }),
  vacancy("gulu-midwife", "Midwife", "Support antenatal care, safe delivery, and postnatal follow-up in Gulu.", { city: "Gulu", district: "Gulu", wage: 1_500_000, locationRequirement: "in-office" }),
  vacancy("jinja-pharmacy", "Pharmacy assistant", "Dispense medicines, manage stock, and support patients at a Jinja pharmacy.", { city: "Jinja", district: "Jinja", wage: 1_000_000, experienceLevel: "junior", locationRequirement: "in-office" }),
  vacancy("kampala-accountant", "Accountant", "Prepare ledgers, bank reconciliations, and monthly financial reports in Kampala.", { wage: 2_400_000, locationRequirement: "in-office" }),
  vacancy("entebbe-procurement", "Procurement officer", "Manage supplier quotations, contracts, and purchasing in Entebbe.", { city: "Entebbe", district: "Wakiso", wage: 1_800_000 }),
  vacancy("mbale-cashier", "Cashier", "Handle point of sale, receipts, and daily reconciliation in Mbale.", { city: "Mbale", district: "Mbale", wage: 850_000, experienceLevel: "junior", locationRequirement: "in-office" }),
  vacancy("kampala-finance-manager", "Senior finance manager", "Lead budgeting, financial controls, and annual reporting for a Kampala organisation.", { wage: 36_000_000, wageInterval: "yearly", experienceLevel: "senior" }),
  vacancy("remote-bookkeeper", "Remote bookkeeper", "Maintain cloud ledgers, invoices, and reconciliations for distributed clients.", { city: null, district: null, wage: 1_200_000, type: "part-time", locationRequirement: "remote" }),
  vacancy("wakiso-agronomist", "Agronomist", "Advise farmers on soil health, crop planning, and extension visits in Wakiso.", { city: "Kira", district: "Wakiso", wage: 1_200_000 }),
  vacancy("arua-monitoring", "Monitoring and evaluation officer", "Lead indicator tracking, field verification, and donor reports for NGO projects in Arua.", { city: "Arua", district: "Arua", wage: 2_500_000, experienceLevel: "senior", type: "contract", locationRequirement: "in-office" }),
  vacancy("kampala-project", "Project coordinator", "Coordinate a donor-funded community health project, budgets, and reporting in Kampala.", { wage: 2_000_000, type: "contract" }),
  vacancy("remote-data", "Remote data analyst", "Analyze health programme data with Excel, SQL, and dashboards for distributed teams.", { city: null, district: null, wage: 2_200_000, locationRequirement: "remote" }),
  vacancy("gulu-field", "Agriculture field officer", "Train smallholder farmers and collect crop data during Gulu field visits.", { city: "Gulu", district: "Gulu", wage: 900_000, experienceLevel: "junior", type: "contract", locationRequirement: "in-office" }),
  vacancy("hoima-warehouse", "Warehouse supervisor", "Manage stock counts, dispatch, and warehouse safety in Hoima.", { city: "Hoima", district: "Hoima", wage: 1_800_000, experienceLevel: "senior", locationRequirement: "in-office" }),
  vacancy("tororo-mechanic", "Motor vehicle mechanic", "Repair diesel engines and service fleet vehicles in Tororo.", { city: "Tororo", district: "Tororo", wage: 2_000_000, locationRequirement: "in-office" }),
  vacancy("remote-customer", "Remote customer support agent", "Respond to customer questions through chat and email for distributed teams.", { city: null, district: null, wage: 900_000, experienceLevel: "junior", locationRequirement: "remote" }),
  vacancy("soroti-outreach", "Community outreach officer", "Mobilise communities and deliver public health education in Soroti.", { city: "Soroti", district: "Soroti", wage: 1_100_000, experienceLevel: "junior", type: "contract", locationRequirement: "in-office" }),
  vacancy("masaka-driver", "Delivery driver", "Drive goods safely, maintain vehicle logs, and deliver across Masaka.", { city: "Masaka", district: "Masaka", wage: 50_000, wageInterval: "daily", experienceLevel: "junior", type: "contract", locationRequirement: "in-office" }),
]

export type RelevanceQuery = {
  name: string
  query: string
  expected: string[]
}

/** Expected top results were set before running the benchmark implementation. */
export const ugRelevanceQueries: RelevanceQuery[] = [
  { name: "remote software with Kampala salary constraint", query: "senior remote full-time software engineer in Kampala earning at least UGX 2,000,000 per month", expected: ["remote-backend"] },
  { name: "Wakiso hybrid frontend", query: "hybrid frontend developer in Wakiso earning at least UGX 1,500,000 monthly", expected: ["wakiso-frontend"] },
  { name: "Mbarara nursing", query: "registered nurse in Mbarara in-office earning at least UGX 1,500,000 monthly", expected: ["mbarara-nurse"] },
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
  { name: "Hoima warehouse", query: "warehouse supervisor in Hoima", expected: ["hoima-warehouse"] },
  { name: "Tororo mechanic", query: "vehicle mechanic in Tororo", expected: ["tororo-mechanic"] },
]
