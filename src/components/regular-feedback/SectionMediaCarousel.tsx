"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronLeft, ChevronRight, FileText, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CustomVideoPlayer } from "@/components/ui/CustomVideoPlayer";
import type { RegularFeedbackMediaItem } from "@/lib/regular-feedback";

const PDFViewer = dynamic(() => import("@/components/ui/PDFViewer"), { ssr: false });

interface SectionMediaCarouselProps {
    items: RegularFeedbackMediaItem[];
    onRemove?: (idx: number) => void;
}

export function SectionMediaCarousel({ items, onRemove }: SectionMediaCarouselProps) {
    const carouselRef = useRef<HTMLDivElement>(null);
    const [videoOrientations, setVideoOrientations] = useState<Record<number, "portrait" | "landscape">>({});

    if (!items || items.length === 0) return null;

    const scrollCarousel = (dir: "left" | "right") => {
        if (!carouselRef.current) return;
        const el = carouselRef.current;
        const offset = el.clientWidth;
        el.scrollBy({ left: dir === "left" ? -offset : offset, behavior: "smooth" });
    };

    return (
        <div className="relative group">
            <div
                ref={carouselRef}
                className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-2 scrollbar-hide"
            >
                {items.map((item, idx) => {
                    const videoOrientation = videoOrientations[idx];
                    const containerAspect =
                        item.type === "video"
                            ? videoOrientation === "landscape"
                                ? "aspect-[4/3] sm:aspect-[16/10] py-3 sm:py-4"
                                : "aspect-[2/3] sm:aspect-[4/3] py-4 sm:py-8"
                            : "aspect-[4/3] py-4 sm:py-8";

                    return (
                        <div
                            key={`${item.url}-${idx}`}
                            className={cn(
                                "shrink-0 w-full snap-center rounded-3xl overflow-hidden shadow-sm relative border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 px-2 sm:px-4 flex items-center justify-center transition-all",
                                containerAspect
                            )}
                        >
                            {item.type === "pdf" ? (
                                <PDFViewer file={item.url} className="w-full h-full max-w-full" />
                            ) : item.type === "video" ? (
                                <CustomVideoPlayer
                                    src={item.url}
                                    className="w-full h-full"
                                    onOrientationChange={(orientation) =>
                                        setVideoOrientations((prev) =>
                                            prev[idx] === orientation ? prev : { ...prev, [idx]: orientation }
                                        )
                                    }
                                />
                            ) : item.type === "image" ? (
                                <img
                                    src={item.url}
                                    alt={item.name || "첨부 이미지"}
                                    className="w-full h-full object-contain rounded-2xl"
                                />
                            ) : (
                                <div className="flex flex-col items-center justify-center text-zinc-500 p-4">
                                    <FileText size={48} className="mb-2 opacity-50 text-brand-navy" />
                                    <span className="text-sm font-medium text-center truncate w-full px-4">
                                        {item.name || "첨부 파일"}
                                    </span>
                                    <span className="text-[11px] opacity-70">문서 파일</span>
                                </div>
                            )}

                            {items.length > 1 && (
                                <div className="absolute top-4 right-4 bg-black/60 backdrop-blur-sm text-white text-xs font-semibold px-3 py-1.5 rounded-full z-10 pointer-events-none">
                                    {idx + 1} / {items.length}
                                </div>
                            )}

                            <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="absolute top-3 left-3 w-7 h-7 flex items-center justify-center bg-black/60 hover:bg-brand-navy text-white rounded-full transition-colors opacity-100 sm:opacity-0 sm:group-hover:opacity-100 z-30"
                                title="새 창에서 열기 / 다운로드"
                            >
                                <Upload size={14} className="rotate-180" />
                            </a>

                            {onRemove && (
                                <button
                                    type="button"
                                    onClick={() => onRemove(idx)}
                                    className="absolute bottom-3 right-3 w-7 h-7 flex items-center justify-center bg-black/70 hover:bg-red-600 text-white rounded-full transition-colors z-30 cursor-pointer"
                                    title="첨부파일 삭제"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>

            {items.length > 1 && (
                <>
                    <button
                        type="button"
                        onClick={() => scrollCarousel("left")}
                        className="flex absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 sm:w-10 sm:h-10 bg-white/85 dark:bg-black/65 backdrop-blur-sm hover:bg-white dark:hover:bg-black text-zinc-800 dark:text-zinc-200 rounded-full items-center justify-center shadow-lg transition-all sm:opacity-0 sm:group-hover:opacity-100 z-20 cursor-pointer"
                        aria-label="이전 첨부파일"
                    >
                        <ChevronLeft size={22} />
                    </button>
                    <button
                        type="button"
                        onClick={() => scrollCarousel("right")}
                        className="flex absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 sm:w-10 sm:h-10 bg-white/85 dark:bg-black/65 backdrop-blur-sm hover:bg-white dark:hover:bg-black text-zinc-800 dark:text-zinc-200 rounded-full items-center justify-center shadow-lg transition-all sm:opacity-0 sm:group-hover:opacity-100 z-20 cursor-pointer"
                        aria-label="다음 첨부파일"
                    >
                        <ChevronRight size={22} />
                    </button>
                </>
            )}
        </div>
    );
}
