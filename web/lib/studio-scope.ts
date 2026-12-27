import { AsyncLocalStorage } from "node:async_hooks";
import { join, resolve } from "node:path";

// 每个工作室的数据完全分开：主工作室用根目录，其他工作室各用 studios/<编号>/。
// 当前是哪个工作室由入口（handle 和最外层布局）决定，没进入任何工作室就读数据会直接报错，不会误读别人的
export const mainStudio = "main";
const root = resolve(process.env.PIPPALI_DATA_DIR || "../.pippali-data"), scope = new AsyncLocalStorage<string>();

export const within = <T>(studio: string, work: () => T) => scope.run(studio, work);
export function currentStudio() {
  const studio = scope.getStore();
  if (!studio) throw new Error("没有指定工作室，不能读取数据");
  return studio;
}
export const isHosted = () => currentStudio() !== mainStudio;
export function studioDir(studio: string) {
  if (studio === mainStudio) return root;
  if (!/^[0-9a-f]{32}$/.test(studio)) throw new Error("工作室编号无效");
  return join(root, "studios", studio);
}
export const dataDir = () => studioDir(currentStudio());
