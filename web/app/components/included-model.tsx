"use client";
import { useEffect, useState } from "react";
import type { IncludedUses, ServiceConnection } from "../../lib/connection-types";
import { AppSelect } from "./form-controls";
import { useTask } from "./settings";
import { SettingsGroup, SettingsRow } from "./settings-shell";
import { UpgradeLink } from "./upgrade";
import { send } from "./studio-context";

export const usesLeft = ({ left, total, once }: IncludedUses) => (once ? "还剩 " : "本月还剩 ") + left + " / " + total + " 次";
const renews = ({ once }: IncludedUses) => once ? "用完为止，不会再补。" : "每月 1 日重新计算。";

// 生成页里代替单价的说明
export function UsesNote({ uses }: { uses: IncludedUses }) {
  return <p className="script-field-note" role="note">{uses.left ? <>用套餐自带的模型，生成一次算 1 次，{usesLeft(uses)}。没有生成出来不扣。</> : <>套餐自带的次数用完了。<a href="/settings/models">接入自己的模型</a>可以继续用。<UpgradeLink /></>}</p>;
}

// 工作室自己看到的：套餐里带了什么、还剩多少
export function IncludedPlan() {
  const [model, setModel] = useState<ServiceConnection | null>(null);
  useEffect(() => { send("/api/connections?use=text&kind=api_key", "GET").then(({ connections }) => setModel((connections as ServiceConnection[]).find((item) => item.uses) || null)).catch(() => {}); }, []);
  if (!model?.uses) return null;
  return <SettingsGroup title="套餐自带" note="给剧本、分镜、画板和 Agent 用，不用配置。配音、图片和视频需要接入你自己的服务。">
    <SettingsRow title={"文本模型 " + model.model} note={"一条发给 Agent 的消息，或生成一个剧本、分镜，算 1 次。" + renews(model.uses)}><span className="settings-state" data-on={model.uses.left > 0} data-bad={model.uses.left === 0 || undefined}>{usesLeft(model.uses)}</span><UpgradeLink /></SettingsRow>
    {model.uses.left === 0 && <div className="settings-foot">次数用完了。在下面添加自己的模型，可以继续用，不限次数。</div>}
  </SettingsGroup>;
}

type Overview = { connection_id: string; ready: boolean; priced: boolean; month: { uses: number; studios: number; input: number; output: number; cents: number } };
const tokens = (value: number) => value < 10_000 ? String(value) : (value / 10_000).toFixed(1) + " 万";
// 主工作室负责人看到的：选哪个模型给别的工作室用，这个月花了多少
export function IncludedChoice({ services }: { services: ServiceConnection[] }) {
  const task = useTask(), [data, setData] = useState<Overview | null>(null);
  useEffect(() => { void task.run(async () => setData(await send("/api/included-model", "GET"))); }, [services]);
  if (!data) return task.note;
  const usable = services.filter((item) => item.kind === "api_key" && item.enabled && item.check_status === "ok"), listed = usable.some((item) => item.id === data.connection_id), month = data.month;
  return <SettingsGroup title="套餐自带的模型" note="别人创建的工作室按次数用它，费用由你付。对方只看得到模型名，看不到密钥和地址。">
    <SettingsRow title="给套餐用的模型" note="选便宜的就够用。要支持工具调用，Agent 才能操作画板。"><AppSelect aria-label="给套餐用的模型" value={data.connection_id} disabled={task.busy} onChange={(event) => void task.run(async () => { const id = event.target.value; setData(await send("/api/included-model", "PUT", { connection_id: id })); return id ? "已保存，其他工作室现在可以用了" : "已关闭，其他工作室要用自己的模型"; })}>
      <option value="">不提供</option>{usable.map((item) => <option key={item.id} value={item.id}>{item.name + " · " + item.model}</option>)}{data.connection_id && !listed && <option value={data.connection_id}>现在不可用</option>}</AppSelect></SettingsRow>
    {data.connection_id && !data.ready && <div className="settings-foot settings-warning">这个模型没有启用或测试没通过，其他工作室暂时用不了。</div>}
    {(data.connection_id || month.uses > 0) && <SettingsRow title="本月用量" note={month.uses ? month.studios + " 个工作室，输入 " + tokens(month.input) + "、输出 " + tokens(month.output) + " token" : "还没有人用过"}><span>{month.uses} 次{month.uses > 0 && (data.priced ? "，约 ¥" + (month.cents / 100).toFixed(2) : "")}</span></SettingsRow>}
    {data.connection_id && !data.priced && <div className="settings-foot">给这个服务填上单价，才能算出花了多少钱。</div>}
    {task.note && <div className="settings-foot">{task.note}</div>}
  </SettingsGroup>;
}
