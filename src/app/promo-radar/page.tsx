"use client";

import AppShell, { PageTitle } from "@/components/AppShell";

export default function PromoRadarPage() {
  return (
    <AppShell>
      <PageTitle title="外部合作推广信息源" description="全网限时活动与园区合作机会，只读查看。数据更新方式见 tools/promo-radar-updater/README.md。" />
      <iframe
        src="/promo-radar/index.html"
        title="优刻得 · 外部合作推广信息源"
        style={{ width: "100%", height: "calc(100vh - 220px)", minHeight: 640, border: "1px solid #f0f0f0", borderRadius: 8, background: "#fff" }}
      />
    </AppShell>
  );
}
