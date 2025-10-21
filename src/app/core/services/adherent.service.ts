import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Adherent } from '../models/adherent';

export interface CreateAdherentPayload {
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
  statut: 'actif' | 'suspendu' | 'radie';
}

export interface UpdateAdherentPayload {
  matricule?: string;
  prenom?: string;
  nom?: string;
  sexe?: string | null;
  date_naissance?: string | null;
  lieu_naissance?: string | null;
  numero_cni?: string | null;
  etat_civil?: string | null;
  situation_matrimoniale?: string | null;
  telephone?: string | null;
  email?: string | null;
  photo?: string | null;
  mutuelle_id?: number;
  entreprise_id?: number;
  commune_id?: number | null;
  date_adhesion?: string | null;
  statut?: 'actif' | 'suspendu' | 'radie';
}

@Injectable({
  providedIn: 'root'
})
export class AdherentService {
  private readonly baseUrl = `${environment.apiBaseUrl}/adherents`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Adherent[]> {
    return this.http.get<Adherent[]>(this.baseUrl);
  }

  get(id: number): Observable<Adherent> {
    return this.http.get<Adherent>(`${this.baseUrl}/${id}`);
  }

  create(payload: CreateAdherentPayload, photoFile?: File | null): Observable<Adherent> {
    const body = this.toFormData(payload, photoFile ?? undefined);
    return this.http.post<Adherent>(this.baseUrl, body);
  }

  update(
    id: number,
    payload: UpdateAdherentPayload,
    photoFile?: File | null
  ): Observable<Adherent> {
    const body = this.toFormData(payload, photoFile ?? undefined);
    return this.http.post<Adherent>(`${this.baseUrl}/${id}`, body, {
      params: { _method: 'PUT' }
    });
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  private toFormData(
    payload: Partial<CreateAdherentPayload & UpdateAdherentPayload>,
    photoFile?: File
  ): FormData {
    const formData = new FormData();

    Object.entries(payload).forEach(([key, value]) => {
      if (key === 'photo' && photoFile) {
        return;
      }
      if (value === undefined) {
        return;
      }

      if (value === null) {
        formData.append(key, '');
        return;
      }

      formData.append(key, value as string | Blob);
    });

    if (photoFile) {
      formData.append('photo_file', photoFile);
    }

    return formData;
  }
}
