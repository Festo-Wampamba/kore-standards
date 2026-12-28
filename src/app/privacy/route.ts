import { trialEnabled } from "@/services/identity/policy"
import { connection } from "next/server"
import { z } from "zod"
import { plainPage, escapeHtml } from "@/features/operations/plain"

export async function GET() {
  await connection()
  const contact = z.email().safeParse(process.env.PILOT_SUPPORT_EMAIL?.trim())
  const retention = process.env.PILOT_RETENTION_NOTICE?.trim()
  return plainPage("How KORE uses your data", `
<p>Browse public vacancies without an account on the <a href="/lite">low-data board</a>. Search terms appear in the address bar. Leave personal details out of searches.</p>
<h2>Your account and CV</h2>
<p>Clerk manages sign-in.${trialEnabled() ? " Approved staging testers can also sign in through ZITADEL with Google or GitHub. Their KORE test profiles and organization memberships are separate and require manual deletion." : ""} KORE stores your profile and PDF. Local software can extract a summary, compare skill mentions against vacancies and suggest practice topics and jobs. Your CV comparison is private. Your search rank does not decide whether you advance. Avoid uploading identity numbers or unrelated personal information.</p>
<p>Applications keep the CV version you submitted. Replacing your CV does not replace those copies. An unused previous version can be removed after replacement.</p>
<h2>Interviews and introductions</h2>
<p>You can request a human interview. Written drafts are saved for you. Switching to a human interview clears the draft. Assigned KORE staff can see your application and submitted answers. Local software selects questions and follow-ups. With the updated interview consent it can highlight passages in submitted answers for your assigned reviewer. A human reviewer records evidence, feedback and a decision. You can request reassessment after a KORE decline.</p>
<p>After an introduction, authorized recruiters for that vacancy can see your name, email, submitted CV, cover letter and rating. They can search introductions within their organization. KORE compares skills mentioned in the shared cover letter with the vacancy to suggest profiles for human review. You can confirm an employer interview or request a different time in My applications. The employer sees your response. These mentions do not certify proficiency. Your KORE answers and private review notes stay out of the employer shortlist. Check <a href="/applications">My applications</a> for instructions, feedback and decisions.</p>
<h2>Preferences and deletion</h2>
<p>Manage optional email digests in <a href="/user-settings/notifications">Notifications</a>. When enabled, Resend delivers them. Inngest processes background jobs using record identifiers.</p>
<p>Optional interview times are shared with the hiring team for that vacancy. Team members can organize introductions into private talent pools. Booking emails are optional. Calendar exports copy appointment details to your chosen calendar. Update or remove those copies if the booking changes.</p>
<p>Confirmed interviews can include a browser call. KORE does not record calls. Joining shares connection information with the other participant and may use Google STUN or a configured relay. The written exercise works without a call. Connection data and exercise text expire when the room closes and are cleared by scheduled cleanup. The hiring team can retain private scorecards with your application for human review.</p>
<p>Deleting an application removes its interview and employer history. A superseded CV may remain until maintenance removes unused files. Clerk account deletion is processed through identity synchronization. Backups and copies already downloaded by recruiters may persist separately.</p>
<h2>Pilot support and retention</h2>
${contact.success ? `<p>For questions, corrections or deletion requests, contact <a href="mailto:${escapeHtml(contact.data)}">${escapeHtml(contact.data)}</a>.</p>` : ""}
${retention ? `<p class="description">${escapeHtml(retention)}</p>` : ""}
${!contact.success || !retention ? "<p>Testing only. Please use sample documents until the pilot contact and retention policy are published.</p>" : ""}`)
}
