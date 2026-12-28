import {Button} from "@/components/ui/button"
import {Textarea} from "@/components/ui/textarea"
import {ReviewForm} from "./ReviewForm"

export function PanelDecision({jobId,candidateId,version,recommendations}:{
  jobId:string;candidateId:string;version:number;recommendations:string[]
}) {
  const discussion = recommendations.includes("discuss") || new Set(recommendations).size > 1
  return <details className="space-y-3 rounded-lg border p-4 text-sm">
    <summary className="cursor-pointer font-semibold">Record the hiring decision</summary>
    {discussion && <p className="rounded-md border border-amber-500/50 p-3" role="note">
      The panel has questions or differing recommendations. Discuss the evidence together before deciding.
    </p>}
    <ReviewForm id={jobId}>
      <input type="hidden" name="candidateId" value={candidateId}/>
      <input type="hidden" name="version" value={version}/>
      <label className="grid w-full gap-2">Decision
        <select className="rounded-md border bg-background p-2" required name="action" defaultValue="">
          <option value="" disabled>Choose an outcome</option>
          <option value="hired">Hire candidate</option>
          <option value="denied">Decline candidate</option>
        </select>
      </label>
      <label className="grid w-full gap-2">Feedback shown to the candidate
        <Textarea name="message" required minLength={10} maxLength={1500}
          placeholder="Explain the outcome without sharing private panel notes."/>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" name="confirmed" value="yes" required/>
        I reviewed the available evidence and confirm this final decision.
      </label>
      <Button>Save final decision</Button>
    </ReviewForm>
  </details>
}
