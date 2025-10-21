import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Department } from '../models/department';

@Injectable({
  providedIn: 'root'
})
export class DepartmentService {
  private readonly baseUrl = `${environment.apiBaseUrl}/departments`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Department[]> {
    return this.http.get<Department[]>(this.baseUrl);
  }
}
