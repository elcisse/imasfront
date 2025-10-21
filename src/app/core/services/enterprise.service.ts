import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Enterprise } from '../models/enterprise';

export interface CreateEnterprisePayload {
  department_id: number;
  raison_sociale: string;
  adresse: string;
  telephone: string;
  email?: string | null;
  ninea: string;
  desactive?: boolean;
}

export interface UpdateEnterprisePayload {
  department_id?: number;
  raison_sociale?: string;
  adresse?: string;
  telephone?: string;
  email?: string | null;
  ninea?: string;
  desactive?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class EnterpriseService {
  private readonly baseUrl = `${environment.apiBaseUrl}/entreprises`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Enterprise[]> {
    return this.http.get<Enterprise[]>(this.baseUrl);
  }

  get(id: number): Observable<Enterprise> {
    return this.http.get<Enterprise>(`${this.baseUrl}/${id}`);
  }

  create(payload: CreateEnterprisePayload): Observable<Enterprise> {
    return this.http.post<Enterprise>(this.baseUrl, payload);
  }

  update(id: number, payload: UpdateEnterprisePayload): Observable<Enterprise> {
    return this.http.put<Enterprise>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
