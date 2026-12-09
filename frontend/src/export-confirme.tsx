import { useState } from 'react';
import { ErreurApi } from './api';
import { useSession } from './session';
import { Btn, Dialogue, Notice, useAction } from './ui';

// US-27, TR-37 : export après une seconde authentification. L'API refuse (code SECONDE_AUTHENTIFICATION)
// tant que la connexion n'est pas récente (simulation en développement) ou que le jeton Entra ne porte pas le contexte dédié.
// Le même bouton sert à l'export du package (zip) et à celui de la comparaison des prix (CSV, décision d'Axel du 29/11).
export function ExportConfirme({ libelle, exporter, contenu }: { libelle: string; exporter: () => Promise<unknown>; contenu: string }) {
  const { configuration, secondeAuthentification } = useSession();
  const { occupe, executer } = useAction();
  const [confirmer, setConfirmer] = useState(false);
  const entra = configuration?.mode === 'entra';
  return (
    <>
      <Btn occupe={occupe} onClick={() => void executer(() => exporter().catch((e) => { if (e instanceof ErreurApi && e.code === 'SECONDE_AUTHENTIFICATION') setConfirmer(true); throw e; }), 'Export téléchargé (journalisé)')}>{libelle}</Btn>
      {confirmer && (
        <Dialogue titre="Confirmer votre identité avant l’export" surFermer={() => setConfirmer(false)}
          onSubmit={() => void executer(async () => { if (!(await secondeAuthentification())) return; setConfirmer(false); await exporter(); }, 'Export téléchargé (journalisé)')}
          actions={<><Btn onClick={() => setConfirmer(false)}>Annuler</Btn><button type="submit" className="btn primary" disabled={occupe}>{entra ? 'Me reconnecter' : 'Confirmer et exporter'}</button></>}>
          <Notice>{contenu} Une session déjà ouverte ne suffit pas, il faut prouver à nouveau votre identité.</Notice>
          {entra
            ? <p>Vous allez être redirigé vers la connexion Orvaine (mot de passe et double facteur). Au retour, cliquez de nouveau sur « {libelle} ».</p>
            : <p className="tag">Mode développement : la connexion est simulée, cette confirmation la renouvelle sans mot de passe. En production, Entra ID redemande le mot de passe et le double facteur.</p>}
        </Dialogue>
      )}
    </>
  );
}
