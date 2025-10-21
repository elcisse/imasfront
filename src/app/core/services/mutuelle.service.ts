import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Mutuelle } from '../models/mutuelle';

export interface CreateMutuellePayload {
  commune_id: number;
  denomination: string;
  sigle: string;
  adresse?: string;
  telephone?: string;
  email?: string;
  numero_agrement?: string;
  desactive?: boolean;
  logo_path?: string;
}

export interface UpdateMutuellePayload {
  commune_id?: number;
  denomination?: string;
  sigle?: string;
  adresse?: string;
  telephone?: string;
  email?: string;
  numero_agrement?: string;
  desactive?: boolean;
  logo_path?: string;
}

@Injectable({
  providedIn: 'root'
})
export class MutuelleService {
  private readonly baseUrl = `${environment.apiBaseUrl}/mutuelles`;

  constructor(private readonly http: HttpClient) {}

  list(params?: HttpParams): Observable<Mutuelle[]> {
    return this.http.get<Mutuelle[]>(this.baseUrl, { params });
  }

  create(payload: CreateMutuellePayload, logo?: File | null): Observable<Mutuelle> {
    const body = this.toFormData(payload, logo ?? undefined);
    return this.http.post<Mutuelle>(this.baseUrl, body);
  }

  update(id: number, payload: UpdateMutuellePayload, logo?: File | null): Observable<Mutuelle> {
    const body = this.toFormData(payload, logo ?? undefined, true);
    return this.http.post<Mutuelle>(`${this.baseUrl}/${id}?_method=PUT`, body);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  private toFormData(
    payload: Partial<CreateMutuellePayload & UpdateMutuellePayload>,
    logo?: File,
    skipNull = false
  ): FormData {
    const formData = new FormData();

    Object.entries(payload).forEach(([key, value]) => {
      if (value === undefined) {
        return;
      }

      if (skipNull && value === null) {
        return;
      }

      if (value === null) {
        formData.append(key, '');
        return;
      }

      if (typeof value === 'boolean') {
        formData.append(key, value ? '1' : '0');
        return;
      }

      formData.append(key, value as string | Blob);
    });

    if (logo) {
      formData.append('logo', logo);
    }

    return formData;
  }
}
