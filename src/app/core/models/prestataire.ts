import { Department } from './department';
import { Classification } from './classification';

export interface Prestataire {
  id: number;
  department_id: number;
  classification_id: number;
  type: 'Structure Sanitaire' | 'Pharmacie' | string;
  denomination: string;
  adresse: string;
  telephone: string;
  email?: string | null;
  contact_personne?: string | null;
  tel_contact_personne?: string | null;
  date_agreement?: string | null;
  public_prive?: 'public' | 'prive' | null;
  url_mpas?: string | null;
  desactive: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  department?: Department | null;
  classification?: Classification | null;
}
