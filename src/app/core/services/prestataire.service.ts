import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Prestataire } from '../models/prestataire';

export interface CreatePrestatairePayload {
  department_id: number;
  classification_id: number;
  type: string;
  denomination: string;
  adresse: string;
  telephone: string;
  email?: string | null;
  contact_personne?: string | null;
  tel_contact_personne?: string | null;
  date_agreement?: string | null;
  public_prive?: 'public' | 'prive' | null;
  url_mpas?: string | null;
  desactive?: boolean;
}

export interface UpdatePrestatairePayload {
  department_id?: number;
  classification_id?: number;
  type?: string;
  denomination?: string;
  adresse?: string;
  telephone?: string;
  email?: string | null;
  contact_personne?: string | null;
  tel_contact_personne?: string | null;
  date_agreement?: string | null;
  public_prive?: 'public' | 'prive' | null;
  url_mpas?: string | null;
  desactive?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class PrestataireService {
  private readonly baseUrl = `${environment.apiBaseUrl}/prestataires`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Prestataire[]> {
    return this.http.get<Prestataire[]>(this.baseUrl);
  }

  get(id: number): Observable<Prestataire> {
    return this.http.get<Prestataire>(`${this.baseUrl}/${id}`);
  }

  create(payload: CreatePrestatairePayload): Observable<Prestataire> {
    return this.http.post<Prestataire>(this.baseUrl, payload);
  }

  update(id: number, payload: UpdatePrestatairePayload): Observable<Prestataire> {
    return this.http.put<Prestataire>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
