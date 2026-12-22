import { z } from "zod"
// Validate deployment configuration without printing credentials or contacting services.
import { existsSync } from "node:fs"
import { spawnSync } from "node:child_process"

const env = process.env
const failures = []
const requireSetting = (name, condition = env[name]?.trim()) => {
  if (!condition) failures.push(name)
}
for (const key of ["DB_HOST","DB_NAME","DB_USER","DB_PASSWORD","INNGEST_EVENT_KEY","INNGEST_SIGNING_KEY","CLERK_WEBHOOK_SECRET"]) requireSetting(key)
for (const name of ["KORE_VERIFIER_IDS","KORE_REVIEWER_IDS"]) {
  requireSetting(name,env[name]?.split(",").every(id=>/^user_[a-z0-9]+$/i.test(id.trim())))
}
requireSetting("DB_PORT", Number.isInteger(+env.DB_PORT) && +env.DB_PORT>0 && +env.DB_PORT<=65535)
requireSetting("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_"))
requireSetting("CLERK_SECRET_KEY",env.CLERK_SECRET_KEY?.startsWith("sk_live_"))
requireSetting("disable INNGEST_DEV",!env.INNGEST_DEV || env.INNGEST_DEV==="0" || env.INNGEST_DEV==="false")
const site = URL.parse(env.APP_URL || "")
requireSetting("APP_URL",site?.protocol==="https:" && site.href===site.origin+"/")
requireSetting("PILOT_SUPPORT_EMAIL", z.email().safeParse(env.PILOT_SUPPORT_EMAIL?.trim()).success)
requireSetting("PILOT_RETENTION_NOTICE")
requireSetting("UNUSED_CV_DAYS", Number.isInteger(+env.UNUSED_CV_DAYS) && +env.UNUSED_CV_DAYS>=1 && +env.UNUSED_CV_DAYS<=36500)
requireSetting("CLAMAV_HOST")
const port = Number(env.CLAMAV_PORT ?? 3310)
requireSetting("CLAMAV_PORT",Number.isInteger(port) && port>=1 && port<=65535)
if (env.ALERTS_ENABLED==="true") {
  requireSetting("ALERT_FROM_EMAIL")
  requireSetting("RESEND_API_KEY")
}
requireSetting("pdftotext",spawnSync("pdftotext",["-v"],{timeout:3000}).status===0)
for (const file of ["tokenizer.json","tokenizer_config.json","model_quantized.onnx"]) {
  requireSetting(file,existsSync(".models/minilm/"+file))
}
if (failures.length) {
  console.error("Deployment configuration incomplete. Check "+failures.join(", "))
  process.exitCode=1
} else console.log("Configuration checks passed. Verify service delivery and pilot sign-off separately.")
