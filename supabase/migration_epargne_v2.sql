-- =====================================================================
-- Wallet — migration « Épargne v2 : compte global ou suivi par positions »
-- À exécuter dans Supabase > SQL Editor AVANT de publier la nouvelle version d'index.html.
-- Uniquement additive : deux colonnes ajoutées à ep_accounts, aucune donnée supprimée ou modifiée
-- hormis le remplissage initial de « tracking ». Relançable sans erreur. Règles d'accès (RLS) inchangées.
--
-- invested : montant investi d'un compte suivi « en global » (gain = valeur − investi).
--            Vide tant qu'il n'est pas connu : l'app affiche alors « gain : à renseigner ».
-- tracking : 'positions' (valeur = somme des positions) ou 'global' (une valeur pour le compte).
--            Rempli une fois : 'positions' si le compte a déjà des positions, sinon 'global'.
--            Passer de positions à global ne supprime rien : les positions sont gardées, masquées.
-- =====================================================================

alter table public.ep_accounts
  add column if not exists invested numeric(14,2),
  add column if not exists tracking text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ep_accounts_tracking_check'
                   and conrelid = 'public.ep_accounts'::regclass) then
    alter table public.ep_accounts add constraint ep_accounts_tracking_check
      check (tracking is null or tracking in ('global', 'positions'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ep_accounts_invested_limit'
                   and conrelid = 'public.ep_accounts'::regclass) then
    alter table public.ep_accounts add constraint ep_accounts_invested_limit
      check (invested is null or abs(invested) <= 1e9);
  end if;
end $$;

-- Remplissage initial (seulement les comptes pas encore renseignés : relançable sans effet)
update public.ep_accounts a
   set tracking = case when exists (select 1 from public.ep_holdings h where h.account_id = a.id)
                       then 'positions' else 'global' end
 where a.tracking is null;
