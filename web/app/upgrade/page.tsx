import { Upgrade } from "../components/upgrade";
import { includedReady } from "../../lib/included-model";
export const metadata = { title: "升级方案" };
export const dynamic = "force-dynamic";
export default function Page() { return <Upgrade textModel={includedReady()} />; }
