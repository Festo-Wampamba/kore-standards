// Dokploy terminates HTTPS before sending HTTP to Next. Trust only the configured
// external origin, never a client-supplied forwarding header.
export function sameOrigin(request: Request, configured = process.env.APP_URL) {
  const target = URL.parse(configured?.trim() || request.url)
  if (!target || !["http:", "https:"].includes(target.protocol)) return false
  return request.headers.get("origin") === target.origin
}
