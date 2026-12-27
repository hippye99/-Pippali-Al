import {handle,db,RequestError} from "../../../../lib/runs";
import {authorizeMcp,mcpBody,importExternal,importReceipt,importedAssets} from "../../../../lib/external-imports";
import {mainStudio,within} from "../../../../lib/studio-scope";
export const runtime="nodejs";
// 接入令牌属于主工作室
export function POST(request:Request){return handle(()=>within(mainStudio,async()=>{
  authorizeMcp(request);const body=await mcpBody(request);let result;
  switch(body.action){
    case 'status':result={name:'Pippali AI',integration:'mcp-import',version:1};break;
    case 'list_projects':result={projects:db().prepare("SELECT id,name,kind FROM projects ORDER BY created_at DESC,id DESC").all()};break;
    case 'list_assets':result=importedAssets(body);break;
    case 'get_import':if(typeof body.id!=='string')throw new RequestError('请提供导入记录编号');result=importReceipt(body.id);break;
    case 'import_asset':case 'import_script':result=await importExternal(body);break;
    default:throw new RequestError('不支持的 MCP 接入操作');
  }
  return Response.json(result,{headers:{'Cache-Control':'no-store'}});
}),'public');}
