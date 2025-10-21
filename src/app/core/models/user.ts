export interface RegionSummary {
  id: number;
  name: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface DepartmentSummary {
  id: number;
  name: string;
  region: RegionSummary | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface UserRole {
  id: number;
  name: string;
  slug: string;
}

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  display_name: string;
  desactive: boolean;
  department: DepartmentSummary | null;
  roles: UserRole[];
  created_at?: string;
  updated_at?: string;
}
