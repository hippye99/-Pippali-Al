"use client";
import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { plans, usesText, type Plan, type PlanId } from "../../lib/plans";
import { CardMotion } from "./card-motion";

const perMonth = (yearly: number) => String(Math.round(yearly / 12 * 10) / 10);

// 三张方案卡：欢迎页和升级页共用，按钮由各页决定
export function PlanList({ title, textModel, current, action }: { title: string; textModel: boolean; current?: PlanId; action: (plan: Plan) => ReactNode }) {
  const [yearly, setYearly] = useState(false);
  return <section className="welcome-plans" aria-labelledby="plans-title">
    <div className="welcome-plans-head"><div><h2 id="plans-title">{title}</h2><p>{textModel ? "写剧本和用 Agent 的模型套餐里带了。配音、图片和视频用你自己的服务，费用直接付给服务商，我们不加价。" : "生成用你自己的模型服务，费用直接付给服务商，我们不加价。"}</p></div>
      <div className="plan-cycle" role="group" aria-label="付费周期"><button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>按月</button><button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>按年<em>省两个月</em></button></div></div>
    <div className="plan-list">{plans.map((plan) => <article key={plan.id} data-plan={plan.id} aria-label={plan.name} aria-current={plan.id === current || undefined}><CardMotion plan={plan.id} />
      <h3>{plan.name}{plan.pick && plan.id !== current && <em>推荐</em>}</h3><p>{plan.for}</p>
      <div className="plan-price"><small>¥</small><strong>{yearly ? perMonth(plan.yearly) : plan.monthly}</strong><span>{yearly && plan.monthly > 0 && <s>¥{plan.monthly}</s>}/ 月</span></div>
      <p className="plan-year">{plan.monthly === 0 ? "不收费" : yearly ? `一年付 ${plan.yearly} 元，省 ${plan.monthly * 12 - plan.yearly} 元` : `按年付，每月合 ${perMonth(plan.yearly)} 元`}</p>
      {action(plan)}
      <ul>{[...(textModel ? [usesText(plan)] : []), ...plan.items].map((item) => <li key={item}><Check aria-hidden="true" />{item}</li>)}{plan.extra && <li><Check aria-hidden="true" />{plan.extra}</li>}</ul>
    </article>)}</div>
  </section>;
}
