-- Bucket foto surat pengantar barang (public read, upload terbatas via policy di bawah).
-- Jalankan sekali di Supabase: Dashboard > SQL Editor, atau:
--   npx prisma db execute --file scripts/setup-storage.sql --schema prisma/schema.prisma
insert into storage.buckets (id, name, public)
values ('goods-receipts', 'goods-receipts', true)
on conflict (id) do update set public = true;

do $$
begin
  create policy "goods-receipts public read"
    on storage.objects for select
    to public
    using (bucket_id = 'goods-receipts');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create policy "goods-receipts anon insert"
    on storage.objects for insert
    to anon
    with check (bucket_id = 'goods-receipts');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create policy "goods-receipts authenticated insert"
    on storage.objects for insert
    to authenticated
    with check (bucket_id = 'goods-receipts');
exception
  when duplicate_object then null;
end $$;

-- Bucket foto produk katalog (public read disengaja: foto katalog bukan
-- dokumen sensitif; upload terbatas via policy di bawah).
insert into storage.buckets (id, name, public)
values ('item-photos', 'item-photos', true)
on conflict (id) do update set public = true;

do $$
begin
  create policy "item-photos public read"
    on storage.objects for select
    to public
    using (bucket_id = 'item-photos');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create policy "item-photos anon insert"
    on storage.objects for insert
    to anon
    with check (bucket_id = 'item-photos');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create policy "item-photos authenticated insert"
    on storage.objects for insert
    to authenticated
    with check (bucket_id = 'item-photos');
exception
  when duplicate_object then null;
end $$;
