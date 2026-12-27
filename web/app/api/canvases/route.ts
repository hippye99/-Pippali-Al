import {handle,checkOrigin,RequestError} from '../../../lib/runs';
import {createCanvas,listCanvases,listRecentCanvases} from '../../../lib/canvases';
export function GET(request:Request){return handle(async()=>{const query=new URL(request.url).searchParams,thumbnails=query.get('thumbnails')==='1';return Response.json({canvases:query.get('recent')==='1'?listRecentCanvases(30,thumbnails):listCanvases(query.get('project')||'',thumbnails)},{headers:{'Cache-Control':'no-store'}});});}
export function POST(request:Request){return handle(async()=>{checkOrigin(request);if(Number(request.headers.get('content-length'))>10000)throw new RequestError('画板信息过大',413);return Response.json(createCanvas(await request.json()),{status:201});});}
