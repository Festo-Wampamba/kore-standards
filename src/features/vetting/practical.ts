// Copy the complete brief into the attempt so later edits cannot change the task.
export type WorkSample = {
  skill: string
  facts: string[]
  deliverable: string
  checks: string[]
}

export const practicalVersion = "kore-practical-v3"

export function workSample(title: string, focus: string): WorkSample {
  if (/\b(accountants?|accounting|bookkeep\w*|finance|cashier|auditor|accounts)\b/i.test(title)) return {
    skill: "Mobile money reconciliation",
    facts: ["Cashbook · A17 UGX 45,000 · B08 UGX 30,000 · C21 UGX 15,000",
      "Statement · A17 UGX 45,000 · B08 UGX 30,000 · B08 UGX 30,000",
      "The cooperative closes its books at 17:00 EAT."],
    deliverable: "Write a reconciliation note. Give the two totals, the difference and each unmatched entry. Explain what to verify before posting a correction.",
    checks: ["Totals and direction of the difference", "Transaction references and unresolved items", "Independent check before changing the ledger"],
  }
  if (/\b(software|developer|programmer|web engineer|qa engineer|frontend|backend|full.stack)\b/i.test(title)) return {
    skill: "Reliable application submission",
    facts: ["A candidate taps Apply, loses connectivity and retries.", "Both submissions arrive with the same vacancy and candidate IDs.", "Only one confirmation should be sent."],
    deliverable: "Write pseudocode or precise steps to handle both requests. Include a test for simultaneous retries and the message the candidate sees.",
    checks: ["One durable application", "Concurrent requests and confirmation handling", "Expected test result and clear user feedback"],
  }
  if (/\b(analyst|data|monitoring|evaluation|enumerator|research)\b/i.test(title)) return {
    skill: "Field data quality",
    facts: ["Gulu · 40 households visited · 32 responses", "Jinja · 20 households visited · 23 responses", "One response per household is allowed. The field team is offline."],
    deliverable: "Draft a monitoring update. Calculate the reliable response rate, flag the questionable figures and outline a check before reporting a combined result.",
    checks: ["Correct denominator", "Treatment of suspect data", "A verification plan that works offline"],
  }
  if (/\b(teacher|tutor|trainer|lecturer|educator)\b/i.test(title)) return {
    skill: "Lesson design",
    facts: ["24 learners share six printed worksheets.", "There is no projector. You have 15 minutes.", "Each learner needs an individual check for understanding."],
    deliverable: "Write a timed lesson plan for a topic relevant to this vacancy. Include a sample question, the expected answer and a way to support learners who need another explanation.",
    checks: ["Feasible timing and materials", "Meaningful individual check", "Accessible alternative explanation"],
  }
  if (/\b(sales|customer|support agent|retail|receptionist)\b/i.test(title)) return {
    skill: "Customer communication",
    facts: ["A customer paid UGX 85,000 for an order due today.", "Dispatch cannot confirm delivery until 15:00 EAT.", "Only a supervisor can approve a refund."],
    deliverable: "Draft a short customer reply and an internal handover. State what is known, who owns the next step and when the customer will hear back.",
    checks: ["Accurate commitments", "Clear ownership and follow-up time", "Privacy and refund boundaries"],
  }
  if (/\b(warehouse|logistics|stock|procurement|storekeeper|inventory|supply chain)\b/i.test(title)) return {
    skill: "Inventory control",
    facts: ["Opening stock · 60 cartons", "Received · 25 cartons · Issued · 36 cartons", "The physical count at 16:00 EAT is 46 cartons."],
    deliverable: "Prepare a stock handover. Calculate expected stock and variance. List the records to check and explain how you would document an unresolved difference.",
    checks: ["Stock balance", "Variance and source documents", "Escalation without unsupported adjustments"],
  }
  return {
    skill: "Work planning and handover",
    facts: [`Assigned work · ${focus}`, "The update is due by 16:00 EAT. A required record is missing.", "Your supervisor is offline until 15:30 EAT."],
    deliverable: "Write a short work plan and a handover message for this role. Include the work you can do now, what must wait and how you will verify the missing information.",
    checks: ["Role-specific actions", "Safe limits and priorities", "Verification and handover timing"],
  }
}
