import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Classification } from '../models/classification';

@Injectable({
  providedIn: 'root'
})
export class ClassificationService {
  private readonly baseUrl = `${environment.apiBaseUrl}/classifications`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Classification[]> {
    return this.http.get<Classification[]>(this.baseUrl);
  }
}
