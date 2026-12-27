import {requireSpace} from "../../../../../lib/studios";
import {checkOrigin,handle} from "../../../../../lib/runs";
import {createAssemblyRun} from "../../../../../lib/assemblies";
export function POST(request:Request,context:{params:Promise<{id:string}>}){return handle(async()=>{checkOrigin(request);await requireSpace();return Response.json({run:await createAssemblyRun((await context.params).id)});});}

