// 负责人忘记密码时用：在服务器上生成一条 7 天内有效、只能用一次的登录链接。
// 用法：node scripts/login-link.mjs            列出所有账户
//       node scripts/login-link.mjs <登录名>    生成链接
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const file = resolve(process.env.PIPPALI_DATA_DIR || "../.pippali-data", "runs.sqlite");
if (!existsSync(file)) { console.error("找不到数据库：" + file); process.exit(1); }
const database = new DatabaseSync(file), login = process.argv[2];
database.exec("PRAGMA busy_timeout = 5000");
if (!login) {
  const members = database.prepare("SELECT login,name,role FROM members ORDER BY created_at").all();
  console.log(members.length ? members.map((item) => `${item.login}\t${item.name}\t${item.role === "owner" ? "负责人" : "成员"}`).join("\n") : "还没有账户，工作台处于免登录状态");
} else {
  const member = database.prepare("SELECT id,name FROM members WHERE login = ?").get(login);
  if (!member) { console.error("没有这个登录名：" + login); process.exit(1); }
  const token = randomBytes(32).toString("base64url");
  database.prepare("INSERT OR REPLACE INTO member_links(token_hash,member_id,expires_at) VALUES(?,?,?)").run(createHash("sha256").update(token).digest("hex"), member.id, Date.now() + 7 * 86_400_000);
  console.log(`${member.name} 的登录链接（7 天内有效，只能用一次）：\n${(process.env.PIPPALI_URL || "http://localhost:3000").replace(/\/$/, "")}/join#${token}`);
}
