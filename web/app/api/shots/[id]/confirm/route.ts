import {requireSpace} from "../../../../../lib/studios";
import {checkOrigin,handle} from "../../../../../lib/runs";
import {confirmShot} from "../../../../../lib/shots";
export function POST(request:Request,context:{params:Promise<{id:string}>}){return handle(async()=>{checkOrigin(request);await requireSpace();const result=await confirmShot((await context.params).id);return Response.json({shot:result});});}

