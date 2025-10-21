import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { User } from '../models/user';

export interface CreateUserPayload {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  department_id: number;
  desactive: boolean;
  roles: string[];
}

export interface UpdateUserPayload {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  password?: string | null;
  department_id?: number | null;
  desactive?: boolean;
  roles?: string[];
}

@Injectable({
  providedIn: 'root'
})
export class UserService {
  private readonly baseUrl = `${environment.apiBaseUrl}/users`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<User[]> {
    return this.http.get<User[]>(this.baseUrl);
  }

  create(payload: CreateUserPayload): Observable<User> {
    return this.http.post<User>(this.baseUrl, payload);
  }

  update(userId: number, payload: UpdateUserPayload): Observable<User> {
    return this.http.put<User>(`${this.baseUrl}/${userId}`, payload);
  }

  delete(userId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${userId}`);
  }
}
