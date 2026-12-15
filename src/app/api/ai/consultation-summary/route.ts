import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SUMMARY_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
] as const;

const EXT_TO_MIME: Record<string, string> = {
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  ogg: "audio/ogg",
  webm: "audio/webm",
  flac: "audio/flac",
  amr: "audio/amr",
  "3gp": "audio/3gpp",
};

function inferAudioMimeType(url: string, contentType: string | null): string {
  if (contentType && contentType.startsWith("audio/")) {
    const clean = contentType.split(";")[0].trim().toLowerCase();
    return clean === "audio/x-m4a" ? "audio/mp4" : clean;
  }
  const cleanUrl = url.split("?")[0].toLowerCase();
  const ext = cleanUrl.split(".").pop() || "";
  return EXT_TO_MIME[ext] || "audio/mp4";
}

export async function POST(request: Request) {
  try {
    const apiKey =
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_AI_API_KEY ||
      process.env.GOOGLE_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY가 설정되어 있지 않습니다." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const audioUrl = typeof body?.audioUrl === "string" ? body.audioUrl.trim() : "";
    const athleteName = typeof body?.athleteName === "string" ? body.athleteName.trim() : "";

    if (!audioUrl) {
      return NextResponse.json(
        { error: "녹음 파일 URL이 없습니다." },
        { status: 400 }
      );
    }

    const audioRes = await fetch(audioUrl);
    if (!audioRes.ok) {
      return NextResponse.json(
        { error: "업로드된 녹음 파일을 불러오지 못했습니다." },
        { status: 400 }
      );
    }

    const arrayBuffer = await audioRes.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return NextResponse.json(
        { error: "녹음 파일이 비어 있습니다." },
        { status: 400 }
      );
    }

    // 15MB raw limit for inlineData (~20MB base64)
    if (arrayBuffer.byteLength > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "녹음 파일 용량이 15MB를 초과하여 자동 요약할 수 없습니다." },
        { status: 400 }
      );
    }

    const base64Audio = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = inferAudioMimeType(audioUrl, audioRes.headers.get("content-type"));

    const athleteContext = athleteName ? `대상 선수: ${athleteName}\n` : "";
    const prompt = [
      "다음은 골프 아카데미 코치와 학부모 간의 상담 통화 녹음 파일입니다.",
      athleteContext,
      "통화 내용을 듣고 코치가 상담 일지에 바로 기록할 수 있도록 핵심 내용을 깔끔하게 한국어로 정리해 주세요.",
      "마크다운 기호(**, ## 등)는 사용하지 말고, 아래와 같은 일반 텍스트 형식으로 정리해 주세요. 통화에서 언급되지 않은 항목은 생략하세요.",
      "",
      "[주요 상담 내용]",
      "- 핵심 논의 사항을 간결하게 요약",
      "",
      "[코치 전달 사항]",
      "- 레슨, 훈련 내용, 선수 태도/적응, 경기력 등에 대해 코치가 전달한 내용",
      "",
      "[학부모 의견 및 요청사항]",
      "- 학부모의 생각, 우려사항, 요청사항, 가정 내 컨디션 등",
      "",
      "[향후 계획]",
      "- 다음 레슨/훈련 방향 또는 후속 조치",
    ].join("\n");

    let lastError = "";

    for (const model of SUMMARY_MODELS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 50000);

        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType,
                      data: base64Audio,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.2,
            },
          }),
        });

        clearTimeout(timer);

        if (!res.ok) {
          lastError = await res.text();
          continue;
        }

        const data = await res.json();
        const summary =
          data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";

        if (summary) {
          return NextResponse.json({ summary });
        }
      } catch (err: any) {
        lastError = err?.message || "녹음 요약 실패";
      }
    }

    return NextResponse.json(
      { error: lastError || "녹음 내용을 정리하지 못했습니다." },
      { status: 500 }
    );
  } catch (error: any) {
    console.error("Consultation summary API error:", error);
    return NextResponse.json(
      { error: error?.message || "녹음 요약 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
