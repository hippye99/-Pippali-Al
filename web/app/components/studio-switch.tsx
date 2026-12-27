"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import type { StudioPlace } from "../../lib/account-types";
import { send } from "./studio-context";
import { DropdownMenuItem, DropdownMenuSeparator } from "./ui/dropdown-menu";

// 头像菜单最上面的工作室列表，点一下就切过去
export function StudioSwitch({ places }: { places: StudioPlace[] }) {
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  if (!places.length) return null;
  async function enter(event: Event, place: StudioPlace) {
    if (place.current) return;
    event.preventDefault(); setBusy(place.id); setError("");
    try { await send("/api/guest", "POST", { action: "enter", studio: place.id }); window.location.assign("/"); }
    catch (failure) { setError((failure as Error).message); setBusy(""); }
  }
  // 当前的排第一，其余保持最近使用的顺序
  return <><div className="studio-switch" role="group" aria-label="切换工作室">{[...places].sort((a, b) => Number(b.current) - Number(a.current)).map((place) => <DropdownMenuItem key={place.id} role="menuitemradio" aria-checked={place.current} data-current={place.current || undefined} disabled={!!busy} onSelect={(event) => void enter(event, place)}>
    <span><strong>{place.name}</strong><small>{busy === place.id ? "正在切换…" : place.plan ? place.plan + "方案" : "不限额度"}</small></span>{place.current && <Check aria-hidden="true" />}</DropdownMenuItem>)}</div>
    {error && <p className="error" role="alert">{error}</p>}<DropdownMenuSeparator /></>;
}
