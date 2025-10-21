import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Commune } from '../models/commune';

export interface CreateCommunePayload {
  name: string;
  department_id: number;
}

export interface UpdateCommunePayload {
  name?: string;
  department_id?: number;
}

@Injectable({
  providedIn: 'root'
})
export class CommuneService {
  private readonly baseUrl = `${environment.apiBaseUrl}/communes`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Commune[]> {
    return this.http.get<Commune[]>(this.baseUrl);
  }

  get(id: number): Observable<Commune> {
    return this.http.get<Commune>(`${this.baseUrl}/${id}`);
  }

  create(payload: CreateCommunePayload): Observable<Commune> {
    return this.http.post<Commune>(this.baseUrl, payload);
  }

  update(id: number, payload: UpdateCommunePayload): Observable<Commune> {
    return this.http.put<Commune>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
