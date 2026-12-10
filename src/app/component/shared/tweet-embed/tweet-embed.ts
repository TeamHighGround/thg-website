import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  inject,
  input
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

declare global {
  interface Window {
    twttr?: {
      widgets: {
        load: (element?: HTMLElement) => void;
      };
    };
  }
}

const WIDGETS_SCRIPT_URL = 'https://platform.twitter.com/widgets.js';

/**
 * One X (Twitter) post, embedded with X's own `widgets.js`.
 *
 * The server renders a link inside a `<blockquote>`; in the browser,
 * `widgets.js` swaps it for an iframe Angular never rendered, so hydration must
 * skip this subtree. `ngSkipHydration` only works on a component host, hence
 * this small component.
 */
@Component({
  selector: 'app-tweet-embed',
  standalone: true,
  // Until widgets.js swaps the blockquote for the post, a quiet placeholder is
  // shown instead of the bare address. It stays a link to the post, so the
  // post can still be opened if X's script is blocked.
  template: `
    <blockquote class="twitter-tweet" data-theme="dark" data-dnt="true">
      <a class="placeholder" [href]="embedUrl()" target="_blank" rel="noopener">
        <i class="pi pi-twitter" aria-hidden="true"></i>
        <span class="sr-only">{{ embedUrl() }}</span>
      </a>
    </blockquote>
  `,
  styles: `
    :host {
      display: block;
      min-height: 300px;
    }
    blockquote {
      margin: 0;
    }
    .placeholder {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 300px;
      border: 1px solid rgb(255 255 255 / 0.08);
      border-radius: 12px;
      background: rgb(255 255 255 / 0.025);
      color: rgb(255 255 255 / 0.25);
      font-size: 1.75rem;
      transition: color 0.2s;
    }
    .placeholder:hover {
      color: rgb(255 255 255 / 0.5);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    :host ::ng-deep .twitter-tweet {
      margin-left: auto !important;
      margin-right: auto !important;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { ngSkipHydration: 'true' }
})
export class TweetEmbed implements AfterViewInit {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Post address, `x.com` or `twitter.com`. */
  readonly url = input.required<string>();

  /** `widgets.js` only recognises `twitter.com` links. */
  readonly embedUrl = computed(() =>
    this.url().replace(/^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//, 'https://twitter.com/')
  );

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const render = () => window.twttr?.widgets.load(this.host.nativeElement);

    if (window.twttr?.widgets) {
      render();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${WIDGETS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', render);
      return;
    }

    const script = document.createElement('script');
    script.src = WIDGETS_SCRIPT_URL;
    script.async = true;
    script.setAttribute('charset', 'utf-8');
    script.addEventListener('load', render);
    document.body.appendChild(script);
  }
}
