CREATE TABLE IF NOT EXISTS public.camp_checkins (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    name text NOT NULL,
    phone text NOT NULL DEFAULT '',
    viewed_at timestamptz,
    signed_at timestamptz,
    age_type text,
    updated_at timestamptz DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS camp_checkins_name_phone_idx ON public.camp_checkins (name, phone);
