"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, MoreHorizontal, Trash2, Upload, UserPlus } from "lucide-react";
import { roleNames, type BrandSlot, type InviteInfo, type Member, type Role } from "../../lib/account-types";
import { AppSelect } from "./form-controls";
import { applyTheme, readTheme, type Theme } from "../../lib/theme";
import { Command, SettingsGroup, SettingsPage, SettingsRow } from "./settings-shell";
import { goToGoogle, googleReturnPath } from "./google-login";
import { PasswordFields } from "./sign-in";
import { UpgradeButton } from "./upgrade";
import { send, useStudio } from "./studio-context";
import { timeAgo } from "./thumbs";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";

// 一个表单的忙碌、成功、失败状态
export function useTask() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState("");
  async function run(work: () => Promise<string | void>) {
    setBusy(true); setError(""); setDone("");
    try { const message = await work(); if (message) setDone(message); return true; }
    catch (failure) { setError((failure as Error).message); return false; }
    finally { setBusy(false); }
  }
  return { busy, run, setError, note: error ? <p className="error" role="alert">{error}</p> : done ? <p className="settings-done" role="status"><Check aria-hidden="true" />{done}</p> : null };
}

export function StudioPanel() {
  const { profile, canManage } = useStudio(), router = useRouter(), [name, setName] = useState(profile.name), task = useTask();
  useEffect(() => setName(profile.name), [profile.name]);
  function submit(event: FormEvent) { event.preventDefault(); void task.run(async () => { await send("/api/settings", "PATCH", { name }); router.refresh(); return "名称已保存"; }); }
  return <SettingsPage title="工作室信息" note={profile.hosted ? "名称会显示在浏览器标签页和切换工作室的列表里。" : "名称和 logo 会显示在顶部、登录页和浏览器标签页。"}>
    {!canManage && <p className="settings-hint">名称和 logo 由负责人修改。</p>}
    <SettingsGroup title="名称"><SettingsRow title="工作室名称" note={profile.canBrand ? "没有上传横版 logo 时，顶部直接显示名称" : undefined}>
      <form className="settings-inline" onSubmit={submit}><input aria-label="工作室名称" required maxLength={30} disabled={!canManage || task.busy} value={name} onChange={(event) => setName(event.target.value)} />
        {canManage && <Button type="submit" disabled={task.busy || !name.trim() || name.trim() === profile.name}>保存</Button>}</form></SettingsRow>{task.note && <div className="settings-foot">{task.note}</div>}</SettingsGroup>
    {!profile.canBrand ? <SettingsGroup title="Logo"><SettingsRow title="使用默认 logo" note="换成自己的 logo 需要工作室方案。"><UpgradeButton /></SettingsRow></SettingsGroup> : <SettingsGroup title="Logo" note="支持 PNG、SVG、WebP、JPG，每张不超过 2 MB。">
      <BrandRow slot="logo" title="横版 logo" use="顶部导航和登录页" size="建议 480 × 144 px，透明底。高度至少 96 px，宽度不超过高度的 4 倍。" />
      <BrandRow slot="logo_dark" title="深色模式 logo（选填）" use="原图是黑色或深色字时，给深色模式单独配一张" size="建议 480 × 144 px，透明底，用浅色。不传就沿用横版 logo。" />
      <BrandRow slot="mark" title="方形图标" use="浏览器标签页和画板左上角" size="建议 512 × 512 px，正方形，四周少留白。" />
    </SettingsGroup>}
  </SettingsPage>;
}

function measure(file: File) {
  return new Promise<{ width: number; height: number }>((done, fail) => {
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); done({ width: image.naturalWidth, height: image.naturalHeight }); };
    image.onerror = () => { URL.revokeObjectURL(url); fail(new Error("这张图打不开，请换一张")); };
    image.src = url;
  });
}
// 尺寸不合适也能用，只说明会有什么效果
function sizeAdvice(slot: BrandSlot, file: File, { width, height }: { width: number; height: number }) {
  const ratio = width / height, vector = file.type === "image/svg+xml", size = vector ? "" : `这张是 ${width} × ${height} px，`;
  if (slot === "mark") return ratio > 1.15 || ratio < 0.87 ? size + "不是正方形，会在两边留空。" : !vector && width < 128 ? size + "偏小，放大时会模糊。" : "";
  return ratio > 4 ? size + "偏长，显示时会缩小。" : ratio < 1 ? size + "是竖版，在顶部会显得很小。" : !vector && height < 96 ? size + "高度不到 96 px，高清屏上会模糊。" : "";
}
function BrandRow({ slot, title, use, size }: { slot: BrandSlot; title: string; use: string; size: string }) {
  const { profile, canManage } = useStudio(), router = useRouter(), task = useTask(), [advice, setAdvice] = useState("");
  const custom = profile.custom[slot], source = slot === "mark" ? profile.mark : slot === "logo" ? profile.logo : profile.logoDark;
  function upload(file: File) {
    setAdvice("");
    void task.run(async () => {
      if (file.size > 2 * 1024 * 1024) throw new Error("图片不能超过 2 MB");
      const note = sizeAdvice(slot, file, await measure(file)), form = new FormData(); form.set("file", file);
      await send("/api/settings/brand/" + slot, "PUT", form); setAdvice(note); router.refresh(); return "已换上";
    });
  }
  function reset() { setAdvice(""); void task.run(async () => { await send("/api/settings/brand/" + slot, "DELETE"); router.refresh(); return slot === "logo_dark" ? "已移除，深色模式沿用横版 logo" : "已恢复默认"; }); }
  return <div className="brand-row" role="group" aria-label={title}>
    <div className="brand-preview" data-slot-kind={slot} data-dark={slot === "logo_dark"}>{source ? <img src={source} alt={title + "预览"} /> : <strong>{profile.name}</strong>}</div>
    <div className="brand-copy"><h3>{title}</h3><p>{use}</p><p className="brand-size">{size}</p>
      {canManage && <div className="brand-actions"><label className="brand-upload" data-disabled={task.busy || undefined}><Upload aria-hidden="true" />{task.busy ? "正在处理…" : custom ? "更换" : "上传"}<input type="file" aria-label={"上传" + title} disabled={task.busy} accept="image/png,image/svg+xml,image/webp,image/jpeg" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) upload(file); }} /></label>
        {custom && <Button type="button" size="sm" variant="ghost" disabled={task.busy} onClick={reset}>{slot === "logo_dark" ? "移除" : "恢复默认"}</Button>}</div>}
      {task.note}{advice && <p className="brand-advice">{advice}</p>}</div>
  </div>;
}

function EnableAccounts() {
  const task = useTask();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("again")) { task.setError("两次输入的密码不一样"); return; }
    void task.run(async () => { await send("/api/account/setup", "POST", { name: form.get("name"), login: form.get("login"), password: form.get("password") }); window.location.assign("/settings/members"); });
  }
  return <SettingsPage title="成员与登录" note="现在不用登录，能打开这个网址的人都可以使用和修改。"><SettingsGroup title="启用登录" note="创建负责人账户后，所有人都要登录，你可以再添加成员。现有项目和素材不受影响。">
    <form className="plain-form" onSubmit={submit}><fieldset disabled={task.busy}>
      <label>你的名字<input name="name" required maxLength={40} autoComplete="name" /></label>
      <label>登录名<input name="login" required minLength={2} maxLength={64} autoComplete="username" autoCapitalize="none" placeholder="字母、数字或邮箱" /></label>
      <PasswordFields />{task.note}
      <Button type="submit" disabled={task.busy}>{task.busy ? "正在创建…" : "创建负责人账户"}</Button>
    </fieldset></form></SettingsGroup></SettingsPage>;
}

export function MembersPanel() { return useStudio().viewer ? <MemberList /> : <EnableAccounts />; }
function MemberList() {
  const { viewer, canManage, profile } = useStudio(), router = useRouter(), task = useTask();
  const [members, setMembers] = useState<Member[] | null>(null), [adding, setAdding] = useState(false), [removing, setRemoving] = useState<Member | null>(null), [link, setLink] = useState<{ name: string; url: string } | null>(null);
  async function load() { setMembers((await send("/api/members", "GET")).members); }
  useEffect(() => { void task.run(load); }, []);
  const show = (value: { name: string; path: string }) => setLink({ name: value.name, url: window.location.origin + value.path });
  function changeRole(member: Member, role: Role) { void task.run(async () => { await send("/api/members/" + member.id, "PATCH", { role }); await load(); if (member.id === viewer!.id) router.refresh(); return member.name + "现在是" + roleNames[role]; }); }
  return <SettingsPage title="成员与登录" note="负责人能改设置、服务和成员；成员能使用全部制作功能，生成内容会用到已接入服务的额度。" action={canManage && !profile.hosted && <Button onClick={() => setAdding(true)}><UserPlus data-icon="inline-start" aria-hidden="true" />添加成员</Button>}>
    {task.note}<SettingsGroup>
    {!members ? <p className="settings-foot">正在读取…</p> : <ul className="member-list">{members.map((member) => <li key={member.id}>
      <span className="member-avatar" aria-hidden="true">{[...member.name][0].toUpperCase()}</span>
      <span className="member-name"><strong>{member.name}{member.id === viewer!.id && "（我）"}</strong><small>{member.login}{member.google_email && member.google_email.toLowerCase() !== member.login.toLowerCase() && " · Google " + member.google_email} · {member.joined ? member.last_login_at ? "最近登录 " + timeAgo(member.last_login_at) : "还没登录过" : "等待设置密码"}</small></span>
      {canManage ? <AppSelect aria-label={member.name + "的角色"} className="member-role" value={member.role} disabled={task.busy} onChange={(event) => changeRole(member, event.target.value as Role)}><option value="owner">负责人</option><option value="member">成员</option></AppSelect> : <span className="member-role-text">{roleNames[member.role]}</span>}
      {canManage && (!profile.hosted || member.id !== viewer!.id) && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={"管理" + member.name} disabled={task.busy}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger><DropdownMenuContent>
        {!profile.hosted && <DropdownMenuItem onSelect={() => void task.run(async () => show(await send("/api/members/" + member.id + "/link", "POST")))}><KeyRound aria-hidden="true" />{member.joined ? "重设密码链接" : "重新生成链接"}</DropdownMenuItem>}
        {member.id !== viewer!.id && <DropdownMenuItem onSelect={() => setRemoving(member)}><Trash2 aria-hidden="true" />移除成员</DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu>}
    </li>)}</ul>}
    </SettingsGroup>
    {canManage && profile.googleClientId && <InviteSettings hosted={profile.hosted} />}{canManage && !profile.hosted && <GoogleSettings />}
    <AddMember open={adding} onOpenChange={setAdding} onAdded={(value) => { show(value); void load(); }} />
    <LinkDialog link={link} onClose={() => setLink(null)} />
    <Dialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}><DialogContent className="studio-dialog"><DialogHeader><DialogTitle>移除{removing?.name}？</DialogTitle><DialogDescription>对方会立刻退出，不能再登录。项目和素材都保留。</DialogDescription></DialogHeader>
      <div className="dialog-actions"><Button variant="ghost" onClick={() => setRemoving(null)}>取消</Button><Button variant="destructive" onClick={() => { const member = removing!; setRemoving(null); void task.run(async () => { await send("/api/members/" + member.id, "DELETE"); await load(); return "已移除" + member.name; }); }}>移除</Button></div></DialogContent></Dialog>
  </SettingsPage>;
}

function AddMember({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (open: boolean) => void; onAdded: (value: { name: string; path: string }) => void }) {
  const { profile } = useStudio(), task = useTask(), [role, setRole] = useState<Role>("member");
  useEffect(() => { if (open) { setRole("member"); task.setError(""); } }, [open]);
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); void task.run(async () => { const value = await send("/api/members", "POST", { name: form.get("name"), login: form.get("login"), role }); onOpenChange(false); onAdded(value); }); }
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="studio-dialog"><DialogHeader><DialogTitle>添加成员</DialogTitle><DialogDescription>{profile.googleClientId ? "登录名填对方的 Google 邮箱，对方就能直接用 Google 登录。也可以把生成的链接发给对方设置密码。" : "添加后会得到一个链接，发给对方，由对方自己设置密码。"}</DialogDescription></DialogHeader>
    <form onSubmit={submit}><fieldset disabled={task.busy}>
      <label>名字<input name="name" required autoFocus maxLength={40} autoComplete="off" /></label>
      <label>登录名<input name="login" required minLength={2} maxLength={64} autoComplete="off" autoCapitalize="none" placeholder="字母、数字或邮箱" /></label>
      <label>角色<AppSelect aria-label="角色" value={role} onChange={(event) => setRole(event.target.value as Role)}><option value="member">成员</option><option value="owner">负责人</option></AppSelect></label>
      {task.note}<div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button type="submit" disabled={task.busy}>添加并生成链接</Button></div>
    </fieldset></form></DialogContent></Dialog>;
}

function LinkDialog({ link, onClose }: { link: { name: string; url: string } | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false), local = !!link && /^(localhost|127\.|\[::1\])/.test(new URL(link.url).hostname);
  useEffect(() => setCopied(false), [link]);
  return <Dialog open={!!link} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="studio-dialog"><DialogHeader><DialogTitle>{link?.name}的登录链接</DialogTitle><DialogDescription>7 天内有效，只能用一次。关掉后不再显示，需要时可以重新生成。</DialogDescription></DialogHeader>
    <label>链接<input readOnly value={link?.url || ""} onFocus={(event) => event.target.select()} /></label>
    {local && <p className="brand-advice">这是本机地址，只有这台电脑能打开。要给同事用，需要先把工作台部署到他们能访问的地址，再从那个地址生成链接。</p>}
    <div className="dialog-actions"><Button variant="ghost" onClick={onClose}>关闭</Button><Button onClick={() => navigator.clipboard.writeText(link!.url).then(() => setCopied(true), () => {})}>{copied ? <Check data-icon="inline-start" aria-hidden="true" /> : <Copy data-icon="inline-start" aria-hidden="true" />}{copied ? "已复制" : "复制链接"}</Button></div>
  </DialogContent></Dialog>;
}

function InviteSettings({ hosted }: { hosted: boolean }) {
  const task = useTask(), [info, setInfo] = useState<InviteInfo | null>(null);
  useEffect(() => { void task.run(async () => setInfo(await send("/api/invite", "GET"))); }, []);
  const change = (method: string, done: string) => void task.run(async () => { setInfo(await send("/api/invite", method)); return done; });
  const single = info?.limit === 1;
  return <SettingsGroup title="邀请码" note={single ? undefined : "把邀请码发给对方。对方用 Google 登录后填上它，就会直接成为成员，不用再等你同意。"}>
    {single ? <SettingsRow title="当前只能 1 个人使用" note={info!.plan + "方案不能添加成员。多人一起做需要工作室方案。"}><UpgradeButton /></SettingsRow>
    : info && <SettingsRow title={info.code ? "正在使用的邀请码" : "还没有邀请码"} note={info.code ? "换一个之后，旧的立即失效，已经加入的人不受影响。" : hosted ? "生成后，别人才能加入。" : "生成后，别人才能自己加入。"} wide>
      <div className="invite-actions">{info.code && <Command text={info.code} />}<Button variant="outline" disabled={task.busy} onClick={() => change("POST", info.code ? "已换成新的邀请码" : "已生成")}>{info.code ? "换一个" : "生成邀请码"}</Button>{info.code && <Button variant="ghost" disabled={task.busy} onClick={() => change("DELETE", "已停用，没有人能再用它加入")}>停用</Button>}</div></SettingsRow>}
    {info?.limit && !single ? <div className="settings-foot">已有 {info.people} 人，最多 {info.limit} 人</div> : null}{task.note && <div className="settings-foot">{task.note}</div>}
  </SettingsGroup>;
}

function StudioPlaces() {
  const { places } = useStudio(), task = useTask();
  const enter = (studio: string) => void task.run(async () => { await send("/api/guest", "POST", { action: "enter", studio }); window.location.assign("/"); });
  return <SettingsGroup title="我的工作室">{places.map((place) => <SettingsRow key={place.id} title={place.name}>{place.current ? <span className="settings-state" data-on="true">当前</span> : <Button variant="outline" disabled={task.busy} onClick={() => enter(place.id)}>切换</Button>}</SettingsRow>)}
    <div className="settings-foot"><a href="/welcome">加入别的工作室，或创建自己的</a>{task.note}</div></SettingsGroup>;
}

function GoogleSettings() {
  const { profile } = useStudio(), router = useRouter(), task = useTask(), [id, setId] = useState(profile.googleClientId), [address, setAddress] = useState("");
  useEffect(() => setAddress(window.location.origin + googleReturnPath), []);
  function save(value: string) { void task.run(async () => { await send("/api/settings", "PATCH", { google_client_id: value }); setId(value.trim()); router.refresh(); return value ? "已启用，登录页会显示 Google 按钮" : "已关闭 Google 登录"; }); }
  return <SettingsGroup title="Google 登录" note="成员可以用 Google 账号登录，不用记密码。只读取邮箱来确认身份。">
    <SettingsRow title="客户端 ID" note="在 Google Cloud 的「API 和服务 → 凭证」里创建「Web 应用」类型的 OAuth 客户端。不需要客户端密钥。" wide><form className="settings-inline" onSubmit={(event) => { event.preventDefault(); save(id); }}><input aria-label="Google 客户端 ID" required maxLength={120} spellCheck={false} autoComplete="off" placeholder="….apps.googleusercontent.com" value={id} disabled={task.busy} onChange={(event) => setId(event.target.value)} /><Button type="submit" disabled={task.busy || !id.trim() || id.trim() === profile.googleClientId}>保存</Button>{profile.googleClientId && <Button type="button" variant="ghost" disabled={task.busy} onClick={() => save("")}>关闭</Button>}</form></SettingsRow>
    <SettingsRow title="已获授权的重定向 URI" note="创建客户端时填这个地址。换了访问地址，要在 Google 那边再加一条。" wide><Command text={address} /></SettingsRow>
    {task.note && <div className="settings-foot">{task.note}</div>}
  </SettingsGroup>;
}

export async function signOut() { await send("/api/session", "DELETE"); window.location.assign("/"); }
export function AccountPanel() { return useStudio().viewer ? <AccountForms /> : <EnableAccounts />; }
function AccountForms() {
  const { viewer, profile: studio, places } = useStudio(), google = useTask(), router = useRouter(), [name, setName] = useState(viewer!.name), profile = useTask(), password = useTask();
  function rename(event: FormEvent) { event.preventDefault(); void profile.run(async () => { await send("/api/account", "PATCH", { name }); router.refresh(); return "名字已保存"; }); }
  function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const element = event.currentTarget, form = new FormData(element);
    if (form.get("password") !== form.get("again")) { password.setError("两次输入的新密码不一样"); return; }
    void password.run(async () => { await send("/api/account", "PATCH", { current: form.get("current"), password: form.get("password") }); element.reset(); return "密码已改，其他设备需要重新登录"; });
  }
  return <SettingsPage title="我的账户" note={"登录名 " + viewer!.login + " · " + roleNames[viewer!.role]} action={<Button variant="outline" onClick={() => void profile.run(signOut)}>退出登录</Button>}>
    <SettingsGroup title="个人信息"><SettingsRow title="名字" note="显示在成员列表和右上角"><form className="settings-inline" onSubmit={rename}><input aria-label="名字" required maxLength={40} value={name} onChange={(event) => setName(event.target.value)} /><Button type="submit" disabled={profile.busy || !name.trim() || name.trim() === viewer!.name}>保存</Button></form></SettingsRow>{profile.note && <div className="settings-foot">{profile.note}</div>}</SettingsGroup>
    {places.length > 0 && <StudioPlaces />}
    {studio.hosted ? <SettingsGroup title="登录方式"><SettingsRow title="Google 账号" note={"用 " + viewer!.google_email + " 登录"} /></SettingsGroup> : (studio.googleClientId || viewer!.google_email) && <SettingsGroup title="登录方式"><SettingsRow title="Google 账号" note={viewer!.google_email ? "已绑定 " + viewer!.google_email : "绑定后可以直接用 Google 登录"}>{viewer!.google_email ? <Button variant="outline" disabled={google.busy} onClick={() => void google.run(async () => { await send("/api/account", "PATCH", { unlink_google: true }); router.refresh(); return "已解除绑定"; })}>解除绑定</Button> : <Button variant="outline" disabled={google.busy} onClick={() => void google.run(async () => { await goToGoogle("link"); return ""; })}>绑定</Button>}</SettingsRow>{google.note && <div className="settings-foot">{google.note}</div>}</SettingsGroup>}
    {!studio.hosted && <SettingsGroup title="修改密码" note="改完后，其他设备需要重新登录。"><form className="plain-form" onSubmit={change}><fieldset disabled={password.busy}>
      <label>当前密码<input name="current" type="password" required autoComplete="current-password" maxLength={200} /></label><PasswordFields label="新密码" />{password.note}<Button type="submit" variant="outline" disabled={password.busy}>修改密码</Button></fieldset></form></SettingsGroup>}
  </SettingsPage>;
}

const themes: { value: Theme; label: string }[] = [{ value: "light", label: "浅色" }, { value: "dark", label: "深色" }, { value: "system", label: "跟随系统" }];
export function AppearancePanel() {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => setTheme(readTheme()), []);
  return <SettingsPage title="外观" note="只影响你现在用的这台设备。"><SettingsGroup title="主题"><div className="theme-choices" role="radiogroup" aria-label="主题">
    {themes.map((item) => <label key={item.value}><input type="radio" name="theme" value={item.value} checked={theme === item.value} onChange={() => { setTheme(item.value); applyTheme(item.value); }} /><span className="theme-sample" data-theme={item.value} aria-hidden="true"><i /><i /></span>{item.label}</label>)}
  </div></SettingsGroup></SettingsPage>;
}
