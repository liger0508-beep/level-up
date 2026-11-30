import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
    const now = new Date();
    const kstDate = now.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
    const kstTime = now.toLocaleTimeString("en-GB", {
        timeZone: "Asia/Seoul",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    });

    return NextResponse.json(
        {
            iso: now.toISOString(),
            kstDate,
            kstTime,
        },
        {
            headers: {
                "Cache-Control": "no-store, max-age=0",
            },
        }
    );
}
