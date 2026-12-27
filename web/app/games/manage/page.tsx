import { notFound } from "next/navigation";
import { CommunityManage } from "../../components/community-manage";
import { isCommunityAdmin, manageData } from "../../../lib/community";
export const metadata = { title: { absolute: "共创管理 · Pippali Games" } };
export const dynamic = "force-dynamic";
export default async function Page() { if (!await isCommunityAdmin()) notFound(); return <CommunityManage initial={await manageData()} />; }
