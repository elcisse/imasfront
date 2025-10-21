import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { Region } from '../models/region';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root'
})
export class RegionService {
  private readonly resourcePath = 'regions';

  constructor(private readonly api: ApiService) {}

  list(): Observable<Region[]> {
    return this.api.get<Region[]>(this.resourcePath);
  }
}
