import type { VersionResult } from "./versions";
import type { ProjectKind } from "./project-types";
export type StudioTask={id:string;source_name:string;state:string;workflow_kind:string;revision:string|null;queued_at:number;project_id:string|null;project_name:string|null;result:VersionResult|null};
export type BoardThumbnail={nodes:{x:number;y:number;kind:string;asset_id?:string}[];edges:[number,number][]};
export type BoardCard={id:string;title:string;project_id?:string;project_name?:string;updated_at:number;thumbnail:BoardThumbnail};
export type ProjectCover={asset:{id:string;kind:"image"|"video"}|null;thumbnail:BoardThumbnail|null};
export type StudioOverview={states:Record<string,number>;recent:StudioTask[];pending:StudioTask[];boards:BoardCard[];projects:{id:string;name:string;kind:ProjectKind;task_count:number;approved_count:number;cover:ProjectCover}[]};
