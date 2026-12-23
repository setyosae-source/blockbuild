do $fix$
declare src text; old_part text := 'array[''status'',''payment_note'',''paid_at'',''updated_at'',''total'']'; new_part text := 'array[''status'',''payment_note'',''paid_at'',''updated_at'',''total'',''quote_no'']';
begin
 select pg_get_functiondef('public.gl_quote_guard()'::regprocedure) into src;
 if (length(src)-length(replace(src,old_part,'')))/length(old_part) <> 2 then raise exception 'Unexpected guard definition, no change made'; end if;
 execute replace(src,old_part,new_part);
end $fix$;