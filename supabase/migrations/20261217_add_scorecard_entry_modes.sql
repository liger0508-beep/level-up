-- Add entry_mode to scorecards ('simple' | 'standard' | 'advanced')
ALTER TABLE public.scorecards
ADD COLUMN IF NOT EXISTS entry_mode text NOT NULL DEFAULT 'standard';

-- Add simple-mode hole stats to scorecard_holes
ALTER TABLE public.scorecard_holes
ADD COLUMN IF NOT EXISTS fairway_hit boolean,
ADD COLUMN IF NOT EXISTS gir_hit boolean,
ADD COLUMN IF NOT EXISTS putts integer;

-- Add advanced-mode shot direction to scorecard_shots
ALTER TABLE public.scorecard_shots
ADD COLUMN IF NOT EXISTS direction text;
