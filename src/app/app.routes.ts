import { Routes } from '@angular/router';
import { Home } from './component/contents/home/home';
import { About } from './component/contents/about/about';
import { TeamPage } from './component/contents/teams/team-page/team-page';
import { News } from './component/contents/news/news';
import { Contact } from './component/contents/contact/contact';
import { TranslocoResolver } from './transloco/transloco.resolver';
import { LegalNotice } from './component/contents/legal-notice/legal-notice';
import { PrivacyPolicy } from './component/contents/privacy-policy/privacy-policy';
import { Ambassadors } from './component/contents/ambassadors/ambassadors';
import { Partners } from './component/contents/partners/partners';
import { ShopComponent } from './component/contents/shop/shop';
import { ShopProductPage } from './component/contents/shop/product/product';
import { Careers } from './component/contents/careers/careers';

const contentRoutes: Routes = [
  { path: '', component: Home },
  { path: 'about', component: About },
  { path: 'teams/lol', component: TeamPage, data: { game: 'lol' } },
  { path: 'teams/lol/:team', component: TeamPage, data: { game: 'lol' } },
  { path: 'teams/tft', component: TeamPage, data: { game: 'tft' } },
  { path: 'teams/tft/:team', component: TeamPage, data: { game: 'tft' } },
  { path: 'teams/ssbu', component: TeamPage, data: { game: 'ssbu' } },
  { path: 'teams/ssbu/:team', component: TeamPage, data: { game: 'ssbu' } },
  { path: 'news', component: News },
  { path: 'partners', component: Partners },
  { path: 'ambassadors', component: Ambassadors },
  { path: 'shop', component: ShopComponent },
  // `cart` et `order` avant `:slug`, sinon ils seraient pris pour des produits.
  { path: 'shop/cart', loadComponent: () => import('./component/contents/shop/cart/cart').then(m => m.ShopCartPage) },
  { path: 'shop/order/:id', loadComponent: () => import('./component/contents/shop/order/order').then(m => m.ShopOrderPage) },
  { path: 'shop/:slug', component: ShopProductPage },
  // Compte client de la boutique : affiché dans le navigateur uniquement.
  { path: 'account', loadComponent: () => import('./component/contents/account/account').then(m => m.AccountPage) },
  { path: 'account/login', loadComponent: () => import('./component/contents/account/login/login').then(m => m.AccountLoginPage) },
  { path: 'contact', component: Contact },
  { path: 'careers', component: Careers },
  { path: 'legal-notice', component: LegalNotice },
  { path: 'privacy-policy', component: PrivacyPolicy },
  { path: 'cookie-settings', loadComponent: () => import('./component/cookie-settings/cookie-settings').then(m => m.CookieSettingsComponent) },
];

export const routes: Routes = [
  // French routes (default)
  {
    path: '',
    resolve: { transloco: TranslocoResolver },
    data: { lang: 'fr' },
    children: contentRoutes
  },
  // English routes
  {
    path: 'en',
    resolve: { transloco: TranslocoResolver },
    data: { lang: 'en' },
    children: contentRoutes
  },
  { path: '**', redirectTo: '' }
];
