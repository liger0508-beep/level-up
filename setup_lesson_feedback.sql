-- 감독 지시 · 코치 피드백 · 2주 정기 점검 코멘트 테이블
CREATE TABLE IF NOT EXISTS public.lesson_feedback_comments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  athlete_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  analysis_id UUID REFERENCES public.records(id) ON DELETE SET NULL,
  author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_role TEXT NOT NULL DEFAULT 'coach' CHECK (author_role IN ('coach', 'trainer', 'director')),
  feedback_type TEXT NOT NULL DEFAULT 'comment' CHECK (feedback_type IN ('comment', 'periodic_check')),
  content TEXT NOT NULL DEFAULT '',
  media JSONB NOT NULL DEFAULT '[]'::jsonb,
  periodic_answers JSONB,
  is_read_by_director BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lesson_feedback_athlete_created
  ON public.lesson_feedback_comments(athlete_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lesson_feedback_analysis
  ON public.lesson_feedback_comments(analysis_id);

CREATE INDEX IF NOT EXISTS idx_lesson_feedback_unread
  ON public.lesson_feedback_comments(is_read_by_director, created_at DESC);

ALTER TABLE public.lesson_feedback_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can view lesson feedback comments" ON public.lesson_feedback_comments;
CREATE POLICY "Staff can view lesson feedback comments"
  ON public.lesson_feedback_comments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid()
      AND role NOT IN ('athlete', 'parent')
    )
  );

DROP POLICY IF EXISTS "Staff can insert lesson feedback comments" ON public.lesson_feedback_comments;
CREATE POLICY "Staff can insert lesson feedback comments"
  ON public.lesson_feedback_comments
  FOR INSERT
  WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid()
      AND role NOT IN ('athlete', 'parent')
    )
  );

DROP POLICY IF EXISTS "Authors or admins can update lesson feedback comments" ON public.lesson_feedback_comments;
CREATE POLICY "Authors or admins can update lesson feedback comments"
  ON public.lesson_feedback_comments
  FOR UPDATE
  USING (
    auth.uid() = author_id
    OR EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid()
      AND role IN ('admin', 'head_coach', 'headquarter', 'super_admin', 'superadmin')
    )
  );

DROP POLICY IF EXISTS "Authors or admins can delete lesson feedback comments" ON public.lesson_feedback_comments;
CREATE POLICY "Authors or admins can delete lesson feedback comments"
  ON public.lesson_feedback_comments
  FOR DELETE
  USING (
    auth.uid() = author_id
    OR EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid()
      AND role IN ('admin', 'head_coach', 'headquarter', 'super_admin', 'superadmin')
    )
  );
