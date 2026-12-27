"use client";
import { useState } from "react";
import { AudioLines, FileText, Film, Folder, ImageIcon, Plus } from "lucide-react";
import type { AssetKind } from "../../lib/asset-types";
import type { BoardCard, BoardThumbnail, ProjectCover } from "../../lib/studio-types";

const kindIcons = { video: Film, image: ImageIcon, audio: AudioLines, document: FileText };

export function AssetThumb({ asset }: { asset: { id: string; kind: AssetKind; deleted_at?: number | null } }) {
  const [failed, setFailed] = useState(false);
  const src = "/api/assets/" + asset.id + "/file", Icon = kindIcons[asset.kind], show = !failed && !asset.deleted_at;
  return <span className="thumb" data-kind={asset.kind}>
    {show && asset.kind === "image" ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      : show && asset.kind === "video" ? <video src={src + "#t=0.1"} preload="metadata" muted playsInline aria-hidden="true" onError={() => setFailed(true)} />
        : <Icon aria-hidden="true" />}
  </span>;
}

// 画板缩略图：按卡片的真实位置画一张小地图
const cardWidth = 260, cardHeight = 170;
export function BoardThumb({ thumbnail }: { thumbnail: BoardThumbnail }) {
  const { nodes, edges } = thumbnail;
  if (!nodes.length) return <span className="thumb thumb-board" data-empty="true"><span>空白画板</span></span>;
  const left = Math.min(...nodes.map((node) => node.x)), top = Math.min(...nodes.map((node) => node.y));
  const spanX = Math.max(...nodes.map((node) => node.x)) + cardWidth - left, spanY = Math.max(...nodes.map((node) => node.y)) + cardHeight - top;
  const width = Math.max(spanX + 160, 720), height = Math.max(spanY + 160, 450);
  return <span className="thumb thumb-board"><svg viewBox={[left - (width - spanX) / 2, top - (height - spanY) / 2, width, height].join(" ")} aria-hidden="true">
    {edges.map(([from, to], index) => {
      const a = nodes[from], b = nodes[to], x1 = a.x + cardWidth, y1 = a.y + cardHeight / 2, x2 = b.x, y2 = b.y + cardHeight / 2, bend = Math.max(60, Math.abs(x2 - x1) / 2);
      return <path key={index} d={`M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`} />;
    })}
    {nodes.map((node, index) => <g key={index} data-kind={node.kind}>
      <rect x={node.x} y={node.y} width={cardWidth} height={cardHeight} rx={22} />
      {node.asset_id ? <image href={"/api/assets/" + node.asset_id + "/file"} x={node.x + 12} y={node.y + 12} width={cardWidth - 24} height={cardHeight - 24} preserveAspectRatio="xMidYMid slice" />
        : <><rect className="thumb-line" x={node.x + 26} y={node.y + 34} width={96} height={16} rx={8} /><rect className="thumb-text" x={node.x + 26} y={node.y + 78} width={cardWidth - 52} height={12} rx={6} /><rect className="thumb-text" x={node.x + 26} y={node.y + 108} width={cardWidth - 110} height={12} rx={6} /></>}
    </g>)}
  </svg></span>;
}

export function ProjectThumb({ cover }: { cover: ProjectCover }) {
  return cover.asset ? <AssetThumb asset={cover.asset} /> : cover.thumbnail ? <BoardThumb thumbnail={cover.thumbnail} /> : <span className="thumb"><Folder aria-hidden="true" /></span>;
}

export function timeAgo(value: number) {
  const minutes = Math.floor((Date.now() - value) / 60000);
  if (minutes < 1) return "刚刚"; if (minutes < 60) return minutes + " 分钟前"; if (minutes < 1440) return Math.floor(minutes / 60) + " 小时前";
  return minutes < 10080 ? Math.floor(minutes / 1440) + " 天前" : new Date(value).toLocaleDateString("zh-CN");
}

export function BoardGrid({ boards, newHref }: { boards: BoardCard[]; newHref?: string }) {
  return <div className="cover-grid">
    {newHref && <a className="cover-card cover-new" href={newHref}><Plus aria-hidden="true" /><strong>新建画板</strong></a>}
    {boards.map((board) => <a className="cover-card" key={board.id} href={"/canvas?board=" + board.id}><BoardThumb thumbnail={board.thumbnail} /><strong title={board.title}>{board.title}</strong><small>{[board.project_name, timeAgo(board.updated_at)].filter(Boolean).join(" · ")}</small></a>)}
  </div>;
}
