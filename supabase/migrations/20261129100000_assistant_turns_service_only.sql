-- Site assistant, stage 1b1: only the assistant Edge Function writes the turn log (with the
-- secret key). Signed-in users keep read access to their own rows. Counts and cost cannot be
-- negative.

drop policy assistant_turns_insert on public.assistant_turns;
revoke insert on public.assistant_turns from authenticated;

alter table public.assistant_turns
  add constraint assistant_turns_input_tokens_nonneg check (input_tokens >= 0),
  add constraint assistant_turns_cached_tokens_nonneg check (cached_input_tokens >= 0),
  add constraint assistant_turns_output_tokens_nonneg check (output_tokens >= 0),
  add constraint assistant_turns_cost_nonneg check (cost_usd >= 0);
