import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 推广信息源的数据文件：优先读挂载的 data/promo-radar（每日自动更新写这里，无需重建容器），
// 没有则回退到镜像内 public/promo-radar 的版本。受中台登录保护。
const ALLOWED = new Set(["dashboard_data.js", "status.js", "ucloud_act.js", "ucloud_opc.js"]);

export async function GET(_req: Request, { params }: { params: { file: string } }) {
  // 对外路径不带 .js 后缀（中台中间件放行 .js 结尾的请求，带后缀会绕过登录）
  const name = params.file + ".js";
  if (!ALLOWED.has(name)) return NextResponse.json({ message: "not found" }, { status: 404 });

  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  const candidates = [path.join(dataDir, "promo-radar", name), path.join(process.cwd(), "public", "promo-radar", name)];
  for (const f of candidates) {
    try {
      const body = await fs.readFile(f);
      return new NextResponse(body, {
        headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" },
      });
    } catch {}
  }
  return NextResponse.json({ message: "not found" }, { status: 404 });
}
