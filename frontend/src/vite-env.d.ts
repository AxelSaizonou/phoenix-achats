/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Espace du portail publié : « interne » ou « fournisseur » ; absent en développement (les deux). */
  readonly VITE_ESPACE?: 'interne' | 'fournisseur';
}
