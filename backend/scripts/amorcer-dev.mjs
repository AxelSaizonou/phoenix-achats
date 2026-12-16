// Amorçage de la base de DÉVELOPPEMENT : comptes de démonstration aux noms inventés (adresses fictives en .example).
// Rejouable : ne crée que ce qui manque, ne supprime rien, ne modifie aucune structure.
// Passe par le compte de l'API (membre de phoenix_api) et respecte les déclencheurs :
//  1. installation (aucun compte) : organisation Bômi puis premier compte ADM, sans utilisateur connecté ;
//  2. ensuite, chaque écriture est faite au nom de l'ADM (phoenix.utilisateur_id posé dans la transaction).
// Usage : npm run amorcer -w backend
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ici = dirname(fileURLToPath(import.meta.url));
const env = resolve(ici, '../../.env');
if (existsSync(env)) process.loadEnvFile(env);
if (process.env.PHOENIX_ENV !== 'DEV' || process.env.NODE_ENV === 'production') {
  console.error('Refusé : amorçage réservé au développement (PHOENIX_ENV=DEV).');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, application_name: 'phoenix-amorcage-dev' });
await client.connect();

async function enTantQue(uid, travail) {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('phoenix.utilisateur_id', $1, true)", [uid ? String(uid) : '']);
    const r = await travail();
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  }
}
const un = async (sql, p) => (await client.query(sql, p)).rows[0];

// 1. Installation
const nb = Number((await un('SELECT count(*) AS n FROM phoenix.utilisateur')).n);
if (nb === 0) {
  await enTantQue(null, async () => {
    let bomi = await un(`SELECT organisation_id FROM phoenix.organisation WHERE type_organisation = 'BOMI'`);
    bomi ??= await un(`INSERT INTO phoenix.organisation (nom, type_organisation, pays) VALUES ('Bômi Industrie', 'BOMI', 'BE') RETURNING organisation_id`);
    await client.query(
      `INSERT INTO phoenix.utilisateur (organisation_id, email, nom, prenom, role_defaut, mfa_active)
       VALUES ($1, 'frank.mertens@bomi-industrie.example', 'Mertens', 'Frank', 'ADM', true)`,
      [bomi.organisation_id],
    );
  });
  console.log('Installation : organisation Bômi Industrie et premier compte ADM créés.');
}

const adm = await un(`SELECT utilisateur_id FROM phoenix.utilisateur WHERE role_defaut = 'ADM' AND actif ORDER BY utilisateur_id LIMIT 1`);
if (!adm) throw new Error('Aucun compte ADM actif : amorçage impossible.');
const bomi = await un(`SELECT organisation_id FROM phoenix.organisation WHERE type_organisation = 'BOMI' ORDER BY organisation_id LIMIT 1`);

// 2. Comptes internes fictifs, créés par l'ADM
const comptes = [
  // 5 PM : Delphine Lambert reste sans projet
  ['marie.jansen@bomi-industrie.example', 'Jansen', 'Marie', 'PM'],
  ['bart.buyse@bomi-industrie.example', 'Buyse', 'Bart', 'PM'],
  ['sophie.renard@bomi-industrie.example', 'Renard', 'Sophie', 'PM'],
  ['aline.noel@bomi-industrie.example', 'Noël', 'Aline', 'PM'],
  ['delphine.lambert@bomi-industrie.example', 'Lambert', 'Delphine', 'PM'],
  // 5 ingénieurs : Thomas Servais reste sans projet
  ['marc.gerin@bomi-industrie.example', 'Gérin', 'Marc', 'ING'],
  ['nicolas.hermans@bomi-industrie.example', 'Hermans', 'Nicolas', 'ING'],
  ['lucas.thiry@bomi-industrie.example', 'Thiry', 'Lucas', 'ING'],
  ['dries.claessens@bomi-industrie.example', 'Claessens', 'Dries', 'ING'],
  ['thomas.servais@bomi-industrie.example', 'Servais', 'Thomas', 'ING'],
  // 5 SAV : Antoine Dubois reste sans projet
  ['karim.haddad@bomi-industrie.example', 'Haddad', 'Karim', 'SAV'],
  ['olivier.toussaint@bomi-industrie.example', 'Toussaint', 'Olivier', 'SAV'],
  ['sarah.kinet@bomi-industrie.example', 'Kinet', 'Sarah', 'SAV'],
  ['nadia.adam@bomi-industrie.example', 'Adam', 'Nadia', 'SAV'],
  ['antoine.dubois@bomi-industrie.example', 'Dubois', 'Antoine', 'SAV'],
];
const organisations = [
  // Client fictif (14/11) : aucun lien avec une entreprise réelle
  ['Hydrovia Énergie (fictif)', 'CLIENT', 'BE'],
  ['Calderis Chimie (fictif)', 'CLIENT', 'NL'],
  ['Port de Vellmar (fictif)', 'CLIENT', 'FR'],
  // Fournisseurs fictifs (14/11) : noms inventés, sans lien avec une entreprise réelle connue
  ['Nordwind Moteurs', 'FOURNISSEUR', 'DE'],
  ['Elmotec Industrie', 'FOURNISSEUR', 'CH'],
  ['Voltara Drives', 'FOURNISSEUR', 'BR'],
  ['Atlas Rotors', 'FOURNISSEUR', 'BE'],
  ['Kestrel Pompes', 'FOURNISSEUR', 'FR'],
  // Projet complet du 24/11 (tour de refroidissement d'une raffinerie côtière) : client et fournisseurs inventés
  ['Marsa Refining (fictif)', 'CLIENT', 'OM'],
  ['Boreal Aero', 'FOURNISSEUR', 'NL'],
  ['Skyfan Axial', 'FOURNISSEUR', 'IT'],
  ['Gearwell Transmissions', 'FOURNISSEUR', 'DE'],
  ['Fjord Instruments', 'FOURNISSEUR', 'NO'],
  ['Lumen Mesure', 'FOURNISSEUR', 'BE'],
  ['Corvane Valves', 'FOURNISSEUR', 'IT'],
];
await enTantQue(adm.utilisateur_id, async () => {
  for (const [email, nom, prenom, role] of comptes) {
    const r = await client.query(
      `INSERT INTO phoenix.utilisateur (organisation_id, email, nom, prenom, role_defaut, mfa_active)
       SELECT $1, $2, $3, $4, $5, true WHERE NOT EXISTS (SELECT 1 FROM phoenix.utilisateur WHERE lower(email) = lower($2))`,
      [bomi.organisation_id, email, nom, prenom, role],
    );
    if (r.rowCount) console.log(`Compte ${role} créé : ${prenom} ${nom}`);
  }
  for (const [nom, type, pays] of organisations) {
    const r = await client.query(
      `INSERT INTO phoenix.organisation (nom, type_organisation, pays) SELECT $1, $2, $3
        WHERE NOT EXISTS (SELECT 1 FROM phoenix.organisation WHERE nom = $1 AND type_organisation = $2)`,
      [nom, type, pays],
    );
    if (r.rowCount) console.log(`Organisation créée : ${nom} (${type})`);
  }
  // Compte fournisseur de démonstration (développement seulement) : en production, un compte
  // fournisseur naît d'une invitation (E-08). Il sert aux tests qui ont besoin d'un jeton FOU
  // sans dérouler tout le parcours (espaces.test.mjs, TACHES C20).
  const fournisseurs = [
    ['Nordwind Moteurs', 'renate.hofmann@nordwind-moteurs.example', 'Hofmann', 'Renate'],
    ['Nordwind Moteurs', 'erik.schreiber@nordwind-moteurs.example', 'Schreiber', 'Erik'],
    ['Elmotec Industrie', 'daniel.keller@elmotec-industrie.example', 'Keller', 'Daniel'],
    ['Elmotec Industrie', 'carole.diethelm@elmotec-industrie.example', 'Diethelm', 'Carole'],
    ['Voltara Drives', 'bruno.barbosa@voltara-drives.example', 'Barbosa', 'Bruno'],
    ['Atlas Rotors', 'anneleen.devos@atlas-rotors.example', 'Devos', 'Anneleen'],
    ['Kestrel Pompes', 'amelie.girard@kestrel-pompes.example', 'Girard', 'Amélie'],
    ['Boreal Aero', 'bram.elzinga@boreal-aero.example', 'Elzinga', 'Bram'],
    ['Skyfan Axial', 'michele.carbone@skyfan-axial.example', 'Carbone', 'Michele'],
    ['Gearwell Transmissions', 'stefanie.kramer@gearwell-transmissions.example', 'Kramer', 'Stefanie'],
    ['Fjord Instruments', 'astrid.nordby@fjord-instruments.example', 'Nordby', 'Astrid'],
    ['Lumen Mesure', 'zoe.andries@lumen-mesure.example', 'Andries', 'Zoé'],
    ['Corvane Valves', 'lorenza.deluca@corvane-valves.example', 'De Luca', 'Lorenza'],
  ];
  for (const [organisation, email, nom, prenom] of fournisseurs) {
    const rf = await client.query(
      `INSERT INTO phoenix.utilisateur (organisation_id, email, nom, prenom, role_defaut, mfa_active)
       SELECT o.organisation_id, $1::text, $2::text, $3::text, 'FOU', true FROM phoenix.organisation o
        WHERE o.nom = $4 AND o.type_organisation = 'FOURNISSEUR'
          AND NOT EXISTS (SELECT 1 FROM phoenix.utilisateur WHERE lower(email) = lower($1::text))`,
      [email, nom, prenom, organisation],
    );
    if (rf.rowCount) console.log(`Compte FOU créé : ${[prenom, nom].filter(Boolean).join(' ')} (${organisation})`);
  }
  // Organisation « x » insérée par erreur lors du test de connexion du 31/10 (mode installation) :
  // jamais supprimée (règle de la base), seulement désactivée et renommée pour qu'elle ne soit plus proposée.
  const r = await client.query(
    `UPDATE phoenix.organisation SET actif = false, nom = '[essai de connexion du 31/10, sans objet]'
      WHERE nom = 'x' AND type_organisation = 'CLIENT' AND cree_par IS NULL`,
  );
  if (r.rowCount) console.log('Organisation « x » (essai de connexion) désactivée.');
});

await client.end();
console.log('Amorçage terminé.');
