import { Department } from './department';

export interface Enterprise {
  id: number;
  department_id: number;
  raison_sociale: string;
  adresse: string;
  telephone: string;
  email?: string | null;
  ninea: string;
  desactive: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  department?: Department | null;
}
