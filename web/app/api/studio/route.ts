import { db,handle } from "../../../lib/runs";
import { listRecentCanvases,projectCover } from "../../../lib/canvases";
export function GET(){return handle(async()=>{
 const c=db(),groups=c.prepare("SELECT state,COUNT(*) AS count FROM runs GROUP BY state").all();
 const states=Object.fromEntries(groups.map(row=>[row.state,row.count]));
 const taskSql="SELECT r.id,r.source_name,r.state,r.workflow_kind,r.revision,r.queued_at,r.project_id,r.result,p.name AS project_name FROM runs r LEFT JOIN projects p ON p.id=r.project_id";
 const parse=(row:Record<string,unknown>)=>({...row,result:row.result?JSON.parse(row.result as string):null});
 const recent=c.prepare(taskSql+" ORDER BY r.queued_at DESC,r.id DESC LIMIT 8").all().map(parse);
 const pending=c.prepare(taskSql+" WHERE r.state IN ('awaiting_review','failed','awaiting_cost_approval') ORDER BY (r.state='awaiting_review') DESC,r.queued_at DESC,r.id DESC LIMIT 12").all().map(parse);
 const projects=c.prepare(`SELECT p.id,p.name,p.kind,COALESCE(SUM(r.state!='cancelled'),0) AS task_count,COALESCE(SUM(r.state='approved'),0) AS approved_count FROM projects p LEFT JOIN runs r ON r.project_id=p.id GROUP BY p.id ORDER BY MAX(p.updated_at,COALESCE(MAX(r.queued_at),0),COALESCE((SELECT MAX(b.updated_at) FROM canvases b WHERE b.project_id=p.id AND b.deleted_at IS NULL),0)) DESC,p.id DESC LIMIT 4`).all().map(row=>({...row,cover:projectCover(row.id as string)}));
 return Response.json({states,recent,pending,boards:listRecentCanvases(7,true),projects},{headers:{"Cache-Control":"no-store"}});
});}
