import { redirect } from "next/navigation";
// 服务连接已并入设置，旧网址继续可用
export default function ConnectionsPage() { redirect("/settings/models"); }
