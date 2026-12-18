-- =====================================================================
-- Sistema de Precificação para Padaria — esquema PostgreSQL (Supabase)
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- Cada usuário (login) enxerga apenas os próprios dados (Row Level Security).
-- Valores monetários usam numeric(18,6) / numeric(20,10): precisão > 4 casas.
-- =====================================================================

create table if not exists categories (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  multiplier numeric(10,4) not null check (multiplier > 0),
  position int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists ingredients (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category text not null default '',
  supplier text not null default '',
  package_type text not null default '',
  package_count numeric(14,4) not null check (package_count > 0),
  package_content numeric(14,4) not null check (package_content > 0),
  purchase_unit text not null check (purchase_unit in ('kg','g','mg','L','ml','un','dz')),
  purchase_price numeric(18,6) not null check (purchase_price >= 0),
  equivalence jsonb,            -- ex.: {"baseQty":1,"altUnit":"g","altQty":50}
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Histórico de compras / preços de cada ingrediente
create table if not exists ingredient_price_history (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  date timestamptz not null default now(),
  old_price numeric(18,6),
  new_price numeric(18,6) not null,
  old_cost_per_base numeric(20,10),
  new_cost_per_base numeric(20,10) not null,
  purchase_desc text not null default ''
);

create table if not exists resale_products (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category_id uuid not null references categories(id),
  supplier text not null default '',
  package_price numeric(18,6) not null check (package_price >= 0),
  units_per_package numeric(14,4) not null check (units_per_package > 0),
  custom_multiplier numeric(10,4) check (custom_multiplier is null or custom_multiplier > 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists recipes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  category_id uuid not null references categories(id),
  custom_multiplier numeric(10,4) check (custom_multiplier is null or custom_multiplier > 0),
  yield_qty numeric(14,4) not null check (yield_qty > 0),
  yield_unit text not null default 'unidades',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ingredientes vinculados às receitas: guarda a REFERÊNCIA ao ingrediente, nunca o preço.
create table if not exists recipe_items (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipe_id uuid not null references recipes(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete restrict,
  quantity numeric(14,4) not null check (quantity > 0),
  unit text not null check (unit in ('kg','g','mg','L','ml','un','dz')),
  position int not null default 0
);

-- Histórico de custos e preços de venda dos produtos
create table if not exists cost_history (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_kind text not null check (product_kind in ('revenda','receita')),
  product_id uuid not null,
  product_name text not null,
  date timestamptz not null default now(),
  old_unit_cost numeric(20,10) not null,
  new_unit_cost numeric(20,10) not null,
  old_sale_price numeric(20,10) not null,
  new_sale_price numeric(20,10) not null,
  reason text not null default ''
);

create table if not exists settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  admin_pin text not null default ''
);

create index if not exists recipe_items_recipe_idx on recipe_items(recipe_id);
create index if not exists recipe_items_ingredient_idx on recipe_items(ingredient_id);
create index if not exists price_hist_ing_idx on ingredient_price_history(ingredient_id, date desc);
create index if not exists cost_hist_prod_idx on cost_history(product_id, date desc);

-- Row Level Security: cada usuário só acessa as próprias linhas
do $$
declare t text;
begin
  foreach t in array array['categories','ingredients','ingredient_price_history','resale_products',
                           'recipes','recipe_items','cost_history','settings']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "dono" on %I', t);
    execute format('create policy "dono" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Permissões da API (o login decide o acesso; o RLS acima limita cada um aos próprios dados)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on categories, ingredients, ingredient_price_history, resale_products,
  recipes, recipe_items, cost_history, settings to authenticated;
-- Usado só para o app testar a conexão; sem login o RLS não devolve nenhuma linha.
grant select on categories to anon;

-- Visão útil para relatórios no próprio Supabase: custo atual por grama/ml/unidade de cada ingrediente
create or replace view ingredient_costs with (security_invoker = on) as
select i.id, i.user_id, i.name, i.purchase_price,
       i.package_count * i.package_content *
         case i.purchase_unit when 'kg' then 1000 when 'L' then 1000 when 'mg' then 0.001 when 'dz' then 12 else 1 end
         as total_base_qty,
       i.purchase_price / nullif(i.package_count * i.package_content *
         case i.purchase_unit when 'kg' then 1000 when 'L' then 1000 when 'mg' then 0.001 when 'dz' then 12 else 1 end, 0)
         as cost_per_base
from ingredients i;
grant select on ingredient_costs to authenticated;
