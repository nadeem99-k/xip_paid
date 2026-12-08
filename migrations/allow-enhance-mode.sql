-- Allow 'enhance' (HD Color & Clear) mode in public.generations
ALTER TABLE public.generations
DROP CONSTRAINT IF EXISTS generations_mode_check;

ALTER TABLE public.generations
ADD CONSTRAINT generations_mode_check
CHECK (mode IN ('bikini', 'nude', 'remover', 'faceswap', 'enhance'));
