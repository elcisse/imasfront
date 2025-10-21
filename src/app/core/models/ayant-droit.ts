import { Adherent } from './adherent';

export interface AyantDroit {
  id: number;
  adherent_id: number;
  lien: 'conjoint' | 'enfant' | 'parent' | string;
  prenom: string;
  nom: string;
  photo?: string | null;
  date_naissance?: string | null;
  sexe?: string | null;
  statut: 'actif' | 'suspendu' | string;
  deleted_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  adherent?: Adherent | null;
}
