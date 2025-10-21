import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AyantDroit } from '../models/ayant-droit';

export interface CreateAyantDroitPayload {
  adherent_id: number;
  lien: 'conjoint' | 'enfant' | 'parent';
  prenom: string;
  nom: string;
  photo?: string | null;
  date_naissance?: string | null;
  sexe?: string | null;
  statut: 'actif' | 'suspendu';
}

export interface UpdateAyantDroitPayload {
  adherent_id?: number;
  lien?: 'conjoint' | 'enfant' | 'parent';
  prenom?: string;
  nom?: string;
  photo?: string | null;
  date_naissance?: string | null;
  sexe?: string | null;
  statut?: 'actif' | 'suspendu';
}

@Injectable({
  providedIn: 'root'
})
export class AyantDroitService {
  private readonly baseUrl = `${environment.apiBaseUrl}/ayants-droit`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<AyantDroit[]> {
    return this.http.get<AyantDroit[]>(this.baseUrl);
  }

  get(id: number): Observable<AyantDroit> {
    return this.http.get<AyantDroit>(`${this.baseUrl}/${id}`);
  }

  create(payload: CreateAyantDroitPayload): Observable<AyantDroit> {
    return this.http.post<AyantDroit>(this.baseUrl, payload);
  }

  update(id: number, payload: UpdateAyantDroitPayload): Observable<AyantDroit> {
    return this.http.put<AyantDroit>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
