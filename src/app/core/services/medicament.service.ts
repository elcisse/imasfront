import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Medicament } from '../models/medicament';

export interface CreateMedicamentPayload {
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
  exclusion?: boolean;
  prix_vente_ht?: string | null;
  actif?: boolean;
  prix_reference_temp?: string | null;
  statut_temp: 'actif' | 'inactif';
}

export interface UpdateMedicamentPayload {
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
  exclusion?: boolean;
  prix_vente_ht?: string | null;
  actif?: boolean;
  prix_reference_temp?: string | null;
  statut_temp?: 'actif' | 'inactif' | null;
}

@Injectable({
  providedIn: 'root'
})
export class MedicamentService {
  private readonly baseUrl = `${environment.apiBaseUrl}/medicaments`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Medicament[]> {
    return this.http.get<Medicament[]>(this.baseUrl);
  }

  get(id: number): Observable<Medicament> {
    return this.http.get<Medicament>(`${this.baseUrl}/${id}`);
  }

  create(payload: CreateMedicamentPayload): Observable<Medicament> {
    return this.http.post<Medicament>(this.baseUrl, payload);
  }

  update(id: number, payload: UpdateMedicamentPayload): Observable<Medicament> {
    return this.http.put<Medicament>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
