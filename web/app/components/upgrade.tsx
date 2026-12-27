"use client";
import { plans } from "../../lib/plans";
import { Entrance } from "./entrance";
import { PlanList } from "./plan-list";
import { StudioLogo, useStudio } from "./studio-context";
import { Button } from "./ui/button";

export const upgradePath = "/upgrade";
const top = plans.at(-1)!.id;
// 有方案限制、还能往上升，并且是负责人，才显示升级入口
export function useUpgrade() {
  const { profile, canManage } = useStudio();
  return canManage && profile.plan && profile.plan.id !== top ? profile.plan : null;
}
export function UpgradeButton() { return useUpgrade() && <Button asChild variant="outline"><a href={upgradePath}>升级方案</a></Button>; }
export function UpgradeLink() { return useUpgrade() && <a className="upgrade-link" href={upgradePath}>升级方案</a>; }
// 报错是因为碰到方案上限时，在后面带上升级入口
export function LimitText({ text }: { text: string }) { return <>{text}{/方案(最多|的 |只能|不能)|次已经用完/.test(text) && <UpgradeLink />}</>; }

export function Upgrade({ textModel }: { textModel: boolean }) {
  const { profile, canManage } = useStudio(), current = profile.plan, at = plans.findIndex((plan) => plan.id === current?.id);
  if (!current) return <Entrance title="不用升级" hint="这个工作室没有人数、项目和存储限制。"><Button asChild variant="outline"><a href="/">返回工作台</a></Button></Entrance>;
  return <div className="studio-shell welcome">
    <header><StudioLogo className="welcome-logo" /><span>{profile.name}<a className="text-button" href="/">返回工作台</a></span></header>
    <main><h1>升级方案</h1><div className="upgrade-plans">
      <PlanList title={"现在用的是" + current.name + "方案"} textModel={textModel} current={current.id} action={(plan) => plan.id === current.id ? <Button disabled>当前方案</Button> : plans.indexOf(plan) < at ? null : <Button disabled>{!canManage ? "由负责人升级" : "还没开放"}</Button>} />
    </div></main>
  </div>;
}
