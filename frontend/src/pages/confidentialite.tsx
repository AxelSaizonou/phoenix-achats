import { ReactNode, useState } from 'react';
import { IconArrowLeft } from '@tabler/icons-react';
import { Marque } from '../marque';
import { Link } from 'react-router-dom';
import { Onglets } from '../ui';

// Notice d'information RGPD (art. 13 du RGPD, loi belge du 30 juillet 2018), proposition du 05/11/2026.
// Lisible sans connexion : un fournisseur doit pouvoir la lire avant d'activer son compte.
// Texte source pour validation : docs/besoin.md (partie « Notice de confidentialité (RGPD) ») (même contenu).
// [À VALIDER] par le DPO d’Orvaine avant la mise en service (question client 22).
const VERSION = 'Version 0.1 du 05/11/2026 · projet à valider par le délégué à la protection des données (DPO) d’Orvaine Industrie';
const A_COMPLETER = (t: string) => <mark style={{ background: '#fff2dc', padding: '0 4px', borderRadius: 3 }}>[à compléter : {t}]</mark>;

function Bloc({ titre, children }: { titre: string; children: ReactNode }) {
  return <section style={{ marginBottom: 18 }}><h3>{titre}</h3>{children}</section>;
}

function Commun() {
  return (
    <>
      <Bloc titre="Qui est responsable de vos données ?">
        <p>Orvaine Industrie, {A_COMPLETER('adresse du siège')}, numéro d’entreprise (BCE) {A_COMPLETER('numéro BCE')}. Contact du délégué à la protection des données : {A_COMPLETER('adresse e-mail du DPO')}.</p>
      </Bloc>
      <Bloc titre="Où sont vos données ?">
        <p>Phoenix est hébergé par Microsoft Azure dans l’Union européenne (région Belgium Central, avec une région de repli dans l’Union européenne). Les comptes sont gérés par Microsoft Entra ID. Microsoft agit comme sous-traitant d’Orvaine Industrie. Aucun transfert hors de l’Union européenne n’est prévu {A_COMPLETER('à confirmer pour le support technique de Microsoft')}.</p>
      </Bloc>
      <Bloc titre="Comment sont-elles protégées ?">
        <p>Connexion avec double facteur, chiffrement des échanges et du stockage, analyse antivirus de chaque fichier déposé, droits limités au strict nécessaire, journal non modifiable de chaque action. Le journal ne contient que votre identifiant interne, jamais votre nom ni votre adresse e-mail.</p>
      </Bloc>
      <Bloc titre="Cookies">
        <p>Phoenix n’utilise <b>aucun cookie</b> ni outil de mesure d’audience. Votre session est gardée dans la mémoire de l’onglet du navigateur et s’efface quand vous le fermez.</p>
      </Bloc>
      <Bloc titre="Vos droits">
        <p>Vous pouvez demander l’accès à vos données, leur rectification, leur limitation, vous opposer à un traitement fondé sur l’intérêt légitime et, dans les limites des obligations de conservation, leur effacement : sur décision écrite du DPO, votre compte est alors <b>anonymisé</b> (nom, prénom et e-mail effacés), le journal et les documents restent, sans vous identifier. Écrivez au DPO ({A_COMPLETER('adresse e-mail du DPO')}) ; réponse dans un délai d’un mois.</p>
        <p>Vous pouvez aussi introduire une plainte auprès de l’<b>Autorité de protection des données</b> (APD), rue de la Presse 35, 1000 Bruxelles, www.autoriteprotectiondonnees.be.</p>
      </Bloc>
    </>
  );
}

function Fournisseurs() {
  return (
    <>
      <Bloc titre="Quelles données ?">
        <p>Vos nom, prénom, adresse e-mail professionnelle et organisation ; l’identifiant de votre compte dans l’annuaire des fournisseurs ; les offres, pièces, documents et messages que vous déposez ; la date et l’auteur de chaque action (journal).</p>
      </Bloc>
      <Bloc titre="Pourquoi, et sur quelle base ?">
        <ul>
          <li>Gérer les consultations auxquelles vous êtes invité : dossier, offres, échanges, résultat et commande. Base : mesures précontractuelles et exécution du contrat (art. 6.1.b du RGPD).</li>
          <li>Garder la trace de chaque action, pour la sécurité et en cas de litige. Base : intérêt légitime d’Orvaine Industrie (art. 6.1.f) et obligations de sécurité (NIS2).</li>
          <li>Conserver les pièces de la commande. Base : obligations légales, notamment comptables et fiscales (art. 6.1.c).</li>
        </ul>
      </Bloc>
      <Bloc titre="Qui les voit ?">
        <p>Uniquement les collaborateurs d’Orvaine Industrie affectés au projet (ingénieurs et chef de projet). L’administrateur technique gère les comptes sans voir le contenu des offres. Les autres fournisseurs ne voient jamais votre offre ni vos messages privés.</p>
      </Bloc>
      <Bloc titre="Combien de temps ?">
        <p>Votre compte reste actif pendant la relation commerciale, puis il est désactivé. Votre nom reste attaché à vos actions, offres et documents aussi longtemps que le dossier du projet est conservé : 25 ans à compter de la clôture du projet, prolongeable par décision écrite d’Orvaine Industrie. Il est ensuite anonymisé, ou plus tôt sur décision écrite du DPO.</p>
      </Bloc>
    </>
  );
}

function Collaborateurs() {
  return (
    <>
      <Bloc titre="Quelles données ?">
        <p>Vos nom, prénom, adresse e-mail et identifiant Entra ID ; votre rôle sur chaque projet ; la date et l’auteur de chaque action ; les consultations sensibles (fiche composant par le service après-vente, téléchargements, exports, recherches).</p>
      </Bloc>
      <Bloc titre="Pourquoi, et sur quelle base ?">
        <ul>
          <li>Vous donner accès aux projets qui vous concernent, avec les bons droits. Base : exécution du contrat de travail et intérêt légitime d’Orvaine Industrie (art. 6.1.b et 6.1.f du RGPD).</li>
          <li>Garder la trace de chaque action, pour la sécurité, le contrôle et l’audit (NIS2). Base : intérêt légitime (art. 6.1.f). Le journal sert à la sécurité et à la traçabilité des dossiers, pas à évaluer votre travail {A_COMPLETER('à confirmer avec les représentants du personnel')}.</li>
        </ul>
      </Bloc>
      <Bloc titre="Qui les voit ?">
        <p>Le journal d’un projet est lisible par son chef de projet et ses ingénieurs ; le journal général, par l’administrateur technique, sans le contenu métier, qui peut l’annoter sans jamais le modifier.</p>
      </Bloc>
      <Bloc titre="Combien de temps ?">
        <p>Votre compte est désactivé à votre départ, sans être anonymisé : votre nom reste attaché à vos actions pendant la conservation des dossiers des projets (25 ans à compter de la clôture du projet). Il est ensuite anonymisé, ou plus tôt sur décision écrite du DPO.</p>
      </Bloc>
    </>
  );
}

/** Notice de confidentialité, accessible sans connexion (lien depuis la page de connexion et le pied de page). */
export function Confidentialite() {
  const espace = import.meta.env.VITE_ESPACE;
  const [volet, setVolet] = useState<'fournisseurs' | 'collaborateurs'>(espace === 'interne' ? 'collaborateurs' : 'fournisseurs');
  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh', padding: '32px 16px' }}>
      <article className="panel" style={{ maxWidth: 820, margin: '0 auto' }}>
        <div className="pad" style={{ lineHeight: 1.65 }}>
          <div className="marque-claire" style={{ marginBottom: 14 }}><Marque /></div>
          <h1>Protection de vos données personnelles</h1>
          <p className="sub">{VERSION}</p>
          {!espace && <Onglets items={[['fournisseurs', 'Fournisseurs'], ['collaborateurs', 'Collaborateurs Orvaine']]} actif={volet} surChoix={setVolet} />}
          <div style={{ height: 16 }} />
          {volet === 'fournisseurs' ? <Fournisseurs /> : <Collaborateurs />}
          <Commun />
          <p><Link to="/"><IconArrowLeft size={14} stroke={1.6} aria-hidden />Retour à Phoenix</Link></p>
        </div>
      </article>
    </div>
  );
}
