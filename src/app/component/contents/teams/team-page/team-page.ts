import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoModule } from '@jsverse/transloco';
import { map } from 'rxjs';

import { TeamCard } from '../team-card/team-card';
import { TweetEmbed } from '../../../shared/tweet-embed/tweet-embed';
import { ApiService } from '../../../../core/api/api.service';
import { API_LOADING, ApiState } from '../../../../core/api/api-state';
import { Media, Role, Team, TeamsResponse } from '../../../../core/api/models';

/** Games with a page on the site; the slug is given by the route (`data.game`). */
export type TeamGame = 'lol' | 'tft' | 'ssbu';

/** What the page shows once the teams are loaded. */
type TeamPageView = 'empty' | 'cards' | 'team' | 'notFound';

/**
 * Teams of one game, as managed in the panel.
 *
 * - `/teams/<game>`: one tall card per team, each opening the team's page. A
 *   game with a single team shows that team directly, and a game without any
 *   published team a short default text inviting players to get in touch.
 * - `/teams/<game>/<team key>`: the team itself (presentation, posts, roster).
 */
@Component({
  selector: 'app-team-page',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslocoModule, TeamCard, TweetEmbed],
  templateUrl: './team-page.html',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class TeamPage {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);

  readonly game: TeamGame = this.route.snapshot.data['game'] ?? 'lol';

  /** Absolute link to the game page, `/en` prefix included on the English site. */
  readonly gameLink =
    (this.route.snapshot.pathFromRoot.some((r) => r.routeConfig?.path === 'en') ? '/en' : '') +
    `/teams/${this.game}`;

  /** Key of the team in the address, `null` on the game page. */
  private readonly teamKey = toSignal(this.route.paramMap.pipe(map((params) => params.get('team'))), {
    initialValue: this.route.snapshot.paramMap.get('team')
  });

  /** `GET /api/teams?game=<slug>`, replayed on every language change. */
  readonly state = toSignal(this.api.getTeams(this.game), {
    initialValue: API_LOADING as ApiState<TeamsResponse>
  });

  readonly teams = computed<Team[]>(() => this.state().data?.teams ?? []);

  private readonly rolesByKey = computed(
    () => new Map<string, Role>((this.state().data?.roles ?? []).map((role) => [role.key, role]))
  );

  /** Team on display: the one in the address, or the only team of the game. */
  readonly shownTeam = computed<Team | null>(() => {
    const teams = this.teams();
    const key = this.teamKey();
    if (key) return teams.find((team) => team.key === key) ?? null;
    return teams.length === 1 ? teams[0] : null;
  });

  readonly view = computed<TeamPageView | null>(() => {
    if (this.state().status !== 'ready') return null;
    if (this.shownTeam()) return 'team';
    if (this.teamKey()) return 'notFound';
    return this.teams().length ? 'cards' : 'empty';
  });

  /**
   * A card visual (portrait) fills the card; a wide logo uploaded before the
   * cards existed is shown centred with the team name instead of being cropped.
   */
  isTallVisual(media: Media): boolean {
    return media.height > media.width;
  }

  /** Icon path (or PrimeIcons class) of a role, handed as is to `app-team-card`. */
  readonly getRoleIcon = (role: string): string =>
    this.rolesByKey().get(role)?.iconPath ?? 'pi-user';
}
