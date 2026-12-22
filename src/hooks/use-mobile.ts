import { useSyncExternalStore } from "react"

const query = "(max-width: 767px)"

function subscribe(refresh: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener("change", refresh)
  return () => media.removeEventListener("change", refresh)
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}
