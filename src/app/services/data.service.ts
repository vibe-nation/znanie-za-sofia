import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class DataService {
  private readonly http = inject(HttpClient);

  getData<T = unknown>(path: string): Observable<T> {
    return this.http.get<T>('data/' + path);
  }
}
