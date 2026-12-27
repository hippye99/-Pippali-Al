"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, LoaderCircle, MoreHorizontal, Pencil, Plus, Power } from "lucide-react";
import { isModelKind, modelKinds, type ModelKind, type ServiceConnection } from "../../lib/connection-types";
import { Connections } from "./connections";
import { IncludedChoice, IncludedPlan } from "./included-model";
import { SettingsGroup, SettingsPage } from "./settings-shell";
import { useStudio } from "./studio-context";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "./ui/field";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

async function responseData(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "操作未完成，请重试");
  return data;
}

function connectionState(item: ServiceConnection) {
  if (!item.enabled) return "已停用";
  if (item.check_status === "ok") return "测试通过";
  if (item.check_status === "error") return "测试失败";
  return "尚未测试";
}

const cents = (value: FormDataEntryValue | null) => { const text = String(value ?? "").trim(); return text ? Math.round(Number(text) * 100) : 0; };

export function ModelServices() {
  const { canManage, profile } = useStudio();
  const [items, setItems] = useState<ServiceConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceConnection | null>(null);
  const [kind,setKind]=useState<ModelKind>("api_key");
  const [busy, setBusy] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [models, setModels] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError("");
    fetch("/api/connections", { signal: controller.signal, cache: "no-store" })
      .then(responseData).then((data) => { if (!controller.signal.aborted) setItems(data.connections.filter((item:ServiceConnection)=>item.kind!=="comfyui")); })
      .catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  function edit(item: ServiceConnection | null, type: ModelKind = "api_key") {
    setKind(isModelKind(item?.kind) ? item.kind : type);
    setEditing(item); setFormError(""); setOpen(true);
  }

  function replace(item: ServiceConnection) {
    setItems((old) => old.some((entry) => entry.id === item.id) ? old.map((entry) => entry.id === item.id ? item : entry) : [item, ...old]);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy("save"); setFormError(""); setNotice(""); setRowError(null);
    try {
      const item: ServiceConnection = await fetch("/api/connections" + (editing ? "/" + editing.id : ""), {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, name: values.get("name"), base_url: values.get("base_url"),
          model: values.get("model"), api_key: values.get("api_key"), ...(kind === "api_key" ? { input_price_cents: cents(values.get("input_price")), output_price_cents: cents(values.get("output_price")) } : {}), ...(editing ? { updated_at: editing.updated_at } : {}) }),
      }).then(responseData);
      replace(item); setModels((old) => ({ ...old, [item.id]: [] }));
      setNotice(item.name + "已加密保存，可以测试连接。"); setOpen(false);
    } catch (error) { setFormError((error as Error).message); }
    finally { setBusy(""); }
  }

  async function act(item: ServiceConnection, check: boolean) {
    setBusy(item.id); setRowError(null); setNotice("");
    try {
      const result = await fetch("/api/connections/" + item.id + (check ? "/check" : ""), {
        method: check ? "POST" : "PATCH", headers: { "Content-Type": "application/json" },
        ...(check ? {} : { body: JSON.stringify({ enabled: !item.enabled }) }),
      }).then(responseData);
      const next: ServiceConnection = check ? result.connection : result;
      replace(next);
      if (check) {
        setModels((old) => ({ ...old, [item.id]: result.models }));
        setNotice(item.kind==="ark_video"?item.name+"视频接口测试通过；实际模型权限在生成时验证，本次未生成视频。":item.name + "测试通过，已找到模型 " + next.model + "。" + (item.kind === "voice" ? "这次没有试合成语音。" : ""));
      } else setNotice(item.name + (next.enabled ? "已启用。" : "已停用。"));
    } catch (error) {
      setRowError({ id: item.id, message: (error as Error).message });
      setModels((old) => ({ ...old, [item.id]: [] }));
      // 失败也重新读取持久化测试状态；不覆盖用户正在填写的表单。
      setReload((value) => value + 1);
    } finally { setBusy(""); }
  }

  const type = modelKinds.find((item) => item.id === kind)!;
  const status = (item: ServiceConnection) => <span className="settings-state" data-on={!!item.enabled && item.check_status === "ok"} data-bad={!!item.enabled && item.check_status === "error" || undefined}>{connectionState(item)}</span>;
  return <SettingsPage title="模型服务" note="剧本、分镜、配音、视频和 Agent 用的模型，接入后全工作室都能用。" action={canManage && <Button disabled={!!busy} onClick={() => edit(null)}><Plus data-icon="inline-start" aria-hidden="true" />添加服务</Button>}>
    {notice && <p className="settings-done" role="status"><Check aria-hidden="true" />{notice}</p>}
    {!canManage && <p className="settings-hint">服务由负责人修改，你可以直接使用已接好的服务。</p>}
    {loadError && <p className="error" role="alert">列表读取失败：{loadError} <button type="button" className="text-button" disabled={loading} onClick={() => setReload((value) => value + 1)}>重新读取</button></p>}
    {profile.hosted && <IncludedPlan />}
    {modelKinds.map((type) => { const list = items.filter((item) => item.kind === type.id); return <SettingsGroup key={type.id} title={type.name} note={"用于：" + type.use}>{!list.length ? <div className="settings-line service-none"><div><p>{loading ? "正在读取…" : loadError ? "暂时看不到列表" : "还没有接入"}</p></div>{canManage && !loading && !loadError && <div className="settings-control"><Button size="sm" variant="outline" disabled={!!busy} onClick={() => edit(null, type.id)}>添加</Button></div>}</div> : <ul className="service-list" aria-label={type.name + "列表"} aria-busy={loading}>
      {list.map((item) => <li key={item.id} aria-label={"服务 " + item.name}>
        <div className="service-main"><div className="service-name"><strong>{item.name}</strong>{status(item)}</div>
          <p>{item.model} · 密钥 •••• {item.key_suffix}</p><p>{item.base_url}</p>
          {rowError?.id === item.id && <p className="error" role="alert">{rowError.message}</p>}
          {models[item.id]?.length > 0 && <details className="service-models"><summary>这个服务提供 {models[item.id].length} 个模型</summary><ul>{models[item.id].map((model) => <li key={model}>{model}</li>)}</ul></details>}</div>
        {canManage && <div className="service-actions"><Button size="sm" variant="outline" disabled={!!busy || !item.enabled} onClick={() => act(item, true)}>{busy === item.id && <LoaderCircle data-icon="inline-start" aria-hidden="true" className="animate-spin" />}{busy === item.id ? "处理中" : "测试"}</Button>
          <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" disabled={!!busy} aria-label={item.name + "的更多操作"}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => edit(item)}><Pencil aria-hidden="true" />编辑</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void act(item, false)}><Power aria-hidden="true" />{item.enabled ? "停用" : "启用"}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>}
      </li>)}</ul>}</SettingsGroup>; })}
    <p className="settings-hint">测试只检查地址、密钥和模型名，不生成内容，不产生费用。</p>
    {canManage && !profile.hosted && <IncludedChoice services={items} />}
    <Dialog open={open} onOpenChange={(next) => { if (busy !== "save") setOpen(next); }}><DialogContent className="service-dialog"><DialogHeader><DialogTitle>{editing ? "编辑服务" : "添加服务"}</DialogTitle><DialogDescription>{editing ? "改完后需要重新测试。" : "按供应商给的信息填写，保存后点「测试」。"}</DialogDescription></DialogHeader>
        <form onSubmit={save} aria-label="服务配置"><fieldset disabled={!!busy}><FieldGroup>
            <Field><FieldLabel htmlFor="service-kind">模型类型</FieldLabel><Select value={kind} disabled={!!editing || !!busy} onValueChange={(value) => setKind(value as ModelKind)}><SelectTrigger id="service-kind" aria-describedby="service-kind-hint"><SelectValue /></SelectTrigger><SelectContent position="popper"><SelectGroup>{modelKinds.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectGroup></SelectContent></Select><FieldDescription id="service-kind-hint">用于：{type.use}。接口格式：{type.api}。</FieldDescription></Field>
            <Field><FieldLabel htmlFor="service-name">连接名称</FieldLabel><Input id="service-name" name="name" required maxLength={80} defaultValue={editing?.name || ""} placeholder={type.example} /></Field>
            <Field><FieldLabel htmlFor="service-url">服务基础地址</FieldLabel><Input id="service-url" name="base_url" required type="url" maxLength={2048} defaultValue={editing?.base_url || ""} placeholder={type.address} aria-describedby="service-url-hint" /><FieldDescription id="service-url-hint">{type.hint} Docker 访问本机服务可用 host.docker.internal。</FieldDescription></Field>
            <Field><FieldLabel htmlFor="service-model">默认模型 ID</FieldLabel><Input id="service-model" name="model" required maxLength={160} defaultValue={editing?.model || ""} placeholder="填写服务提供的准确模型 ID" autoCapitalize="none" spellCheck={false} /></Field>
            {kind === "api_key" && <div className="service-price-row"><Field><FieldLabel htmlFor="service-input-price">输入单价（元 / 百万 token）</FieldLabel><Input id="service-input-price" name="input_price" type="number" min={0} step={0.01} defaultValue={editing?.input_price_cents ? (editing.input_price_cents / 100).toFixed(2) : ""} placeholder="选填" /></Field><Field><FieldLabel htmlFor="service-output-price">输出单价（元 / 百万 token）</FieldLabel><Input id="service-output-price" name="output_price" type="number" min={0} step={0.01} defaultValue={editing?.output_price_cents ? (editing.output_price_cents / 100).toFixed(2) : ""} placeholder="选填" /></Field><FieldDescription className="service-price-hint">填了单价，画板里的生成按钮会直接显示预计费用。</FieldDescription></div>}
            <Field><FieldLabel htmlFor="service-key">API 密钥{editing ? "（留空保留）" : ""}</FieldLabel><Input id="service-key" name="api_key" type="password" required={!editing} maxLength={4096} autoComplete="new-password" spellCheck={false} autoCapitalize="none" placeholder={editing ? "填写新密钥可替换原密钥" : "仅用于这个服务的认证"} aria-describedby="service-key-hint" /><FieldDescription id="service-key-hint">{editing ? "已保存 •••• " + editing.key_suffix + "；原密钥不会回填到表单。" : "密钥加密保存，列表只显示末四位。"}</FieldDescription></Field>
          </FieldGroup></fieldset>
          {formError && <p className="error" role="alert">{formError}</p>}
          <div className="service-dialog-foot"><Button type="button" variant="ghost" disabled={!!busy} onClick={() => setOpen(false)}>取消</Button><Button type="submit" disabled={!!busy}>{busy === "save" && <LoaderCircle data-icon="inline-start" aria-hidden="true" className="animate-spin" />}{busy === "save" ? "正在保存…" : "保存"}</Button></div>
        </form></DialogContent></Dialog>
  </SettingsPage>;
}

export function ComfyPanel() {
  const { canManage } = useStudio(), changed = useCallback(() => {}, []);
  return <SettingsPage title="ComfyUI" note="接入自己的 ComfyUI 工作流，用在游戏动作帧制作里。" action={<Button asChild variant="outline"><a href="/frames">打开游戏帧工作台</a></Button>}>
    {!canManage && <p className="settings-hint">连接由负责人修改。</p>}
    <fieldset className="service-fieldset" disabled={!canManage}><Connections onChange={changed} /></fieldset>
  </SettingsPage>;
}
