import { Suspense } from "react"
import {notFound,redirect} from "next/navigation"
import {createHmac,randomUUID} from "node:crypto"
import {actor} from "@/features/recruitment/access"
import {roomKey,accessRoom} from "@/features/recruitment/room"
import {InterviewRoom} from "@/features/recruitment/InterviewRoom"

type Props = {searchParams:Promise<Record<string,string|string[]|undefined>>}
export default function Page(props:Props) {
  return <Suspense fallback={<p className="p-8">Checking your booking…</p>}><Room {...props}/></Suspense>
}
async function Room({searchParams}:Props) {
  const a = await actor()
  if (!a) redirect("/sign-in")
  const key = roomKey.safeParse(await searchParams)
  if (!key.success) notFound()
  const room = await accessRoom(a,key.data)
  if (!room) notFound()
  const iceServers:RTCIceServer[] = [{urls:process.env.KORE_STUN_URL || "stun:stun.l.google.com:19302"}]
  const {KORE_TURN_URL:urls,KORE_TURN_SECRET:secret} = process.env
  if (urls && secret && room.open && /^turns?:/.test(urls)) {
    const username = Math.ceil(room.ends/1000)+":"+randomUUID()
    iceServers.push({urls,username,credential:createHmac("sha1",secret).update(username).digest("base64")})
  }
  return <InterviewRoom roomUrl={"/api/interview-room?"+new URLSearchParams({...key.data,version:String(key.data.version)})}
    role={room.role} starts={room.starts} ends={room.ends} title={room.title} employer={room.employer}
    open={room.open} jobId={key.data.jobId} iceServers={iceServers}/>
}
