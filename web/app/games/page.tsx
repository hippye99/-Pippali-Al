import { CommunityGate, CommunityPage } from "../components/community";
import { communityAccess, listGames, listIdeas, listNotices } from "../../lib/community";
export const metadata = { title: { absolute: "全民制作人 · Pippali Games" }, description: "与 Pippali Games 共创全民游戏世界！" };
export const dynamic = "force-dynamic";
export default async function Page() { const { admin, allowed } = await communityAccess(); return allowed ? <CommunityPage notices={listNotices()} games={listGames(admin)} ideas={listIdeas(admin)} admin={admin} /> : <CommunityGate />; }
