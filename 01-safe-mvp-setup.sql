/*
 Gurisha Online MVP — additive, re-runnable setup.
 This script does NOT drop tables, columns, rows, functions or policies.
 It expects the existing core tables created earlier:
 shops, products, orders, order_items, payments.
 It adds one small private token table, storage buckets, narrowly-scoped policies,
 and Gurisha-specific RPC functions. Run in Supabase SQL Editor.
*/

begin;

-- Fail early rather than silently changing an incompatible existing schema.
do $$
declare missing text[] := array[]::text[];
begin
  if to_regclass('public.shops') is null then missing := array_append(missing,'public.shops'); end if;
  if to_regclass('public.products') is null then missing := array_append(missing,'public.products'); end if;
  if to_regclass('public.orders') is null then missing := array_append(missing,'public.orders'); end if;
  if to_regclass('public.order_items') is null then missing := array_append(missing,'public.order_items'); end if;
  if to_regclass('public.payments') is null then missing := array_append(missing,'public.payments'); end if;
  if cardinality(missing) > 0 then
    raise exception 'Gurisha setup stopped: missing required existing tables: %', array_to_string(missing, ', ');
  end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='product_name')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='price')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='shop_id')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='shops' and column_name='slug')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='shops' and column_name='owner_id') then
    raise exception 'Gurisha setup stopped: existing shops/products columns differ from the expected schema. Do not run further until schema is reviewed.';
  end if;
end $$;

-- Private, unguessable customer access tokens for payment-proof submission.
create table if not exists public.gurisha_order_access (
  order_id uuid primary key references public.orders(id) on delete cascade,
  access_token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.gurisha_order_access enable row level security;

-- Storage: product photos are public; payment receipts are private.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs','payment-proofs',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

-- Public visitors can view only published shops and active products.
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='shops' and policyname='Gurisha public published shops') then
    create policy "Gurisha public published shops" on public.shops for select to anon, authenticated using (is_published = true);
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='products' and policyname='Gurisha public active products') then
    create policy "Gurisha public active products" on public.products for select to anon, authenticated using (is_active = true and exists (select 1 from public.shops s where s.id=products.shop_id and s.is_published=true));
  end if;
end $$;

-- Security-definer helper lets the storage INSERT policy validate the private order token
-- without granting customers direct SELECT access to the token table.
create or replace function public.gurisha_can_upload_payment_proof(p_object_name text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from public.gurisha_order_access a
    where a.order_id::text=split_part(p_object_name,'/',1)
      and a.access_token::text=split_part(p_object_name,'/',2))
$$;
revoke all on function public.gurisha_can_upload_payment_proof(text) from public;
grant execute on function public.gurisha_can_upload_payment_proof(text) to anon,authenticated;

-- Product-image read is public. Only an authenticated owner can upload/change images
-- inside the folder named with their shop UUID.
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Gurisha public product image read') then
    create policy "Gurisha public product image read" on storage.objects for select to anon, authenticated using (bucket_id='product-images');
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Gurisha seller product image insert') then
    create policy "Gurisha seller product image insert" on storage.objects for insert to authenticated with check (bucket_id='product-images' and exists(select 1 from public.shops s where s.id::text=(storage.foldername(name))[1] and s.owner_id=auth.uid()));
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Gurisha seller product image update') then
    create policy "Gurisha seller product image update" on storage.objects for update to authenticated using (bucket_id='product-images' and exists(select 1 from public.shops s where s.id::text=(storage.foldername(name))[1] and s.owner_id=auth.uid())) with check (bucket_id='product-images' and exists(select 1 from public.shops s where s.id::text=(storage.foldername(name))[1] and s.owner_id=auth.uid()));
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Gurisha seller product image delete') then
    create policy "Gurisha seller product image delete" on storage.objects for delete to authenticated using (bucket_id='product-images' and exists(select 1 from public.shops s where s.id::text=(storage.foldername(name))[1] and s.owner_id=auth.uid()));
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Gurisha customer payment proof upload') then
    create policy "Gurisha customer payment proof upload" on storage.objects for insert to anon, authenticated with check (
      bucket_id='payment-proofs' and public.gurisha_can_upload_payment_proof(name)
    );
  end if;
  if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Gurisha seller payment proof read') then
    create policy "Gurisha seller payment proof read" on storage.objects for select to authenticated using (
      bucket_id='payment-proofs' and exists(
        select 1 from public.orders o join public.shops s on s.id=o.shop_id
        where o.id::text=split_part(name,'/',1) and s.owner_id=auth.uid()
      )
    );
  end if;
end $$;

-- Public order creation is server-side: prices are re-read from the database,
-- stock is checked/decremented, and the customer receives a UUID access token.
create or replace function public.gurisha_place_order(
  p_shop_slug text,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_delivery_address text,
  p_customer_notes text,
  p_items jsonb
) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_shop public.shops%rowtype;
  v_product public.products%rowtype;
  v_item jsonb;
  v_qty integer;
  v_subtotal numeric(14,2) := 0;
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_token uuid := gen_random_uuid();
begin
  if coalesce(trim(p_customer_name),'')='' or coalesce(trim(p_customer_phone),'')='' or coalesce(trim(p_delivery_address),'')='' then
    raise exception 'Name, phone number and delivery address are required.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Please add at least one product.'; end if;
  select * into v_shop from public.shops where slug=p_shop_slug and is_published=true limit 1;
  if not found then raise exception 'This shop is not available.'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := greatest(1,coalesce((v_item->>'quantity')::integer,1));
    select * into v_product from public.products where id=(v_item->>'product_id')::uuid and shop_id=v_shop.id and is_active=true for update;
    if not found then raise exception 'One of the products is no longer available.'; end if;
    if coalesce(v_product.stock_quantity,0) < v_qty then raise exception 'Insufficient stock for %.', v_product.product_name; end if;
    v_subtotal := v_subtotal + (v_product.price * v_qty);
  end loop;
  v_order_number := 'GO-' || to_char(now(),'YYYYMMDD') || '-' || upper(substr(replace(v_order_id::text,'-',''),1,6));
  insert into public.orders(id,shop_id,order_number,customer_name,customer_phone,customer_email,delivery_address,customer_notes,subtotal,delivery_fee,total_amount,status)
  values(v_order_id,v_shop.id,v_order_number,trim(p_customer_name),trim(p_customer_phone),nullif(trim(coalesce(p_customer_email,'')),''),trim(p_delivery_address),nullif(trim(coalesce(p_customer_notes,'')),''),v_subtotal,0,v_subtotal,'pending');
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := greatest(1,coalesce((v_item->>'quantity')::integer,1));
    select * into v_product from public.products where id=(v_item->>'product_id')::uuid and shop_id=v_shop.id and is_active=true for update;
    insert into public.order_items(order_id,product_id,product_name,quantity,unit_price,line_total)
    values(v_order_id,v_product.id,v_product.product_name,v_qty,v_product.price,v_product.price*v_qty);
    update public.products set stock_quantity=stock_quantity-v_qty, updated_at=now() where id=v_product.id;
  end loop;
  insert into public.gurisha_order_access(order_id,access_token) values(v_order_id,v_token);
  return jsonb_build_object('order_id',v_order_id,'order_number',v_order_number,'access_token',v_token,'total_amount',v_subtotal,'currency',coalesce(v_shop.currency,'RWF'));
end $$;

-- Customers can submit a receipt only when they possess the order's random token.
create or replace function public.gurisha_submit_payment_proof(
  p_order_id uuid,
  p_access_token uuid,
  p_payment_method text,
  p_amount numeric,
  p_transaction_reference text,
  p_proof_path text
) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_payment_id uuid := gen_random_uuid();
begin
  if not exists(select 1 from public.gurisha_order_access a where a.order_id=p_order_id and a.access_token=p_access_token) then
    raise exception 'Invalid or expired order link.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount paid.'; end if;
  if split_part(p_proof_path,'/',1) <> p_order_id::text or split_part(p_proof_path,'/',2) <> p_access_token::text then
    raise exception 'Payment proof path does not match this order.';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='payment-proofs' and name=p_proof_path) then
    raise exception 'Payment receipt upload was not found.';
  end if;
  insert into public.payments(id,order_id,payment_method,amount,transaction_reference,proof_url,status)
  values(v_payment_id,p_order_id,trim(p_payment_method),p_amount,nullif(trim(coalesce(p_transaction_reference,'')),''),p_proof_path,'pending');
  return v_payment_id;
end $$;

revoke all on function public.gurisha_place_order(text,text,text,text,text,text,jsonb) from public;
grant execute on function public.gurisha_place_order(text,text,text,text,text,text,jsonb) to anon,authenticated;
revoke all on function public.gurisha_submit_payment_proof(uuid,uuid,text,numeric,text,text) from public;
grant execute on function public.gurisha_submit_payment_proof(uuid,uuid,text,numeric,text,text) to anon,authenticated;

commit;

-- Post-run read-only verification. Expected: both buckets and both RPCs exist.
select 'gurisha_order_access' as object_name, to_regclass('public.gurisha_order_access') is not null as exists
union all select 'gurisha_place_order', to_regprocedure('public.gurisha_place_order(text,text,text,text,text,text,jsonb)') is not null
union all select 'gurisha_submit_payment_proof', to_regprocedure('public.gurisha_submit_payment_proof(uuid,uuid,text,numeric,text,text)') is not null;
