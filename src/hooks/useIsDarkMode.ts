import { useSyncExternalStore } from "react"

const query = "(prefers-color-scheme: dark)"

function subscribe(refresh: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener("change", refresh)
  return () => media.removeEventListener("change", refresh)
}

export function useIsDarkMode() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}
