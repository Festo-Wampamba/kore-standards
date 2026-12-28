// Keep the vocabulary explicit. A mention is never an assessment of proficiency.
const topics = [
  { terms: ["Excel", "Google Sheets", "Power BI", "SQL", "Stata", "SPSS", "Data analysis|data analytics", "DHIS2", "KoboToolbox|kobo toolbox"],
    exercise: "Use sample district figures to spot a discrepancy. Explain the checks you ran before reporting the result." },
  { terms: ["Accounting|accountant|bookkeeping", "QuickBooks", "Tally ERP|tallyprime", "Payroll", "Reconciliation|reconciliations|reconcile|reconciled|reconciling", "Mobile money", "SACCO operations", "Tax compliance", "Auditing"],
    exercise: "Walk through a UGX transaction that did not balance. Describe what you checked, corrected and documented." },
  { terms: ["JavaScript|JS", "TypeScript", "React|react.js|reactjs", "Next.js|nextjs", "Node.js|nodejs", "Python", "Java", "PostgreSQL|postgres", "Docker", "Git", "Cybersecurity|cyber security", "Software testing"],
    exercise: "Choose a feature you delivered. Explain one failure, how you reproduced it and how you verified the fix." },
  { terms: ["Procurement", "Inventory management|stock control", "Logistics", "Supply chain", "Fleet management", "Warehousing"],
    exercise: "Describe a delayed delivery. Show how you compared alternatives, tracked costs and informed the customer." },
  { terms: ["Customer service|customer care|customer support", "Sales", "Digital marketing", "CRM", "Business development", "Market research"],
    exercise: "Describe a customer problem you resolved. Explain your contribution and how you checked the outcome." },
  { terms: ["Monitoring and evaluation|monitoring & evaluation|m&e", "Project management", "Community mobilisation|community mobilization", "Data collection", "Fieldwork|field work", "Report writing"],
    exercise: "Plan a field visit with intermittent connectivity. Explain how you would collect accurate information and protect privacy." },
  { terms: ["Nursing", "Patient care", "Infection prevention", "Public health", "Safeguarding", "First aid"],
    exercise: "Use a fictional example to explain a safety check, an escalation and a handover. Leave out identifying details." },
  { terms: ["Agronomy", "Irrigation", "Crop production", "Animal husbandry", "Food safety", "Quality control"],
    exercise: "Describe a quality problem in production. What evidence guided your response and how did you check the result?" },
  { terms: ["Teaching", "Lesson planning", "Mentoring", "Training delivery", "Curriculum development"],
    exercise: "Describe how you adapted a lesson for different needs and checked what participants learned." },
] as const

const normalise = (value: string) => value.normalize("NFKC").toLowerCase()
  .split(/\s+/u).filter(token => !token.includes("@") && !token.includes("://")).join(" ")
  .replace(/[^\p{L}\p{N}&]+/gu, " ").trim()

const vocabulary = topics.flatMap(({ terms, exercise }) => terms.map(term => ({
  label: term.split("|")[0], exercise,
  aliases: term.split("|").map(alias => " " + normalise(alias) + " "),
})))

export function skillAliases(label: string): string[] {
  return vocabulary.find(item => item.label === label)?.aliases.map(alias => alias.trim()) ?? []
}

export function skillMentions(text: string) {
  const source = " " + normalise(text) + " "
  return vocabulary.filter(({ aliases }) => aliases.some(alias => source.includes(alias))).map(item => item.label)
}

export function prepareForRole(description: string, summary: string) {
  const role = skillMentions(description)
  const cv = new Set(skillMentions(summary))
  const shared = role.filter(skill => cv.has(skill))
  const explore = role.filter(skill => !cv.has(skill))
  const exercises = new Map<string, string>()
  for (const skill of [...explore, ...shared]) {
    const item = vocabulary.find(item => item.label === skill)
    if (item && !exercises.has(item.exercise)) exercises.set(item.exercise, skill)
    if (exercises.size === 3) break
  }
  return { shared, explore, practice: Array.from(exercises, ([prompt, skill]) => ({ skill, prompt })) }
}
