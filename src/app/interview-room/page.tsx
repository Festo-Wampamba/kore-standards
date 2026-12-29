import { Suspense } from "react"
import {notFound,redirect} from "next/navigation"
import {interviewIceServers} from "@/features/recruitment/ice"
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
  const iceServers = interviewIceServers(room.open,room.ends)
  return <InterviewRoom roomUrl={"/api/interview-room?"+new URLSearchParams({...key.data,version:String(key.data.version)})}
    role={room.role} starts={room.starts} ends={room.ends} title={room.title} employer={room.employer}
    open={room.open} jobId={key.data.jobId} iceServers={iceServers}/>
}
