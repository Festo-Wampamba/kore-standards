"use client"

import { useEffect, useRef, useState } from "react"

type VideoCallRole = "candidate" | "employer"

export type VideoCallProps = {
  role: VideoCallRole
  roomUrl: string
  iceServers: RTCIceServer[]
  onClosed: () => void
}

type RoomSignal = {
  offer: string | null
  answer: string | null
}

type RoomAction = "offer" | "answer"
type CallStatus = "starting" | "waiting" | "connecting" | "connected" | "error" | "closed"

const ICE_GATHERING_TIMEOUT_MS = 8_000

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message.trim() ? cause.message : fallback
}

function readRoomSignal(value: unknown): RoomSignal | null {
  if (value == null || typeof value !== "object") return null

  const detail = value as { offer?: unknown; answer?: unknown }
  return {
    offer: typeof detail.offer === "string" && detail.offer.length > 0 ? detail.offer : null,
    answer: typeof detail.answer === "string" && detail.answer.length > 0 ? detail.answer : null,
  }
}

/** Wait until all ICE candidates are in the local description (non-trickle ICE). */
function waitForIceGatheringComplete(peer: RTCPeerConnection): Promise<void> {
  if (peer.iceGatheringState === "complete") return Promise.resolve()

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
      if (peer.iceGatheringState === "complete") finish()
    }

    const onIceCandidate = (event: RTCPeerConnectionIceEvent) => {
      if (event.candidate == null && peer.iceGatheringState === "complete") finish()
    }

    const timeoutId = window.setTimeout(() => {
      // A blocked TURN transport must not discard usable direct or relay candidates.
      if (peer.localDescription?.sdp.includes("a=candidate:")) { finish(); return }
      finish(new Error("ICE candidate gathering timed out. Check your network and try again."))
    }, ICE_GATHERING_TIMEOUT_MS)

    peer.addEventListener("icegatheringstatechange", onGatheringStateChange)
    peer.addEventListener("icecandidate", onIceCandidate)
    if (peer.iceGatheringState === "complete") finish()
  })
}

export function VideoCall({ role, roomUrl, iceServers, onClosed }: VideoCallProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const onClosedRef = useRef(onClosed)
  const closeNotifiedRef = useRef(false)

  const [status, setStatus] = useState<CallStatus>("starting")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [microphoneMuted, setMicrophoneMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)
  const [cameraAvailable, setCameraAvailable] = useState(true)

  useEffect(() => {
    onClosedRef.current = onClosed
  }, [onClosed])

  useEffect(() => {
    closeNotifiedRef.current = false
    let disposed = false
    let peer: RTCPeerConnection | null = null
    let stream: MediaStream | null = null
    let fallbackRemoteStream: MediaStream | null = null
    let latestSignal: RoomSignal | null = null
    let queuedSignal: RoomSignal | null = null
    let processingSignal = false
    let currentLocalOffer: string | null = null
    let currentRemoteOffer: string | null = null
    let currentAnswer: string | null = null
    let answerPosted = false
    let answerApplied: string | null = null
    let offerInFlight = false
    let roomEmptyHandled = false
    let reconnectTimer: number | null = null
    let reconnectAttempts = 0

    const updateStatus = (next: CallStatus) => {
      if (!disposed) setStatus(next)
    }

    const updateError = (message: string | null) => {
      if (!disposed) setError(message)
    }

    const clearReconnectTimer = () => {
      if (reconnectTimer == null) return
      window.clearTimeout(reconnectTimer)
      reconnectTimer = null
    }

    const stopResources = () => {
      clearReconnectTimer()
      if (peer != null) {
        peer.onconnectionstatechange = null
        peer.oniceconnectionstatechange = null
        peer.ontrack = null
        peer.close()
      }
      peer = null
      peerConnectionRef.current = null

      stream?.getTracks().forEach(track => {
        track.onended = null
        track.stop()
      })
      stream = null
      mediaStreamRef.current = null
      fallbackRemoteStream = null

      if (localVideoRef.current != null) localVideoRef.current.srcObject = null
      if (remoteVideoRef.current != null) remoteVideoRef.current.srcObject = null
    }

    const dispose = () => {
      if (disposed) return
      disposed = true
      window.removeEventListener("kore-room", onRoomEvent)
      stopResources()
      if (cleanupRef.current === dispose) cleanupRef.current = null
    }

    cleanupRef.current = dispose

    const postSignal = async (action: RoomAction, sdp: string) => {
      const response = await fetch(roomUrl, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action, sdp }),
      })

      if (response.status !== 200) throw new Error(`The interview room rejected the ${action}.`)
    }

    const waitForCompleteDescription = async (descriptionType: "offer" | "answer") => {
      if (peer == null) throw new Error("The call is no longer available.")
      await waitForIceGatheringComplete(peer)
      const description = peer.localDescription
      if (description?.type !== descriptionType || !description.sdp) {
        throw new Error(`The ${descriptionType} could not be prepared.`)
      }
      return description.sdp
    }

    const publishOffer = async (): Promise<boolean> => {
      if (disposed || peer == null || role !== "employer" || offerInFlight) return false

      offerInFlight = true
      updateError(null)
      try {
        if (peer.signalingState !== "stable") {
          try {
            await peer.setLocalDescription({ type: "rollback" })
          } catch {
            // createOffer below reports the useful WebRTC error if rollback is unavailable.
          }
        }

        const offer = await peer.createOffer()
        await peer.setLocalDescription(offer)
        const sdp = await waitForCompleteDescription("offer")
        currentLocalOffer = sdp
        answerApplied = null
        await postSignal("offer", sdp)
        updateStatus("waiting")
        return true
      } catch (cause) {
        updateStatus("error")
        updateError(errorMessage(cause, "We could not prepare the interview call."))
        return false
      } finally {
        offerInFlight = false
      }
    }

    const scheduleReconnect = (immediate = false) => {
      if (disposed || peer == null || role !== "employer" || reconnectTimer != null || offerInFlight) return

      const delay = immediate
        ? 0
        : Math.min(15_000, 1_000 * 2 ** Math.min(reconnectAttempts, 4))
      reconnectAttempts += 1
      updateStatus("connecting")
      updateError("The call connection was interrupted. Reconnecting…")
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        if (disposed || peer == null) return

        try {
          peer.restartIce()
        } catch (cause) {
          updateStatus("error")
          updateError(errorMessage(cause, "We could not restart the interview call."))
          scheduleReconnect()
          return
        }

        void publishOffer().then(published => {
          if (!published && !disposed) scheduleReconnect()
        })
      }, delay)
    }

    const markConnected = () => {
      clearReconnectTimer()
      reconnectAttempts = 0
      updateError(null)
      updateStatus("connected")
    }

    const reconnectAfterEmptyRoom = async () => {
      if (disposed || peer == null || role !== "employer") return
      clearReconnectTimer()
      try {
        // The room has discarded the old SDP pair. Restart ICE so the next
        // offer is a genuinely new join, even when the old peer is still
        // reporting a connected state locally.
        peer.restartIce()
        const published = await publishOffer()
        if (!published) roomEmptyHandled = false
      } catch (cause) {
        roomEmptyHandled = false
        updateStatus("error")
        updateError(errorMessage(cause, "We could not rejoin the interview room."))
      }
    }

    const prepareAndPostAnswer = async (offer: string) => {
      if (disposed || peer == null || role !== "candidate") return

      if (offer !== currentRemoteOffer) {
        currentAnswer = null
        answerPosted = false
        answerApplied = null

        if (peer.signalingState !== "stable") {
          try {
            await peer.setLocalDescription({ type: "rollback" })
          } catch {
            // The answer below reports a clear error if rollback is not accepted.
          }
        }

        await peer.setRemoteDescription({ type: "offer", sdp: offer })
        const answer = await peer.createAnswer()
        await peer.setLocalDescription(answer)
        currentAnswer = await waitForCompleteDescription("answer")
        currentRemoteOffer = offer
        updateStatus("connecting")
      }

      if (currentAnswer != null && !answerPosted) {
        await postSignal("answer", currentAnswer)
        answerPosted = true
        updateStatus("connecting")
      }
    }

    const applyAnswer = async (answer: string) => {
      if (disposed || peer == null || role !== "employer") return
      if (answer === answerApplied || currentLocalOffer == null) return

      await peer.setRemoteDescription({ type: "answer", sdp: answer })
      answerApplied = answer
      if (peer.connectionState === "connected") markConnected()
      else updateStatus("connecting")
    }

    const processSignal = async (signal: RoomSignal) => {
      if (peer == null) return
      if (role === "employer") {
        if (signal.offer === currentLocalOffer && signal.answer != null) await applyAnswer(signal.answer)
      } else if (signal.offer != null) {
        await prepareAndPostAnswer(signal.offer)
      }
    }

    const processQueuedSignal = async () => {
      if (processingSignal || disposed) return
      processingSignal = true
      try {
        while (!disposed && queuedSignal != null) {
          const signal = queuedSignal
          queuedSignal = null
          try {
            await processSignal(signal)
            updateError(null)
          } catch (cause) {
            updateStatus("error")
            updateError(errorMessage(cause, "We could not connect the interview call."))
          }
        }
      } finally {
        processingSignal = false
        if (!disposed && queuedSignal != null) void processQueuedSignal()
      }
    }

    function onRoomEvent(event: Event) {
      const signal = readRoomSignal((event as CustomEvent<unknown>).detail)
      if (signal == null || disposed) return
      latestSignal = signal

      if (role === "employer" && !offerInFlight && signal.offer == null && currentLocalOffer != null) {
        if (!roomEmptyHandled) {
          roomEmptyHandled = true
          currentLocalOffer = null
          answerApplied = null
          void reconnectAfterEmptyRoom()
        }
        return
      }
      if (signal.offer != null) roomEmptyHandled = false

      queuedSignal = signal
      void processQueuedSignal()
    }

    const initialise = async () => {
      try {
        if (typeof window === "undefined" || typeof window.RTCPeerConnection !== "function") {
          throw new Error("This browser does not support live video calls.")
        }
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera and microphone access is not available in this browser.")
        }

        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: {
              width: { ideal: 640, max: 640 },
              height: { ideal: 360, max: 360 },
              frameRate: { ideal: 15, max: 15 },
            },
          })
        } catch (cameraCause) {
          if (disposed) return
          // A camera may be unavailable while the microphone is still usable.
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
            setCameraAvailable(false)
            setCameraOff(true)
            setNotice("Camera access was unavailable, so this call is audio-only.")
          } catch {
            throw cameraCause
          }
        }

        if (disposed) {
          stream?.getTracks().forEach(track => track.stop())
          return
        }
        mediaStreamRef.current = stream
        if (localVideoRef.current != null) {
          localVideoRef.current.srcObject = stream
          void localVideoRef.current.play().catch(() => undefined)
        }

        peer = new window.RTCPeerConnection({ iceServers })
        peerConnectionRef.current = peer
        stream.getTracks().forEach(track => peer?.addTrack(track, stream as MediaStream))

        peer.ontrack = event => {
          if (disposed) return
          const incoming = event.streams[0]
          if (incoming != null) {
            if (remoteVideoRef.current != null) remoteVideoRef.current.srcObject = incoming
          } else {
            fallbackRemoteStream ??= new MediaStream()
            if (!fallbackRemoteStream.getTracks().some(track => track.id === event.track.id)) {
              fallbackRemoteStream.addTrack(event.track)
            }
            if (remoteVideoRef.current != null) remoteVideoRef.current.srcObject = fallbackRemoteStream
          }
          void remoteVideoRef.current?.play().catch(() => undefined)
        }

        peer.onconnectionstatechange = () => {
          if (disposed || peer == null) return
          switch (peer.connectionState) {
            case "connecting":
              updateStatus("connecting")
              break
            case "connected":
              markConnected()
              break
            case "disconnected":
              updateStatus("waiting")
              if (role === "employer") {
                scheduleReconnect()
              } else {
                updateError("The connection was interrupted. Waiting for the interviewer to reconnect…")
              }
              break
            case "failed":
              if (role === "employer") {
                scheduleReconnect(true)
              } else {
                updateStatus("waiting")
                updateError("The call connection failed. Waiting for the interviewer to reconnect…")
              }
              break
            case "closed":
              updateStatus("closed")
              break
          }
        }

        peer.oniceconnectionstatechange = () => {
          if (disposed || peer == null) return
          if (peer.iceConnectionState === "failed") {
            if (role === "employer") {
              scheduleReconnect(true)
            } else {
              updateStatus("waiting")
              updateError("The call could not find a network path. Waiting for the interviewer to reconnect…")
            }
          }
        }

        stream.getVideoTracks().forEach(track => {
          track.onended = () => {
            if (disposed) return
            setCameraAvailable(false)
            setCameraOff(true)
            setNotice("Camera access ended, so this call is continuing as audio-only.")
          }
        })

        if (role === "employer") {
          const published = await publishOffer()
          if (!published && !disposed) scheduleReconnect()
        } else {
          updateStatus("waiting")
        }

        if (latestSignal != null) {
          queuedSignal = latestSignal
          void processQueuedSignal()
        }
      } catch (cause) {
        if (disposed) return
        stopResources()
        updateStatus("error")
        updateError(errorMessage(cause, "We could not start the interview call."))
      }
    }

    window.addEventListener("kore-room", onRoomEvent)
    void initialise()

    return dispose
  }, [iceServers, role, roomUrl])

  function toggleMicrophone() {
    const tracks = mediaStreamRef.current?.getAudioTracks() ?? []
    if (tracks.length === 0) return
    const enabled = tracks.some(track => !track.enabled)
    tracks.forEach(track => {
      track.enabled = enabled
    })
    setMicrophoneMuted(!enabled)
  }

  function toggleCamera() {
    const tracks = mediaStreamRef.current?.getVideoTracks() ?? []
    if (tracks.length === 0) return
    const enabled = tracks.some(track => !track.enabled)
    tracks.forEach(track => {
      track.enabled = enabled
    })
    setCameraOff(!enabled)
  }

  function leaveCall() {
    if (closeNotifiedRef.current) return
    closeNotifiedRef.current = true
    cleanupRef.current?.()
    setStatus("closed")
    onClosedRef.current()
  }

  const statusLabel = {
    starting: "Starting call",
    waiting: role === "employer" ? "Waiting for the candidate" : "Waiting for the employer",
    connecting: "Connecting",
    connected: "Connected",
    error: "Call needs attention",
    closed: "Call ended",
  }[status]

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4" aria-labelledby="video-call-title">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">KORE live interview</p>
          <h2 id="video-call-title" className="text-xl font-semibold">Private two-person call</h2>
          <p className="text-sm text-muted-foreground" role="status" aria-live="polite">{statusLabel}</p>
        </div>
        <button
          type="button"
          onClick={leaveCall}
          className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
        >
          Leave call
        </button>
      </div>

      {error != null && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {notice != null && (
        <p className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm" role="note">
          {notice}
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2" aria-label="Call video previews">
        <figure className="overflow-hidden rounded-lg border bg-black">
          <video ref={localVideoRef} className="aspect-video w-full object-cover" autoPlay muted playsInline />
          <figcaption className="bg-background px-3 py-2 text-xs text-muted-foreground">You</figcaption>
        </figure>
        <figure className="overflow-hidden rounded-lg border bg-black">
          <video ref={remoteVideoRef} className="aspect-video w-full object-cover" autoPlay playsInline />
          <figcaption className="bg-background px-3 py-2 text-xs text-muted-foreground">Other participant</figcaption>
        </figure>
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Call controls">
        <button
          type="button"
          onClick={toggleMicrophone}
          className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
          aria-pressed={!microphoneMuted}
        >
          {microphoneMuted ? "Turn microphone on" : "Turn microphone off"}
        </button>
        <button
          type="button"
          onClick={toggleCamera}
          disabled={!cameraAvailable}
          className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          aria-pressed={!cameraOff}
        >
          {cameraOff ? "Turn camera on" : "Turn camera off"}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Camera video uses a low-data preview. Turn it off at any time for an audio-only call.
      </p>
    </section>
  )
}
