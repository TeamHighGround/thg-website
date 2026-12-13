import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { ApiService } from './api.service';
import { API_LOADING, ApiState } from './api-state';
import { HomeResponse } from './models';

/**
 * Content of the home page, edited from the panel ("Accueil du site").
 *
 * A single call shared by the sections of the page, and kept for the whole visit: coming
 * back to the home page shows the backdrop at once instead of an empty first screen.
 */
@Injectable({ providedIn: 'root' })
export class HomeContentService {
  private readonly state = toSignal(inject(ApiService).getHome(), {
    initialValue: API_LOADING as ApiState<HomeResponse>
  });

  /** `null` while loading, or when the API cannot be reached. */
  readonly hero = computed(() => this.state().data?.hero ?? null);
  readonly presentation = computed(() => this.state().data?.presentation ?? null);
}
