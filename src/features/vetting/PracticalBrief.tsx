import type { WorkSample } from "./practical"

export function PracticalBrief({ sample }: { sample: WorkSample }) {
  return <section className="min-w-0 space-y-3 rounded-lg border border-teal-600/30 bg-teal-500/5 p-4 text-sm break-words">
    <p className="text-xs font-semibold uppercase tracking-widest text-teal-800 dark:text-teal-300">Practical task · Fictional data</p>
    <h3 className="font-semibold">{sample.skill}</h3>
    <ul className="divide-y rounded-md border bg-background px-3 tabular-nums">
      {sample.facts.map(fact => <li className="py-2" key={fact}>{fact}</li>)}
    </ul>
    <p>{sample.deliverable}</p>
    <p className="font-medium">What the reviewer will check</p>
    <ul className="list-disc space-y-1 pl-5">{sample.checks.map(item => <li key={item}>{item}</li>)}</ul>
  </section>
}
