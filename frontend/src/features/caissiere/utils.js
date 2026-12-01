export const aujourdhuiStr = new Date().toISOString().slice(0, 10);
export const moisActuelStr = new Date().toISOString().slice(0, 7);

export function calculerRepartitionSiat(montantTotal) {
  const montant = parseFloat(montantTotal);
  if (isNaN(montant) || montant <= 0) {
    return { partEntreprise: 0, partClient: 0 };
  }
  const partEntreprise = Math.min(montant * 0.5, 1000);
  const partClient = montant - partEntreprise;
  return { partEntreprise, partClient };
}

export function libelleStatutBiometrique(statut) {
  return {
    enrolling: '⏳ En attente du capteur',
    validated: '✔ Empreinte validée',
    failed: '✖ Échec biométrique',
    cancelled: 'Annulée',
  }[statut] || '';
}

export function imprimerBonPdf(bon, caissiereNom = bon.caissiereNom || '') {
  const fenetre = window.open('', '_blank', 'width=450,height=650');
  if (!fenetre) return;
  const libelleBiometrie =
    bon.fingerStatus === 'validated'
      ? '✔ VALIDÉ PAR EMPREINTE DIGITALE'
      : `STATUT BIOMÉTRIQUE : ${bon.fingerStatus || 'en attente'}`;
  fenetre.document.write(`
    <html>
      <head>
        <title>Bon de Commande #${bon.numBon} - SmartCaisse SIAT</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 24px; color: #111; }
          .header { text-align: center; border-bottom: 2px dashed #333; padding-bottom: 12px; margin-bottom: 16px; }
          .row { display: flex; justify-content: space-between; margin: 8px 0; font-size: 14px; }
          .total { border-top: 2px solid #111; border-bottom: 2px solid #111; padding: 10px 0; font-weight: bold; font-size: 16px; margin-top: 12px; }
          .badge { margin-top: 20px; padding: 10px; background: #ecfdf5; border: 1px solid #10b981; color: #065f46; text-align: center; font-size: 12px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="header">
          <h2 style="margin:0;">SMARTCAISSE - SIAT</h2>
          <p style="margin:4px 0; font-size:12px;">Reçu Officiel de Restauration</p>
          <p style="margin:4px 0; font-weight:bold;">BON DE COMMANDE N° ${bon.numBon}</p>
        </div>
        <div class="row"><span>Date & Heure :</span><strong>${bon.date}</strong></div>
        <div class="row"><span>Caissière :</span><strong>${caissiereNom}</strong></div>
        <hr style="border:none; border-top:1px dashed #ccc; margin:12px 0;" />
        <div class="row"><span>Bénéficiaire :</span><strong>${bon.client.nom}</strong></div>
        <div class="row"><span>Matricule :</span><strong>${bon.client.matricule}</strong></div>
        <div class="row"><span>Statut / Service :</span><strong>${bon.client.statut} (${bon.client.service})</strong></div>
        <div class="row total"><span>MONTANT TOTAL :</span><span>${bon.prixTotal.toLocaleString()} FCFA</span></div>
        <div class="row"><span>Part Subventionnée (SIAT) :</span><strong>${bon.partEntreprise.toLocaleString()} FCFA</strong></div>
        <div class="row"><span>Part Payée par le Client :</span><strong>${bon.partClient.toLocaleString()} FCFA</strong></div>
        <div class="badge">${libelleBiometrie}</div>
        <script>window.onload = function() { window.print(); }</script>
      </body>
    </html>
  `);
  fenetre.document.close();
}

function nettoyerCsv(valeur) {
  return `"${String(valeur ?? '').replace(/"/g, '""')}"`;
}

export function telechargerTableauExcel(lignes, totaux, periode) {
  const entetes = [
    'Matricule',
    'Nom du Travailleur',
    'Statut',
    'Service',
    'Nb Bons',
    'Total Consomme (FCFA)',
    'Part Client (FCFA)',
    'Subvention SIAT (FCFA)',
  ];
  const corps = lignes.map((ligne) =>
    [
      ligne.matricule,
      ligne.nom,
      ligne.statut,
      ligne.service,
      ligne.nbBons,
      ligne.total,
      ligne.client,
      ligne.siat,
    ].map(nettoyerCsv)
  );
  const ligneTotal = [
    `TOTAL GENERAL (${periode === 'jour' ? 'JOURNEE' : 'MOIS'})`,
    '',
    '',
    '',
    totaux.nbBons,
    totaux.ventes,
    totaux.client,
    totaux.siat,
  ].map(nettoyerCsv);
  const contenuCsv =
    '\uFEFF' + [entetes.map(nettoyerCsv), ...corps, ligneTotal].map((row) => row.join(';')).join('\n');
  const url = URL.createObjectURL(new Blob([contenuCsv], { type: 'text/csv;charset=utf-8;' }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = `Tableau_Financier_SIAT_${periode === 'jour' ? aujourdhuiStr : moisActuelStr}.csv`;
  lien.click();
  URL.revokeObjectURL(url);
}

export function imprimerTableauTable(lignes, totaux, periode) {
  const corps = lignes
    .map(
      (ligne) => `
        <tr>
          <td>${ligne.matricule}</td>
          <td>${ligne.nom}</td>
          <td>${ligne.statut} • ${ligne.service}</td>
          <td>${ligne.nbBons}</td>
          <td>${ligne.total.toLocaleString()} FCFA</td>
          <td>${ligne.client.toLocaleString()} FCFA</td>
          <td>${ligne.siat.toLocaleString()} FCFA</td>
        </tr>`
    )
    .join('');
  const periodeLibelle = periode === 'jour' ? 'JOURNÉE' : 'MOIS';
  const fenetre = window.open('', '_blank', 'width=900,height=650');
  if (!fenetre) return;
  fenetre.document.write(`
    <html>
      <head>
        <title>Tableau_Financier_SIAT_${periode === 'jour' ? aujourdhuiStr : moisActuelStr}</title>
        <style>
          @page { margin: 16mm; }
          body { font-family: Arial, sans-serif; padding: 0; color: #0f172a; margin: 0; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; }
          th { background-color: #f1f5f9; padding: 10px 8px; border: 1px solid #cbd5e1; text-align: left; }
          td { padding: 10px 8px; border: 1px solid #cbd5e1; }
          tfoot td { background-color: #e2e8f0; font-weight: bold; padding: 10px 8px; border: 1px solid #94a3b8; }
        </style>
      </head>
      <body>
        <table>
          <thead>
            <tr>
              <th>Matricule</th>
              <th>Nom du Travailleur</th>
              <th>Statut / Service</th>
              <th>Nb Bons</th>
              <th>Total Consommé</th>
              <th>Part Client</th>
              <th>Subvention SIAT</th>
            </tr>
          </thead>
          <tbody>
            ${corps || '<tr><td colspan="7" style="text-align:center;">Aucune donnée</td></tr>'}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3">TOTAL GÉNÉRAL (${periodeLibelle})</td>
              <td>${totaux.nbBons}</td>
              <td>${totaux.ventes.toLocaleString()} FCFA</td>
              <td>${totaux.client.toLocaleString()} FCFA</td>
              <td>${totaux.siat.toLocaleString()} FCFA</td>
            </tr>
          </tfoot>
        </table>
        <script>window.onload = function() { window.print(); }</script>
      </body>
    </html>
  `);
  fenetre.document.close();
}
