const ICE_GATHERING_TIMEOUT_MS = 8_000

// During an ICE restart Chrome can still report "complete" for the previous
// cycle. Never signal a new non-trickle description without a candidate.
export function waitForIceGatheringComplete(peer: RTCPeerConnection): Promise<void> {
  const hasCandidate = () => peer.localDescription?.sdp.includes("a=candidate:")
  const ready = () => peer.iceGatheringState === "complete" && hasCandidate()
  if (ready()) return Promise.resolve()

  return new Promise((resolve, reject) => {
    let settled = false

    const finish = (cause?: Error) => {
      if (settled) return
      settled = true
      peer.removeEventListener("icegatheringstatechange", onGatheringStateChange)
      peer.removeEventListener("icecandidate", onIceCandidate)
      window.clearTimeout(timeoutId)
      if (cause == null) resolve()
      else reject(cause)
    }

    const onGatheringStateChange = () => {
      if (ready()) finish()
    }

    const onIceCandidate = (event: RTCPeerConnectionIceEvent) => {
      if (event.candidate == null && ready()) finish()
    }

    const timeoutId = window.setTimeout(() => {
      // A blocked TURN transport must not discard usable direct or relay candidates.
      if (hasCandidate()) { finish(); return }
      finish(new Error("ICE candidate gathering timed out. Check your network and try again."))
    }, ICE_GATHERING_TIMEOUT_MS)

    peer.addEventListener("icegatheringstatechange", onGatheringStateChange)
    peer.addEventListener("icecandidate", onIceCandidate)
    if (ready()) finish()
  })
}
