export type QuestionType = "rating_and_text" | "rating" | "text";
export type SectionAudience = "coach" | "trainer" | "common";

export interface RegularFeedbackQuestion {
    id: string;
    title: string;
    prompt: string;
    type: QuestionType;
    textHint?: string;
}

export interface RegularFeedbackSection {
    id: string;
    audience: SectionAudience;
    title: string;
    scaleLabel?: string;
    questions: RegularFeedbackQuestion[];
}

export interface RegularFeedbackTemplate {
    updatedAt: string;
    updatedBy?: string;
    sections: RegularFeedbackSection[];
}

export interface RegularFeedbackAnswer {
    rating?: number;
    text?: string;
}

export interface RegularFeedbackMediaItem {
    url: string;
    type: "image" | "video" | "pdf" | "file";
    name?: string;
}

export interface RegularFeedbackResponse {
    id: string;
    periodKey: string; // e.g. "2026-12-1"
    yearMonth: string; // e.g. "2026-12"
    round: 1 | 2;
    coachId: string;
    coachName: string;
    coachType: "trainer" | "coach";
    athleteId: string;
    athleteName: string;
    answers: Record<string, RegularFeedbackAnswer>;
    sectionAttachments?: Record<string, RegularFeedbackMediaItem[]>;
    createdAt: string;
    updatedAt: string;
}

export const TRAINER_NAMES = ["장동선", "선동휘", "오동현"] as const;

export function cleanStaffName(name: string): string {
    return (name || "").replace(/ (감독|코치|트레이너|프로)$/, "").trim();
}

export function isTrainerName(name: string): boolean {
    const clean = cleanStaffName(name);
    return (TRAINER_NAMES as readonly string[]).includes(clean);
}

export function getDefaultYearMonthAndRound(now = new Date()): { yearMonth: string; round: 1 | 2 } {
    const kst = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
    const y = kst.getFullYear();
    const m = String(kst.getMonth() + 1).padStart(2, "0");
    const d = kst.getDate();
    return {
        yearMonth: `${y}-${m}`,
        round: d <= 15 ? 1 : 2,
    };
}

export function makePeriodKey(yearMonth: string, round: 1 | 2): string {
    return `${yearMonth}-${round}`;
}

export function formatPeriodLabel(yearMonth: string, round: 1 | 2): string {
    const [y, m] = yearMonth.split("-");
    const monthNum = parseInt(m || "1", 10);
    return `${y}년 ${monthNum}월 ${round}차`;
}

export function formatFeedbackQuestionText(text: string, athleteName?: string): string {
    if (!text) return "";
    if (!athleteName) return text;
    return text
        .replace(/(?:000|OOO|○○○)\s*선수/g, "__ATHLETE_TOKEN__")
        .replace(/000|OOO|○○○/g, athleteName)
        .replace(/이\s*선수|선수별로|선수/g, "__ATHLETE_TOKEN__")
        .replace(/__ATHLETE_TOKEN__/g, `${athleteName} 선수`);
}

export const DEFAULT_REGULAR_FEEDBACK_TEMPLATE: RegularFeedbackTemplate = {
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
    sections: [
        {
            id: "sec-coach",
            audience: "coach",
            title: "샷 / 숏게임 / 퍼팅 질문지",
            scaleLabel: "1: 적합하지 않음 / 5: 매우 적합",
            questions: [
                {
                    id: "q-coach-1",
                    title: "분석 레슨 방향",
                    prompt: "파트별 분석에서 설정한 레슨 방향이 000 선수에게 얼마나 적합했다고 보십니까?",
                    type: "rating_and_text",
                    textHint: "*000 선수의 수정/유지 해야 할 부분을 적어주세요.",
                },
                {
                    id: "q-coach-2",
                    title: "훈련 처방 (훈련법)",
                    prompt: "파트별 훈련 처방은 000 선수에게 얼마나 적합했다고 보십니까?",
                    type: "rating_and_text",
                    textHint: "*000 선수에게 효과가 있었던 훈련과 효과가 적었던 훈련을 구분해 적어주시면 다음 처방에 반영하겠습니다.",
                },
                {
                    id: "q-coach-3",
                    title: "미스 패턴과 강점",
                    prompt: "000 선수에게 가장 자주 나오는 미스 패턴(샷 - 방향, 구질, 발생 상황 / 숏게임 - 거리감, 방향, 컨택, 발생 상황)과 그 원인에 대한 의견과 현재 잘 되고 있어 유지해야 할 강점이 있는지 적어주세요.",
                    type: "text",
                    textHint: "미스 패턴, 원인 의견 및 유지해야 할 강점을 적어주세요.",
                },
            ],
        },
        {
            id: "sec-trainer",
            audience: "trainer",
            title: "트레이너 질문지",
            scaleLabel: "1: 적합하지 않음 / 5: 매우 적합",
            questions: [
                {
                    id: "q-trainer-1",
                    title: "트레이닝 처방 (훈련법)",
                    prompt: "지난 기간의 트레이닝 훈련법은 000 선수에게 얼마나 적합했다고 보십니까?",
                    type: "rating_and_text",
                    textHint: "*000 선수가 트레이닝을 통해 신체 상태(가동성, 근력, 유연성, 밸런스 등)가 개선되거나 강화되어 샷이나 숏게임 수행에 도움이 된 부분이 있다면 적어주세요.",
                },
                {
                    id: "q-trainer-2",
                    title: "신체 상태와 기술 수행의 연관성",
                    prompt: "000 선수의 신체 상태(가동성, 근력, 유연성, 밸런스 등) 중 샷이나 숏게임 수행에 영향을 주고 있는 부분이 있다면 적어주세요.\n통증이 있거나 부상 위험이 있는 부위가 있다면 함께 적어주세요.",
                    type: "text",
                    textHint: "신체 상태의 영향 및 통증/부상 위험 부위를 적어주세요.",
                },
            ],
        },
        {
            id: "sec-common",
            audience: "common",
            title: "종합 질문지",
            scaleLabel: "1: 매우 낮음 / 5: 매우 높음",
            questions: [
                {
                    id: "q-common-1",
                    title: "훈련 참여도와 태도 (샷·숏게임·피지컬)",
                    prompt: "훈련 기간 동안 000 선수의 참여도, 집중도, 피드백 수용 태도는 어떠했습니까?",
                    type: "rating_and_text",
                    textHint: "000 선수의 파트별로 참여도나 태도에 차이가 있었다면 함께 적어주시고, 훈련 효과에 긍정적 또는 부정적으로 영향을 준 부분이 있었다면 적어주세요.",
                },
                {
                    id: "q-common-2",
                    title: "분석-담임코치 레슨 운영 체제",
                    prompt: "분석-담임 코치 레슨 운영체제를 약 2주간 진행하며 개선되었으면 하는 의견을 적어주세요",
                    type: "text",
                    textHint: "운영 체제 관련 개선 의견을 적어주세요.",
                },
            ],
        },
    ],
};
