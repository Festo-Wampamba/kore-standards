import Link from "next/link"

export function RoomLink({jobId,candidateId,version}:{jobId:string;candidateId:string;version:number}) {
  const params = new URLSearchParams({jobId,candidateId,version:String(version)})
  return <Link className="inline-flex rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
    href={"/interview-room?"+params} prefetch={false}>Open interview room</Link>
}
