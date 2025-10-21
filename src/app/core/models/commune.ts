import { Department } from './department';

export interface Commune {
  id: number;
  name: string;
  department_id: number;
  department?: Department | null;
  created_at?: string | null;
  updated_at?: string | null;
}
