import { notFound } from "next/navigation";
import { CommunityGate, GamePage } from "../../components/community";
import { communityAccess, findGame } from "../../../lib/community";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const load = async ({ params }: Props) => { const { admin, allowed } = await communityAccess(); return { admin, allowed, game: allowed ? findGame((await params).id, admin) : null }; };
export async function generateMetadata(props: Props) { const { game } = await load(props); return { title: { absolute: (game?.title || "全民制作人") + " · Pippali Games" }, description: game?.summary }; }
export default async function Page(props: Props) { const { game, admin, allowed } = await load(props); if (!allowed) return <CommunityGate />; if (!game) notFound(); return <GamePage game={game} admin={admin} />; }
