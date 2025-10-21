import { Mutuelle } from './mutuelle';
import { Enterprise } from './enterprise';
import { Commune } from './commune';

export interface Adherent {
  id: number;
  matricule: string;
  prenom: string;
  nom: string;
  sexe?: string | null;
  date_naissance?: string | null;
  lieu_naissance?: string | null;
  numero_cni?: string | null;
  etat_civil?: string | null;
  situation_matrimoniale?: string | null;
  telephone?: string | null;
  email?: string | null;
  photo?: string | null;
  mutuelle_id: number;
  entreprise_id: number;
  commune_id?: number | null;
  date_adhesion?: string | null;
  statut?: 'actif' | 'suspendu' | 'radie' | string | null;
  deleted_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  mutuelle?: Mutuelle | null;
  entreprise?: Enterprise | null;
  commune?: Commune | null;
}
