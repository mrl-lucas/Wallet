// Wallet — tests de la refonte de l'onglet Épargne (mode global / positions, sous-totaux, en-tête, mise à jour).
// Lancer depuis le dossier du projet :  node tests/epargne_v2.test.js
// Le test « mêmes chiffres » rejoue une copie de la STRUCTURE des données réelles (types de comptes, positions
// saisies et automatiques, compte commun) : l'ancienne et la nouvelle façon de calculer doivent donner les mêmes totaux.
'use strict';
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const block = (a, b) => html.slice(html.indexOf(a), html.indexOf(b));
const parseSrc = html.slice(html.indexOf('    function parseAmount'), html.indexOf('    // ================== Mois et pourcentages'));
const T = new Function(parseSrc + block('// <projection>', '// </projection>') + block('// <holdings>', '// </holdings>')
  + '; return { valueAccount, accountState, savingsGroups, headerChange, monthPosition, monthGlobal, monthSummary, capGauge, accountFamily, trackingOf };')();

let failed = 0, passed = 0;
function eq(label, got, want, tol = 0.005) {
  const ok = typeof want === 'number' && typeof got === 'number' ? Math.abs(got - want) <= tol : got === want;
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${label} : ${typeof got === 'number' ? got.toFixed(2) : got}${ok ? '' : ` (attendu ${want})`}`);
}
const section = (t) => console.log(`\n— ${t}`);

// Copie de la structure : courant, Livret A, LDDS plein, PEA en positions (valeur Trade Republic),
// Crypto en prix automatique, PEE, et un compte « bourse » sans positions.
const BTC = 71965;
const accounts = [
  { id: 'cc', name: 'Compte courant', type: 'courant', balance: 900, monthly_contribution: 0, annual_rate: 0, cap: null },
  { id: 'la', name: 'Livret A', type: 'livret_a', balance: 14400, monthly_contribution: 200, annual_rate: 1.7, cap: 22950 },
  { id: 'ld', name: 'LDDS', type: 'ldds', balance: 12000, monthly_contribution: 0, annual_rate: 1.7, cap: 12000 },
  { id: 'pea', name: 'PEA', type: 'pea', balance: 2544.64, monthly_contribution: 0, annual_rate: 0, cap: 150000 },
  { id: 'cr', name: 'Crypto', type: 'crypto', balance: 3500, monthly_contribution: 0, annual_rate: 0, cap: null },
  { id: 'pee', name: 'PEE', type: 'pee', balance: 3200, monthly_contribution: 50, annual_rate: 4, cap: null },
  { id: 'tr', name: 'Trade Republic', type: 'bourse', balance: 1200, monthly_contribution: 0, annual_rate: 6, cap: null },
];
const holdings = [
  { id: 'etf', account_id: 'pea', asset_type: 'etf', price_mode: 'saisie', entry_mode: 'tr', manual_value: 2700, invested: 2531.73, monthly_contribution: 150 },
  { id: 'btc', account_id: 'cr', asset_type: 'crypto', price_mode: 'auto', symbol: 'bitcoin', quantity: 0.05, pru: 52000, invested: 2600, monthly_contribution: 50 },
];
const prices = { 'crypto:bitcoin': { eur: BTC } };
const valsOf = (accs) => {
  const vals = {};
  for (const a of accs) {
    const hs = holdings.filter((h) => h.account_id === a.id);
    if (hs.length && T.trackingOf(a, true) === 'positions') vals[a.id] = { ...T.valueAccount(hs, prices), holdings: hs };
  }
  return vals;
};
// Ancienne méthode (avant refonte) : solde remplacé par la valeur des positions quand elles sont toutes valorisées
const oldTotal = (accs) => {
  let t = 0;
  for (const a of accs) {
    const hs = holdings.filter((h) => h.account_id === a.id);
    const v = hs.length ? T.valueAccount(hs, prices) : null;
    t += v && v.complete ? v.value : a.balance;
  }
  return t;
};
const realAccounts = (accs, vals) => accs.map((a) => (vals[a.id] && vals[a.id].complete ? { ...a, balance: vals[a.id].value, stored_balance: a.balance } : a));

section('« Mêmes chiffres » : ancienne et nouvelle page');
const vals = valsOf(accounts);
const g = T.savingsGroups(realAccounts(accounts, vals), vals);
eq('total identique', g.total, oldTotal(accounts));
eq('total attendu', g.total, 900 + 14400 + 12000 + 2700 + 0.05 * BTC + 3200 + 1200);
eq('sous-total Disponible', g.groups[0].total, 900 + 14400 + 12000);
eq('sous-total Investi', g.groups[1].total, 2700 + 0.05 * BTC + 1200);
eq('sous-total Bloqué', g.groups[2].total, 3200);
eq('somme des sous-totaux = total', g.groups.reduce((s, x) => s + x.total, 0), g.total);
// Avant la migration (tracking vide) : mêmes chiffres qu'après (tracking rempli)
const migrated = accounts.map((a) => ({ ...a, tracking: holdings.some((h) => h.account_id === a.id) ? 'positions' : 'global' }));
const vals2 = valsOf(migrated);
eq('total après migration identique', T.savingsGroups(realAccounts(migrated, vals2), vals2).total, g.total);

section('Exemples');
eq('Livret A 14 400 € + 200 € (pré-rempli)', 14400 + accounts[1].monthly_contribution, 14600);
const pea = T.accountState(realAccounts(accounts, vals).find((a) => a.id === 'pea'), vals.pea);
eq('PEA en positions : valeur', pea.value, 2700);
eq('PEA en positions : gain €', pea.gain, 168.27);
eq('PEA en positions : gain %', pea.pct * 100, 6.65);
const peaGlobal = T.accountState({ id: 'pea', type: 'pea', balance: 2700, invested: 2531.73, tracking: 'global' }, undefined);
eq('PEA en global : même valeur', peaGlobal.value, pea.value);
eq('PEA en global : même gain €', peaGlobal.gain, pea.gain);
eq('PEA en global : même gain %', peaGlobal.pct * 100, pea.pct * 100);
const globalAccounts = realAccounts(migrated, vals2).map((a) => (a.id === 'pea' ? { ...a, tracking: 'global', balance: 2700, invested: 2531.73 } : a));
const valsG = { ...vals2 }; delete valsG.pea;
eq('PEA passé en global : même total', T.savingsGroups(globalAccounts, valsG).total, g.total);
const btc = T.accountState(realAccounts(accounts, vals).find((a) => a.id === 'cr'), vals.cr);
eq('Bitcoin automatique : valeur (0,05 × cours)', btc.value, 0.05 * BTC);
eq('Bitcoin automatique : gain €', btc.gain, 0.05 * BTC - 2600);
const unknown = T.accountState({ id: 'tr', type: 'bourse', balance: 1200, invested: null }, undefined);
eq('compte global sans investi : gain « à renseigner »', unknown.gain, null);
eq('Livret : pas de gain affiché', T.accountState(accounts[1], undefined).gain, null);
eq('familles : PEA → investi', T.accountFamily('pea'), 'investi');
eq('familles : PEE → bloqué', T.accountFamily('pee'), 'bloque');
eq('familles : livret → disponible', T.accountFamily('livret_a'), 'disponible');

section('En-tête et mise à jour');
const h = T.headerChange({ total: 50312, prevTotal: 50000, paid: 400 });
eq('variation', h.delta, 312);
eq('variation %', h.pct * 100, 0.624);
eq('dont versés', h.paid, 400);
eq('dont gains / pertes', h.gains, -88);
const mg = T.monthGlobal({ investedBefore: 2381.73, contribution: 150, value: 2700, gain: 168.27 });
eq('global : valeur + gain € → investi', mg.invested, 2531.73);
eq('global : versé déduit', mg.contribution, 150);
const mg2 = T.monthGlobal({ investedBefore: 2381.73, contribution: 150, value: 2700, gain: null });
eq('global sans gain saisi : investi + versement', mg2.invested, 2531.73);
const mg3 = T.monthGlobal({ investedBefore: null, contribution: 150, value: 1200, gain: null });
eq('global investi inconnu, pas de gain : reste à renseigner', mg3.invested, null);
const mg4 = T.monthGlobal({ investedBefore: null, contribution: 150, value: 1200, gain: 80 });
eq('global 1re saisie du gain : investi', mg4.invested, 1120);
eq('global 1re saisie : rien de « versé »', mg4.contribution, 0);
eq('LDDS plein (jauge)', T.capGauge({ balance: 12000, monthly: 0, rate: 1.7, cap: 12000 }).full, true);

console.log(`\n${passed} réussi(s), ${failed} échec(s).`);
process.exit(failed ? 1 : 0);
