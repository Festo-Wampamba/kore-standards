"use client"

import Link from "next/link"
import {useCallback,useEffect,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {VideoCall} from "./VideoCall"

type Props = {
  role:"employer"|"candidate"; title:string; employer:string; starts:number; ends:number
  roomUrl:string; iceServers:RTCIceServer[]; open:boolean; jobId:string
}
type Snapshot = {revision:number; prompt:string|null; response:string|null; open:boolean; role:Props["role"]}
const time = new Intl.DateTimeFormat("en-UG",{timeZone:"Africa/Kampala",dateStyle:"medium",timeStyle:"short"})
export function InterviewRoom({role,title,employer,starts,ends,roomUrl,iceServers,open,jobId}:Props) {
  const host = role === "employer"
  const [session,setSession] = useState<Snapshot|null>(null)
  const [closed,setClosed] = useState(false)
  const [retry,setRetry] = useState(false)
  const [video,setVideo] = useState(false)
  const [saving,setSaving] = useState(false)
  const [status,setStatus] = useState("")
  const [draft,setDraft] = useState("")
  const [draftRevision,setDraftRevision] = useState<number|null>(null)
  const lastRoomPollRef = useRef<number|null>(null)
  const back = host ? "/employer/comparison?jobId="+jobId : "/applications/"+jobId
  const leave = useCallback(()=>{
    setVideo(false)
    void fetch(roomUrl,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"leave"}),keepalive:true}).catch(()=>{})
  },[roomUrl])

  useEffect(()=>{
    if (!open || closed) return
    lastRoomPollRef.current ??= Date.now()
    let stopped = false
    let timer:ReturnType<typeof setTimeout>
    let pollController:AbortController|null = null
    async function poll() {
      pollController?.abort()
      pollController = new AbortController()
      const timeout = setTimeout(()=>pollController?.abort(),6000)
      try {
        const res = await fetch(roomUrl,{cache:"no-store",signal:pollController.signal})
        if (stopped) return
        if (res.status >= 500) throw Error()
        if (!res.ok || res.redirected) { setClosed(true); return }
        const data = await res.json()
        if (stopped) return
        if (!data.open || data.role !== role) { setClosed(true); return }
        lastRoomPollRef.current = Date.now()
        setRetry(false)
        setSession(old => old?.revision === data.revision ? old : {
          role:data.role,open:data.open,revision:data.revision,prompt:data.prompt,response:data.response,
        })
        if (video) window.dispatchEvent(new CustomEvent("kore-room",{detail:{offer:data.offer,answer:data.answer}}))
      } catch {
        if (stopped) return
        setRetry(true)
        if (Date.now()-(lastRoomPollRef.current ?? Date.now()) > 15000) {setClosed(true);return}
      } finally {
        clearTimeout(timeout)
        pollController = null
      }
      if (!stopped) timer = setTimeout(poll,video ? 2000 : 4000)
    }
    void poll()
    const end = setTimeout(()=>setClosed(true),Math.max(0,ends-Date.now()))
    return ()=>{stopped=true;clearTimeout(timer);clearTimeout(end);pollController?.abort()}
  },[open,closed,role,ends,roomUrl,video])

  async function share() {
    if (!session || saving) return
    setSaving(true)
    try {
      const res = await fetch(roomUrl,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:host?"prompt":"response",text:draft,revision:draftRevision ?? session.revision})})
      if (!res.ok || res.redirected) throw Error()
      setStatus(host?"Task shared.":"Answer shared.")
      setDraft("");setDraftRevision(null)
    } catch {setStatus("Could not share. Check the current task and room status before trying again.")}
    finally {setSaving(false)}
  }

  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:p-8">
    <header className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-widest text-teal-400">KORE Standards · Interview room</p>
      <h1 className="break-words text-3xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{employer} · {time.format(starts)} EAT · 30 minutes</p>
    </header>
    {closed ? <p role="alert">The room has closed or your access has changed. Check your current booking.</p>
      : !open ? <section className="space-y-3">
        <p>This room opens five minutes before your appointment. Return at {time.format(starts-300000)} EAT.</p>
        <Button onClick={()=>location.reload()}>Check again</Button>
      </section>
      : !session ? <p role="status">Checking room access…</p> : <>
        {retry && <p role="alert">Connection interrupted. Reconnecting…</p>}
        <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
          {video ? <VideoCall role={role} roomUrl={roomUrl} iceServers={iceServers} onClosed={leave}/> : <>
            <h2 className="text-lg font-semibold">Live conversation</h2>
            <p className="max-w-2xl text-sm text-muted-foreground">Your call may connect directly to the {host?"candidate":"interviewer"} or use a KORE relay. A direct connection can reveal your network address to the other participant. KORE does not record calls. You can use the written assessment alone to save data.</p>
            <Button onClick={()=>setVideo(true)}>Join video call</Button>
          </>}
        </section>
        <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Shared assessment</h2>
          <p className="text-sm text-muted-foreground">Both participants see this exercise until the room closes. Use fictional examples and omit personal information.</p>
          {session.prompt ? <div><h3 className="font-medium">Task</h3><p className="whitespace-pre-wrap break-words">{session.prompt}</p></div>
            : !host && <p role="status">Waiting for the interviewer to share a task.</p>}
          {session.response && <div aria-live="polite"><h3 className="font-medium">Candidate answer</h3><p className="whitespace-pre-wrap break-words">{session.response}</p></div>}
          {(host ? !session.response : !!session.prompt) && <form className="space-y-3" onSubmit={e=>{e.preventDefault();void share()}}>
            <label className="grid gap-2 text-sm font-medium">{host?"Write a practical task":session.response?"Revise your answer":"Your answer"}
              <textarea className="min-h-32 rounded-md border bg-background p-3" value={draft} required minLength={host?5:1} maxLength={host?1600:5000}
                placeholder={host?"For example, reconcile a UGX 450,000 payment against two receipts and explain your checks.":"Explain your approach and how you would verify the result."}
                onChange={e=>{setDraft(e.target.value);setDraftRevision(e.target.value ? draftRevision ?? session.revision : null);setStatus("")}}/>
            </label>
            {draftRevision !== null && draftRevision !== session.revision
              ? <Button type="button" variant="outline" onClick={()=>setDraftRevision(session.revision)}>I reviewed the updated exercise</Button>
              : <Button disabled={saving || retry || !draft.trim()}>{saving?"Sharing…":host?"Share task":"Share answer"}</Button>}
          </form>}
          <p role="status" className="text-sm">{status}</p>
        </section>
      </>}
    <Link className="inline-block text-sm underline" href={back} onClick={()=>{if(video)leave()}}>
      {host?"Open scorecards and comparison":"Back to my application"}</Link>
  </main>
}
