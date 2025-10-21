export interface Medicament {
  id: number;
  marque?: string | null;
  code?: string | null;
  dci_temp?: string | null;
  forme?: string | null;
  voie?: string | null;
  dosage_val?: string | null;
  dosage_temp?: string | null;
  presentation?: string | null;
  barcode?: string | null;
  atc_code?: string | null;
  exclusion: boolean;
  prix_vente_ht?: string | null;
  actif: boolean;
  prix_reference_temp?: string | null;
  statut_temp?: 'actif' | 'inactif' | string | null;
  created_at?: string | null;
  updated_at?: string | null;
  deleted_at?: string | null;
}
