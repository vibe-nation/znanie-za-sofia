import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, of, tap } from 'rxjs';

export interface GithubStats {
  stars: number;
}

interface CachedStats extends GithubStats {
  at: number;
}

const STORAGE_KEY = 'znanie-za-sofia.githubStats';
/* The unauthenticated GitHub API allows 60 requests an hour per address, so a
   reader moving between pages asks it at most once an hour. */
export const GITHUB_STATS_TTL_MS = 60 * 60 * 1000;

/** `https://github.com/owner/repo` → `https://api.github.com/repos/owner/repo`. */
export function githubApiUrl(repoUrl: string): string {
  return repoUrl.replace(/^https:\/\/github\.com\//, 'https://api.github.com/repos/').replace(/\/+$/, '');
}

/** The cached count, or null when there is none, or it is malformed or older than the TTL. */
export function parseCachedStats(raw: string | null, now: number): GithubStats | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as Partial<CachedStats>;
    if (typeof c.stars !== 'number' || typeof c.at !== 'number') return null;
    if (now - c.at > GITHUB_STATS_TTL_MS || c.at > now) return null;
    return { stars: c.stars };
  } catch {
    return null;
  }
}

/* localStorage throws rather than returning null when it is unavailable
   (privacy modes, blocked storage), so every access is guarded. */
function readCache(): GithubStats | null {
  try {
    return parseCachedStats(localStorage.getItem(STORAGE_KEY), Date.now());
  } catch {
    return null;
  }
}

function writeCache(stats: GithubStats): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stats, at: Date.now() }));
  } catch {
    /* Nothing to do: the next page asks the API again. */
  }
}

@Injectable({ providedIn: 'root' })
export class GithubStatsService {
  private readonly http = inject(HttpClient);

  /** Star count of the repository. Call it in the browser only, so the
      prerendered pages do not carry a count from the day they were built. */
  get(repoUrl: string): Observable<GithubStats> {
    const cached = readCache();
    if (cached) return of(cached);
    return this.http
      .get<{ stargazers_count: number }>(githubApiUrl(repoUrl))
      .pipe(
        map((r) => ({ stars: r.stargazers_count })),
        tap(writeCache),
      );
  }
}
