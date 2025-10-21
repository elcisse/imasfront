import { Commune } from './commune';

export interface Mutuelle {
  id: number;
  commune_id: number;
  denomination: string;
  sigle: string;
  adresse?: string | null;
  telephone?: string | null;
  email?: string | null;
  numero_agrement?: string | null;
  logo_path?: string | null;
  desactive: boolean;
  commune?: Commune | null;
  created_at?: string;
  updated_at?: string;
}
