export type Theme = "light" | "dark" | "system";
const key = "pippali-theme";
export function readTheme(): Theme { const value = localStorage.getItem(key); return value === "dark" || value === "system" ? value : "light"; }
// 返回现在实际显示的是不是深色
export function applyTheme(next?: Theme) {
  if (next) localStorage.setItem(key, next);
  const theme = readTheme(), dark = theme === "dark" || theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
  return dark;
}
export function watchSystemTheme(changed: (dark: boolean) => void) {
  const query = matchMedia("(prefers-color-scheme: dark)"), update = () => changed(applyTheme());
  query.addEventListener("change", update); return () => query.removeEventListener("change", update);
}
// 在页面画出来之前执行，避免深色模式先闪一下白
export const themeScript = `try{var t=localStorage.getItem("${key}");if(t==="dark"||t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark")}catch(e){}`;
