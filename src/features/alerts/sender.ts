export type AlertEmail = {
  idempotencyKey: string
  to: string
  subject: string
  text: string
}

export type AlertSender = {
  /** Returns false when delivery is intentionally disabled or unconfigured. */
  send(email: AlertEmail): Promise<boolean | void>
}

type ResendSenderOptions = {
  enabled?: boolean
  apiKey?: string
  fromEmail?: string
  appUrl?: string
  fetchImpl?: typeof fetch
}

/**
 * Creates the production email sender. Alerts remain opt-in at the integration
 * boundary: the sender does not make a request unless ALERTS_ENABLED is true
 * and all Resend configuration is present.
 */
export function createResendSender(options: ResendSenderOptions = {}): AlertSender {
  const fetchImpl = options.fetchImpl ?? fetch

  return {
    async send(email) {
      const enabled = options.enabled ?? process.env.ALERTS_ENABLED === "true"
      const apiKey = options.apiKey ?? process.env.RESEND_API_KEY
      const fromEmail = options.fromEmail ?? process.env.ALERT_FROM_EMAIL
      const appUrl = options.appUrl ?? process.env.APP_URL

      if (!enabled || !apiKey || !fromEmail || !appUrl) return false

      const response = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": email.idempotencyKey,
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [email.to],
          subject: email.subject,
          text: email.text,
        }),
      })

      if (!response.ok) {
        throw new Error(`Resend returned ${response.status}`)
      }
      return true
    },
  }
}
