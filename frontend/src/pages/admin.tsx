import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { type ChampDe, corpsVerifie } from '../contrat';
import { Coque } from '../coque';
import { nomme, ROLE, STATUT_PROJET } from '../libelles';
import { useSession } from '../session';
import { Personne } from '../visuels';
import { Badge, BadgeTable, Btn, Champ, Charge, Dialogue, Notice, Onglets, Panel, St, Table, Titre, useAction, useDonnees } from '../ui';

// 31 · Comptes et affectations
export function AdminUtilisateurs() {
  const [type, setType] = useState<'internes' | 'fournisseurs'>('internes');
  const comptes = useDonnees<any[]>(`/interne/admin/utilisateurs?type=${type}`);
  const internes = useDonnees<any[]>('/interne/admin/utilisateurs?type=internes');
  const projets = useDonnees<any[]>('/interne/admin/projets');
  const [projet, setProjet] = useState('');
  useEffect(() => { if (!projet && projets.data?.length) setProjet(String(projets.data[0].projet_id)); }, [projet, projets.data]);
  const affectations = useDonnees<any[]>(projet ? `/interne/admin/projets/${projet}/affectations` : null);
  const [dialogue, setDialogue] = useState<'' | 'compte' | 'affectation'>('');
  const [gestion, setGestion] = useState<any>(null);
  const [anonymiser, setAnonymiser] = useState<any>(null);
  const [reactiver, setReactiver] = useState<any>(null);
  const [habiliter, setHabiliter] = useState<any>(null);
  // v1.22 · Arrivée depuis une alerte « réactivation demandée » : onglet fournisseurs, fenêtre ouverte sur le compte
  const [params, setParams] = useSearchParams();
  const demande = params.get('reactiver');
  useEffect(() => { if (demande) setType('fournisseurs'); }, [demande]);
  useEffect(() => {
    if (!demande || type !== 'fournisseurs' || !comptes.data) return;
    const c = comptes.data.find((x) => String(x.utilisateur_id) === demande);
    if (c && !c.actif) setReactiver(c);
    setParams({}, { replace: true });
  }, [demande, type, comptes.data, setParams]);
  const { session } = useSession();
  const { occupe, executer } = useAction();
  const modifierAffectation = (a: any, corps: any, msg: string) => void executer(() => api('PATCH', `/interne/admin/projets/${projet}/affectations/${a.utilisateur_id}`, corpsVerifie<'/api/interne/admin/projets/{id}/affectations/{utilisateur}', 'patch'>(corps)), msg).then((r) => r && affectations.recharger());
  return (
    <Coque fil="Administration / Utilisateurs et accès">
      <Titre titre="Utilisateurs et accès" sous="Comptes internes, affectations par projet. L’ADM n’a aucun accès au contenu des projets."
        actions={<><Btn onClick={() => setDialogue('compte')}>+ Créer un compte interne</Btn><Btn k="primary" disabled={!projet} onClick={() => setDialogue('affectation')}>+ Affecter à un projet</Btn></>} />
      <div className="detailgrid">
        <Panel titre="Comptes">
          <Onglets items={[['internes', 'Internes'], ['fournisseurs', 'Fournisseurs']]} actif={type} surChoix={setType} />
          <Charge d={comptes}>
            {(l) => (
              <Table entetes={type === 'internes' ? ['Personne', 'Groupe', 'Habilitation', 'Double facteur', 'Statut', ''] : ['Personne', 'Groupe', 'Double facteur', 'Statut', '']} lignes={l} cle={(c) => c.utilisateur_id} vide="Aucun compte."
                rendu={(c) => [<Personne nom={`${c.prenom ?? ''} ${c.nom}`.trim()} sous={`${c.email} · ${c.organisation}`} />, c.role_defaut,
                  // v1.23 · E-146 : habilitation par personne, fixée par l'ADM (ING, PM, SAV)
                  ...(type === 'internes' ? [['ING', 'PM', 'SAV'].includes(c.role_defaut)
                    ? <button type="button" className="lien" title={c.habilitation_motif ?? 'Non fixée : seul le plafond du rôle s’applique'} onClick={() => setHabiliter(c)}>{c.habilitation ? NIVEAU[c.habilitation] : 'Standard'}</button>
                    : '—'] : []),
                  c.mfa_active ? 'Oui' : <Badge c="red">Absent</Badge>, c.actif ? <Badge c="green">Actif</Badge> : <Badge>Désactivé</Badge>,
                  c.utilisateur_id === session?.compte.id ? <span className="tag">vous</span> : !c.actif && !c.email.startsWith('anonyme-') ? <div className="flex"><Btn k="small" onClick={() => setReactiver(c)}>Réactiver</Btn><Btn k="danger small" onClick={() => setAnonymiser(c)}>Anonymiser (RGPD)</Btn></div> : c.email.startsWith('anonyme-') ? <span className="tag">anonymisé</span> : <Btn k="small" onClick={() => setGestion(c)}>Gérer</Btn>]} />
            )}
          </Charge>
          {type === 'fournisseurs' && <div className="pad-sm tag">Les comptes fournisseurs sont créés par l’ING ou le PM à l’invitation, sans l’ADM.</div>}
        </Panel>
        <Panel titre="Affectations" droite={<>
          {projets.data?.find((p) => String(p.projet_id) === projet) && <BadgeTable t={STATUT_PROJET} v={projets.data.find((p) => String(p.projet_id) === projet).statut} />}
          <select className="cell" style={{ width: 'auto' }} aria-label="Projet" value={projet} onChange={(e) => setProjet(e.target.value)}>
            {projets.data?.map((p) => <option key={p.projet_id} value={p.projet_id}>{nomme(p.nom, p.code_projet)}</option>)}
          </select></>}>
          {projets.data?.length === 0 && <div className="etat vide">Aucun projet : un PM crée les projets.</div>}
          {projet && (
            <Charge d={affectations}>
              {(l) => (
                <Table entetes={['Personne', 'Habilitation', 'Rôle sur le projet', '']} lignes={l} cle={(a) => a.utilisateur_id} vide="Aucune affectation."
                  rendu={(a) => [<><Personne nom={a.nom} />{!a.actif && <> <Badge>retirée</Badge></>}</>, a.habilitation ? NIVEAU[a.habilitation] : <span className="tag" title="Aucune habilitation fixée : le plafond du rôle s’applique">Standard</span>,
                    <select className="cell" style={{ width: 'auto' }} aria-label="Rôle" value={a.role_code} disabled={!a.actif} onChange={(e) => modifierAffectation(a, { role_code: e.target.value }, 'Rôle modifié')}>
                      {['ING', 'PM', 'SAV'].map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>,
                    a.actif ? <Btn k="small" occupe={occupe} onClick={() => modifierAffectation(a, { actif: false }, 'Affectation retirée (désactivée, conservée)')}>Retirer</Btn> : <Btn k="small" occupe={occupe} onClick={() => modifierAffectation(a, { actif: true }, 'Affectation réactivée')}>Réactiver</Btn>]} />
              )}
            </Charge>
          )}
          <div className="pad"><p className="tag">Retirer = désactiver : rien n’est supprimé. Un ADM ou un fournisseur n’est jamais affecté à un projet.</p></div>
        </Panel>
      </div>
      {dialogue === 'compte' && <NouveauCompte surFermer={() => setDialogue('')} surCree={() => { setDialogue(''); comptes.recharger(); internes.recharger(); }} />}
      {dialogue === 'affectation' && (
        <Affecter projet={projets.data?.find((p) => String(p.projet_id) === projet)} comptes={internes.data?.filter((c) => c.actif && c.role_defaut !== 'ADM') ?? []} surFermer={() => setDialogue('')} surFait={() => { setDialogue(''); affectations.recharger(); }} />
      )}
      {gestion && <GererCompte c={gestion} surFermer={() => setGestion(null)} surFait={() => { setGestion(null); comptes.recharger(); }} />}
      {reactiver && <Reactiver compte={reactiver} surFermer={() => setReactiver(null)} surFait={() => { setReactiver(null); comptes.recharger(); }} />}
      {anonymiser && <Anonymiser compte={anonymiser} surFermer={() => setAnonymiser(null)} surFait={() => { setAnonymiser(null); comptes.recharger(); }} />}
      {habiliter && <Habiliter compte={habiliter} surFermer={() => setHabiliter(null)} surFait={() => { setHabiliter(null); comptes.recharger(); affectations.recharger(); }} />}
    </Coque>
  );
}

function NouveauCompte({ surFermer, surCree }: { surFermer: () => void; surCree: () => void }) {
  const [f, setF] = useState<{ email: string; prenom: string; nom: string; role_defaut: ChampDe<'/api/interne/admin/utilisateurs', 'post', 'role_defaut'>; mfa_active: boolean }>({ email: '', prenom: '', nom: '', role_defaut: 'ING', mfa_active: true });
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre="Créer un compte interne" surFermer={surFermer} onSubmit={() => void executer(() => api('POST', '/interne/admin/utilisateurs', corpsVerifie<'/api/interne/admin/utilisateurs', 'post'>({ ...f, prenom: f.prenom || undefined })), 'Compte créé').then((r) => r && surCree())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Créer</button></>}>
      <Champ label="Adresse e-mail (annuaire Orvaine)" aide="La connexion Entra ID rapproche le compte par cette adresse."><input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Champ>
      <div className="grid2">
        <Champ label="Prénom"><input value={f.prenom} onChange={(e) => setF({ ...f, prenom: e.target.value })} /></Champ>
        <Champ label="Nom"><input required value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
      </div>
      <Champ label="Groupe"><select value={f.role_defaut} onChange={(e) => setF({ ...f, role_defaut: e.target.value as ChampDe<'/api/interne/admin/utilisateurs', 'post', 'role_defaut'> })}>{['ING', 'PM', 'SAV', 'ADM'].map((r) => <option key={r} value={r}>{r} · {ROLE[r]}</option>)}</select></Champ>
      <label className="checkline"><input type="checkbox" checked={f.mfa_active} onChange={(e) => setF({ ...f, mfa_active: e.target.checked })} /> Double facteur actif (imposé par l’annuaire Orvaine)</label>
    </Dialogue>
  );
}

function GererCompte({ c, surFermer, surFait }: { c: any; surFermer: () => void; surFait: () => void }) {
  const [f, setF] = useState<{ prenom: string; nom: string; role_defaut: ChampDe<'/api/interne/admin/utilisateurs', 'post', 'role_defaut'>; actif: boolean }>({ prenom: c.prenom ?? '', nom: c.nom, role_defaut: c.role_defaut, actif: c.actif });
  const { occupe, executer } = useAction();
  const fou = c.role_defaut === 'FOU';
  return (
    <Dialogue titre={`Gérer · ${c.prenom ?? ''} ${c.nom}`} surFermer={surFermer} onSubmit={() => void executer(() => api('PATCH', `/interne/admin/utilisateurs/${c.utilisateur_id}`, corpsVerifie<'/api/interne/admin/utilisateurs/{id}', 'patch'>(fou ? { actif: f.actif } : f)), 'Compte mis à jour').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Enregistrer</button></>}>
      {!fou && (
        <>
          <div className="grid2">
            <Champ label="Prénom"><input value={f.prenom} onChange={(e) => setF({ ...f, prenom: e.target.value })} /></Champ>
            <Champ label="Nom"><input required value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
          </div>
          <Champ label="Groupe"><select value={f.role_defaut} onChange={(e) => setF({ ...f, role_defaut: e.target.value as ChampDe<'/api/interne/admin/utilisateurs', 'post', 'role_defaut'> })}>{['ING', 'PM', 'SAV', 'ADM'].map((r) => <option key={r} value={r}>{r}</option>)}</select></Champ>
        </>
      )}
      <label className="checkline"><input type="checkbox" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Compte actif (désactiver plutôt que supprimer)</label>
    </Dialogue>
  );
}

function Affecter({ projet, comptes, surFermer, surFait }: { projet: any; comptes: any[]; surFermer: () => void; surFait: () => void }) {
  const [f, setF] = useState<{ utilisateur_id: string; role_code: ChampDe<'/api/interne/admin/projets/{id}/affectations', 'post', 'role_code'> }>({ utilisateur_id: '', role_code: 'ING' });
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={`Affecter à ${nomme(projet?.nom, projet?.code_projet)}`} surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/admin/projets/${projet.projet_id}/affectations`, corpsVerifie<'/api/interne/admin/projets/{id}/affectations', 'post'>({ utilisateur_id: Number(f.utilisateur_id), role_code: f.role_code })), 'Affectation enregistrée').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || !f.utilisateur_id}>Affecter</button></>}>
      <Champ label="Personne"><select required value={f.utilisateur_id} onChange={(e) => setF({ utilisateur_id: e.target.value, role_code: comptes.find((c) => String(c.utilisateur_id) === e.target.value)?.role_defaut === 'SAV' ? 'SAV' : f.role_code })}><option value="">— Choisir —</option>{comptes.map((c) => <option key={c.utilisateur_id} value={c.utilisateur_id}>{c.prenom} {c.nom} ({c.role_defaut})</option>)}</select></Champ>
      <Champ label="Rôle sur le projet" aide="Le rôle effectif est celui de l’affectation : un ingénieur peut être PM sur un autre projet. Un compte du groupe SAV ne peut que consulter."><select value={f.role_code} onChange={(e) => setF({ ...f, role_code: e.target.value as ChampDe<'/api/interne/admin/projets/{id}/affectations', 'post', 'role_code'> })}>{(comptes.find((c) => String(c.utilisateur_id) === f.utilisateur_id)?.role_defaut === 'SAV' ? ['SAV'] : ['ING', 'PM', 'SAV']).map((r) => <option key={r} value={r}>{r} · {ROLE[r]}</option>)}</select></Champ>
    </Dialogue>
  );
}

// 32 · Référentiels et paramètres
const LISTES: [string, string][] = [['unite', 'Unités'], ['caracteristique', 'Caractéristiques'], ['famille_document', 'Familles de documents'], ['type_package', 'Types de package'], ['type_composant', 'Types de composant'], ['devise', 'Devises'], ['statut_documentaire', 'Statuts documentaires'], ['niveau_classification', 'Classification']];
export function AdminReferentiels() {
  const refs = useDonnees<any>('/interne/referentiels');
  const parametres = useDonnees<any[]>('/interne/admin/parametres');
  const [liste, setListe] = useState('unite');
  const [ajout, setAjout] = useState(false);
  const [delai, setDelai] = useState('');
  useEffect(() => { const p = parametres.data?.find((x) => x.code === 'ARCHIVAGE_DELAI_MOIS'); if (p) setDelai(p.valeur); }, [parametres.data]);
  const { occupe, executer } = useAction();
  const lignes = refs.data?.[liste] ?? [];
  const colonnes = liste === 'unite' ? ['Code', 'Libellé', 'Grandeur', 'Active', ''] : liste === 'caracteristique' ? ['Code', 'Libellé', 'Type', 'Unité', 'Active', ''] : ['Code', 'Libellé', 'Active', ''];
  return (
    <Coque fil="Administration / Référentiels">
      <Titre titre="Référentiels et paramètres" sous="Listes de valeurs utilisées dans tous les écrans. Une valeur n’est jamais supprimée : elle est désactivée." actions={<Btn k="primary" onClick={() => setAjout(true)}>+ Ajouter une valeur</Btn>} />
      <div className="detailgrid">
        <Panel titre={LISTES.find(([k]) => k === liste)?.[1]}>
          <Onglets items={LISTES as [string, string][]} actif={liste} surChoix={setListe} />
          <Charge d={refs}>
            {() => (
              <Table entetes={colonnes} lignes={lignes} cle={(x: any) => x.code}
                rendu={(x: any) => [x.code, x.libelle, ...(liste === 'unite' ? [x.grandeur] : liste === 'caracteristique' ? [x.type_valeur === 'NUMERIQUE' ? 'Numérique' : 'Texte', x.unite ?? '—'] : []), x.actif ? <Badge c="green">Oui</Badge> : <Badge>Non</Badge>,
                  <Btn k="small" occupe={occupe} onClick={() => void executer(() => api('PATCH', `/interne/admin/referentiels/${liste}/${encodeURIComponent(x.code)}`, corpsVerifie<'/api/interne/admin/referentiels/{table}/{code}', 'patch'>({ actif: !x.actif })), x.actif ? 'Valeur désactivée' : 'Valeur réactivée').then((r) => r && refs.recharger())}>{x.actif ? 'Désactiver' : 'Réactiver'}</Btn>]} />
            )}
          </Charge>
        </Panel>
        <Panel titre="Paramètres">
          <form className="pad" style={{ display: 'grid', gap: 12 }} onSubmit={(e) => { e.preventDefault(); void executer(() => api('PUT', '/interne/admin/parametres/ARCHIVAGE_DELAI_MOIS', corpsVerifie<'/api/interne/admin/parametres/{code}', 'put'>({ valeur: delai })), 'Paramètre enregistré').then((r) => r && parametres.recharger()); }}>
            <Champ label="Délai d’archivage après clôture (mois sans activité)"><input inputMode="numeric" pattern="[0-9]{1,3}" value={delai} onChange={(e) => setDelai(e.target.value)} /></Champ>
            <p className="tag" style={{ margin: 0 }}>Hypothèse 36 mois, à valider par Orvaine (24 ou 36).</p>
            <button className="btn primary" type="submit" disabled={occupe}>Enregistrer</button>
          </form>
        </Panel>
      </div>
      <Charge d={refs}>{(r: any) => <><TypesParPackage refs={r} recharger={refs.recharger} /><CaracteristiquesParType refs={r} recharger={refs.recharger} /></>}</Charge>
      {ajout && <AjoutValeur liste={liste} unites={refs.data?.unite ?? []} surFermer={() => setAjout(false)} surFait={() => { setAjout(false); refs.recharger(); }} />}
    </Coque>
  );
}

// v1.14 : caractéristiques proposées à la saisie des exigences, par type de composant
function CaracteristiquesParType({ refs, recharger }: { refs: any; recharger: () => void }) {
  const [choix, setChoix] = useState<Record<string, string>>({});
  const { occupe, executer } = useAction();
  const libelle = (code: string) => refs.caracteristique.find((c: any) => c.code === code)?.libelle ?? code;
  return (
    <Panel titre="Caractéristiques proposées par type de composant" droite={<span className="tag">Liste de départ à valider avec les ingénieurs d’Orvaine</span>}>
      <Table entetes={['Type de composant', 'Caractéristiques proposées', 'Proposer']} lignes={refs.type_composant.filter((t: any) => t.actif)} cle={(t: any) => t.code}
        rendu={(t: any) => {
          const proposees: string[] = refs.caracteristiques_par_type.filter((x: any) => x.type_composant === t.code).map((x: any) => x.caracteristique);
          return [
            <St t={t.libelle} s={t.code} />,
            <div className="chips">
              {proposees.map((c) => (
                <span className="chip" key={c}>{libelle(c)}{' '}
                  <button type="button" className="lien" aria-label={`Ne plus proposer ${libelle(c)} pour ${t.libelle}`} disabled={occupe}
                    onClick={() => void executer(() => api('DELETE', `/interne/admin/caracteristiques-par-type/${encodeURIComponent(t.code)}/${encodeURIComponent(c)}`), 'Caractéristique retirée').then((r) => r && recharger())}>×</button>
                </span>
              ))}
              {!proposees.length && <span className="muted">Aucune</span>}
            </div>,
            <div className="flex">
              <select className="cell" style={{ width: 'auto' }} aria-label={`Caractéristique à proposer pour ${t.libelle}`} value={choix[t.code] ?? ''} onChange={(e) => setChoix({ ...choix, [t.code]: e.target.value })}>
                <option value="">—</option>
                {refs.caracteristique.filter((c: any) => c.actif && !proposees.includes(c.code)).map((c: any) => <option key={c.code} value={c.code}>{c.libelle}</option>)}
              </select>
              <Btn k="small" occupe={occupe} disabled={!choix[t.code]}
                onClick={() => void executer(() => api('POST', '/interne/admin/caracteristiques-par-type', corpsVerifie<'/api/interne/admin/caracteristiques-par-type', 'post'>({ type_composant: t.code, caracteristique: choix[t.code] })), 'Caractéristique proposée').then((r) => { if (r) { setChoix({ ...choix, [t.code]: '' }); recharger(); } })}>Proposer</Btn>
            </div>,
          ];
        }} />
    </Panel>
  );
}

// E-111 (A5, réunion du 04/11) : types de composant proposés pour chaque type de package
function TypesParPackage({ refs, recharger }: { refs: any; recharger: () => void }) {
  const [choix, setChoix] = useState<Record<string, string>>({});
  const { occupe, executer } = useAction();
  const libelle = (code: string) => refs.type_composant.find((t: any) => t.code === code)?.libelle ?? code;
  return (
    <Panel titre="Types de composant admis par type de package" droite={<span className="tag">Liste de départ à valider avec les ingénieurs d’Orvaine</span>}>
      <Table entetes={['Type de package', 'Types de composant admis', 'Admettre un type']} lignes={refs.type_package} cle={(t: any) => t.code}
        rendu={(t: any) => {
          const admis: string[] = refs.types_par_package.filter((x: any) => x.type_package === t.code).map((x: any) => x.type_composant);
          return [
            <St t={t.libelle} s={t.code} />,
            <div className="chips">
              {admis.map((c) => (
                <span className="chip" key={c}>{libelle(c)}{' '}
                  <button type="button" className="lien" aria-label={`Retirer ${libelle(c)} du type ${t.code}`} disabled={occupe}
                    onClick={() => void executer(() => api('DELETE', `/interne/admin/types-par-package/${t.code}/${encodeURIComponent(c)}`), 'Type retiré (les composants existants ne changent pas)').then((r) => r && recharger())}>×</button>
                </span>
              ))}
              {!admis.length && <span className="muted">Aucun : aucun composant typé ne peut entrer dans ce package</span>}
            </div>,
            <div className="flex">
              <select className="cell" style={{ width: 'auto' }} aria-label={`Type à admettre dans ${t.code}`} value={choix[t.code] ?? ''} onChange={(e) => setChoix({ ...choix, [t.code]: e.target.value })}>
                <option value="">—</option>
                {refs.type_composant.filter((c: any) => c.actif && !admis.includes(c.code)).map((c: any) => <option key={c.code} value={c.code}>{c.libelle}</option>)}
              </select>
              <Btn k="small" occupe={occupe} disabled={!choix[t.code]}
                onClick={() => void executer(() => api('POST', '/interne/admin/types-par-package', corpsVerifie<'/api/interne/admin/types-par-package', 'post'>({ type_package: t.code, type_composant: choix[t.code] })), 'Type admis').then((r) => { if (r) { setChoix({ ...choix, [t.code]: '' }); recharger(); } })}>Admettre</Btn>
            </div>,
          ];
        }} />
    </Panel>
  );
}

function AjoutValeur({ liste, unites, surFermer, surFait }: { liste: string; unites: any[]; surFermer: () => void; surFait: () => void }) {
  const [f, setF] = useState<Record<string, string>>({ code: '', libelle: '', grandeur: '', type_valeur: 'NUMERIQUE', unite: '', nature: 'EQUIPEMENT', ordre: '', rang: '' });
  const { occupe, executer } = useAction();
  const corps: Record<string, unknown> = { code: f.code, libelle: f.libelle };
  if (liste === 'unite') corps.grandeur = f.grandeur;
  if (liste === 'caracteristique') { corps.type_valeur = f.type_valeur; if (f.type_valeur === 'NUMERIQUE' && f.unite) corps.unite = f.unite; }
  if (liste === 'type_composant') corps.nature = f.nature;
  if (liste === 'statut_documentaire') corps.ordre = f.ordre;
  if (liste === 'niveau_classification') corps.rang = f.rang;
  return (
    <Dialogue titre={`Ajouter · ${LISTES.find(([k]) => k === liste)?.[1]}`} surFermer={surFermer} onSubmit={() => void executer(() => api('POST', `/interne/admin/referentiels/${liste}`, corpsVerifie<'/api/interne/admin/referentiels/{table}', 'post'>(corps)), 'Valeur ajoutée').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe}>Ajouter</button></>}>
      <div className="grid2">
        <Champ label="Code (jamais modifié ensuite)"><input required value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Champ>
        <Champ label="Libellé"><input required value={f.libelle} onChange={(e) => setF({ ...f, libelle: e.target.value })} /></Champ>
      </div>
      {liste === 'unite' && <Champ label="Grandeur"><input required value={f.grandeur} onChange={(e) => setF({ ...f, grandeur: e.target.value })} placeholder="couple" /></Champ>}
      {liste === 'caracteristique' && (
        <div className="grid2">
          <Champ label="Type de valeur"><select value={f.type_valeur} onChange={(e) => setF({ ...f, type_valeur: e.target.value })}><option value="NUMERIQUE">Numérique</option><option value="TEXTE">Texte</option></select></Champ>
          {f.type_valeur === 'NUMERIQUE' && <Champ label="Unité"><select value={f.unite} onChange={(e) => setF({ ...f, unite: e.target.value })}><option value="">—</option>{unites.map((u) => <option key={u.code} value={u.code}>{u.code}</option>)}</select></Champ>}
        </div>
      )}
      {liste === 'type_composant' && <Champ label="Nature"><select value={f.nature} onChange={(e) => setF({ ...f, nature: e.target.value })}><option value="EQUIPEMENT">Équipement</option><option value="COMPOSANT">Composant</option><option value="INSTRUMENT">Instrument</option></select></Champ>}
      {liste === 'statut_documentaire' && <Champ label="Ordre"><input required inputMode="numeric" value={f.ordre} onChange={(e) => setF({ ...f, ordre: e.target.value })} /></Champ>}
      {liste === 'niveau_classification' && <Champ label="Rang"><input required inputMode="numeric" value={f.rang} onChange={(e) => setF({ ...f, rang: e.target.value })} /></Champ>}
      <Notice>Les valeurs ajoutées sont proposées dans tous les écrans. Le code d’une valeur ne se modifie plus ensuite.</Notice>
    </Dialogue>
  );
}

// v1.19 · Réactivation d'un compte désactivé (retour d'Axel du 12/11) : plutôt que d'en créer un second, on garde
// le même compte et son historique ; le motif est obligatoire et gardé au journal par la base.
const NIVEAU: Record<string, string> = { PUBLIC: 'Public', RESTRICTED: 'Restreint', CONFIDENTIAL: 'Confidentiel', SECRET: 'Secret' };

// v1.23 · E-144 : un départ désactive le compte ; l'anonymisation n'a lieu qu'à la fin de la conservation ou sur décision du DPO
function Anonymiser({ compte, surFermer, surFait }: { compte: any; surFermer: () => void; surFait: () => void }) {
  const [cause, setCause] = useState<'DECISION_DPO' | 'FIN_CONSERVATION'>('DECISION_DPO');
  const [motif, setMotif] = useState('');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={`Anonymiser · ${compte.prenom ?? ''} ${compte.nom}`.trim()} surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/admin/utilisateurs/${compte.utilisateur_id}/anonymisation`, { cause, motif: motif.trim() }), 'Compte anonymisé').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn danger" type="submit" disabled={occupe || motif.trim().length < 5}>Anonymiser définitivement</button></>}>
      <Notice k="err">Un départ ne s’anonymise pas : le compte est désactivé et son nom reste attaché à ses actions. Nom, prénom et e-mail ne sont effacés qu’à la fin de la durée de conservation (25 ans après la clôture de chacun de ses projets) ou sur décision écrite du DPO. Action irréversible.</Notice>
      <Champ label="Cause">
        <select required value={cause} onChange={(e) => setCause(e.target.value as typeof cause)}>
          <option value="DECISION_DPO">Décision écrite du DPO d’Orvaine</option>
          <option value="FIN_CONSERVATION">Fin de la durée de conservation</option>
        </select>
      </Champ>
      <Champ label="Motif" aide="Gardé au journal. Par exemple : référence de la décision du DPO."><textarea rows={3} required value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
    </Dialogue>
  );
}

// v1.23 · E-146 : l'ADM fixe le niveau maximal qu'une personne lit ou dépose ; la base refuse de le baisser sous un projet où elle est affectée
function Habiliter({ compte, surFermer, surFait }: { compte: any; surFermer: () => void; surFait: () => void }) {
  const [niveau, setNiveau] = useState<string>(compte.habilitation ?? 'CONFIDENTIAL');
  const [motif, setMotif] = useState('');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={`Habilitation · ${compte.prenom ?? ''} ${compte.nom}`.trim()} surFermer={surFermer}
      onSubmit={() => void executer(() => api('PUT', `/interne/admin/utilisateurs/${compte.utilisateur_id}/habilitation`, { niveau, motif: motif.trim() }), 'Habilitation enregistrée').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || motif.trim().length < 5}>Enregistrer</button></>}>
      <p className="sub" style={{ margin: 0 }}>{compte.habilitation ? `Actuelle : ${NIVEAU[compte.habilitation]}.` : 'Non fixée : seul le plafond du rôle s’applique.'} La personne ne lit et ne dépose que ce que son habilitation et son rôle couvrent tous les deux.</p>
      <Champ label="Niveau maximal">
        <select required value={niveau} onChange={(e) => setNiveau(e.target.value)}>{Object.entries(NIVEAU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Champ>
      <Champ label="Motif" aide="Gardé au journal. Par exemple : habilitation Secret accordée par le RSSI le 17/11."><textarea rows={3} required value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
    </Dialogue>
  );
}

function Reactiver({ compte, surFermer, surFait }: { compte: any; surFermer: () => void; surFait: () => void }) {
  const [motif, setMotif] = useState('');
  const { occupe, executer } = useAction();
  return (
    <Dialogue titre={`Réactiver · ${compte.prenom ?? ''} ${compte.nom}`.trim()} surFermer={surFermer}
      onSubmit={() => void executer(() => api('POST', `/interne/admin/utilisateurs/${compte.utilisateur_id}/reactivation`, corpsVerifie<'/api/interne/admin/utilisateurs/{id}/reactivation', 'post'>({ motif: motif.trim() })), 'Compte réactivé').then((r) => r && surFait())}
      actions={<><Btn onClick={surFermer}>Annuler</Btn><button className="btn primary" type="submit" disabled={occupe || motif.trim().length < 5}>Réactiver</button></>}>
      <p className="sub" style={{ margin: 0 }}>Le compte retrouve son accès et tout son historique : inutile d’en créer un nouveau. Un compte anonymisé, lui, ne se réactive pas.</p>
      <Champ label="Motif de la réactivation" aide="Gardé au journal. Par exemple : fournisseur de nouveau consulté sur un projet."><textarea rows={3} required value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
    </Dialogue>
  );
}
