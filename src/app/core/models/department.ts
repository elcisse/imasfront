import { RegionSummary } from './user';

export interface Department {
  id: number;
  name: string;
  region_id: number;
  region?: RegionSummary | null;
  created_at?: string | null;
  updated_at?: string | null;
}
