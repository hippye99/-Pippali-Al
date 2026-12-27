// 订阅方案：改价格和额度只改这里。支付还没接通，open 为 true 的才能开通
export type PlanId = "free" | "personal" | "studio";
export type Plan = { id: PlanId; name: string; monthly: number; yearly: number; for: string; items: string[]; extra?: string; pick?: boolean; open?: boolean; people: number; projects: number; gigabytes: number; brand: boolean; uses: number; once: boolean };
// 自带文本模型的次数：一次是一条发给 Agent 的消息，或生成一个剧本、分镜
export const usesText = (plan: Plan) => plan.once ? "送 " + plan.uses + " 次文本生成" : "每月" + (plan.people > 1 ? "共用 " : " ") + plan.uses + " 次文本生成";
export const plans: Plan[] = [
  { id: "free", name: "免费", monthly: 0, yearly: 0, for: "先试试，或偶尔做一条", items: ["1 个人", "3 个项目", "2 GB 存储", "全部制作功能"], open: true, people: 1, projects: 3, gigabytes: 2, brand: false, uses: 20, once: true },
  { id: "personal", name: "个人", monthly: 19, yearly: 190, for: "长期自己创作", items: ["1 个人", "项目不限", "30 GB 存储", "全部制作功能"], pick: true, people: 1, projects: Infinity, gigabytes: 30, brand: false, uses: 200, once: false },
  { id: "studio", name: "工作室", monthly: 49, yearly: 490, for: "几个人一起做", items: ["含 3 位成员", "项目不限", "100 GB 共用存储", "成员权限、自己的 logo"], extra: "多一位成员每月加 12 元", people: 3, projects: Infinity, gigabytes: 100, brand: true, uses: 600, once: false },
];
