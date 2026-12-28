import {actor} from "@/features/recruitment/access"
import {accessRoom,roomCommand,roomKey} from "@/features/recruitment/room"
import {sameOrigin} from "@/features/operations/origin"

const reply = (status:number,body:unknown = null) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}})
async function handle(request:Request,write:boolean) {
  if (write && !sameOrigin(request)) return reply(403)
  const a = await actor()
  if (!a) return reply(401)
  const key = roomKey.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!key.success) return reply(400)
  if (write && Number(request.headers.get("content-length")) > 64000) return reply(413)
  const command = write ? roomCommand.safeParse(await request.json().catch(()=>null)) : undefined
  if (command && !command.success) return reply(400)
  const room = await accessRoom(a,key.data,command?.data)
  return room ? reply(200, write ? {ok:true} : room) : reply(404)
}
export function GET(req:Request) {return handle(req,false)}
export function POST(req:Request) {return handle(req,true)}
