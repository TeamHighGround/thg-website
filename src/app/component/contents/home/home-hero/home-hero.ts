import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, viewChild
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { HomeContentService } from '../../../../core/api/home-content.service';
import { SiteSettingsService } from '../../../../core/api/site-settings.service';
import { shopLink } from '../../../../core/shop/shop-utils';

const STILL = 'assets/image/home/jersey.webp';
const ANIMATED_IMAGE = 'assets/image/home/jersey-loop.avif';

/**
 * First screen of the home page: the club jersey waving in front of a backdrop. The
 * backdrop and the link to the shop are edited from the panel ("Accueil du site").
 *
 * The server sends the still jersey; the browser then swaps it for the looping transparent
 * video, whose first frame is that same picture.
 */
@Component({
  selector: 'app-home-hero',
  imports: [RouterLink, TranslocoModule],
  templateUrl: './home-hero.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './home-hero.scss'
})
export class HomeHero {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  readonly still = signal(STILL);
  readonly animate = signal(false);
  readonly playing = signal(false);

  private readonly settings = inject(SiteSettingsService);
  private readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'fr' });

  readonly hero = inject(HomeContentService).hero;

  /** `null` while the shop is closed in the panel, or when the API cannot be reached. */
  readonly offer = computed(() => (this.settings.boutique().enabled ? this.hero() : null));
  readonly shopUrl = computed(() => shopLink(this.lang()));

  constructor() {
    // Browser only, once hydrated. Visitors who asked for less motion keep the still.
    afterNextRender(() => {
      this.freezeHeights();
      this.animate.set(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    });

    // A browser may refuse to autoplay (battery saver): the still simply stays.
    effect(() => {
      const video = this.video()?.nativeElement;
      if (!video) return;
      video.muted = true;
      video.play().catch(() => undefined);
    });
  }

  scrollToDiscover(): void {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('discover')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  }

  onPlaying(video: HTMLVideoElement): void {
    if (this.playing()) return;
    if (this.isTransparent(video)) this.playing.set(true);
    else this.useFallback();
  }

  /**
   * Phone browsers shrink their bars on scroll, which changes every viewport unit and would
   * move the page: the heights found on arrival are kept, until the phone is turned.
   */
  private freezeHeights(): void {
    if (!window.matchMedia('(pointer: coarse)').matches) return;

    const { style } = this.host.nativeElement;
    let width = 0;
    const measure = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;

      // 100vh is the height without the bars, which no property of `window` gives.
      const ruler = document.createElement('div');
      ruler.style.cssText = 'position:absolute;visibility:hidden;width:0;height:100vh';
      document.body.append(ruler);
      style.setProperty('--frozen-full-height', `${ruler.offsetHeight}px`);
      style.setProperty('--frozen-visible-height', `${window.innerHeight}px`);
      ruler.remove();
    };
    measure();
    window.addEventListener('resize', measure);
    this.destroyRef.onDestroy(() => window.removeEventListener('resize', measure));
  }

  /** Same loop as an animated image, for browsers that cannot show the video. */
  useFallback(): void {
    this.playing.set(false);
    this.animate.set(false);

    const loop = new Image();
    loop.onload = () => this.still.set(ANIMATED_IMAGE);
    loop.src = ANIMATED_IMAGE;
  }

  /**
   * Safari plays the video but drops its transparency, which would put the jersey in a
   * black box. The top left corner is always empty: an opaque pixel there gives it away.
   */
  private isTransparent(video: HTMLVideoElement): boolean {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    if (!context) return false;
    context.drawImage(video, 0, 0, 8, 8, 0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3] < 128;
  }
}
