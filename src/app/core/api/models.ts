import { SocialLinks } from '../../component/shared/social-links/social-links.interface';

/**
 * Modèles TypeScript des réponses publiques de l'API THG.
 *
 * Ces types recopient à l'identique les formes JSON figées dans
 * `thg-api/docs/api-contract.md`. Toute divergence est un bug : le contrat fait foi.
 *
 * Rappel de deux conventions du contrat :
 * - les routes publiques renvoient les textes DÉJÀ résolus dans la langue
 *   demandée (`?lang=fr|en`) : aucun suffixe `Fr`/`En` ne remonte jamais ici ;
 * - un champ média absent vaut `null`, jamais `undefined`.
 */

/** Image servie par l'API sous `/media/<filename>`. */
export interface Media {
  id: string;
  url: string;
  /** Largeur intrinsèque, déduite à l'upload. Sert à réserver l'espace. */
  width: number;
  /** Hauteur intrinsèque, déduite à l'upload. Sert à réserver l'espace. */
  height: number;
  /** Texte alternatif, résolu selon `lang`. */
  alt: string;
}

// ── Équipes ───────────────────────────────────────────────────────────────────

/** Jeu auquel une liste d'équipes se rattache. */
export interface Game {
  slug: string;
  name: string;
  /** Text shown while the game has no published team; `null` = the site's default text. */
  emptyText: string | null;
}

/**
 * Rôle d'un membre d'équipe. Remplace les maps `getRoleIcon` / `getRoleColor`
 * qui étaient codées en dur dans `lol.ts`.
 */
export interface Role {
  key: string;
  label: string;
  /** Chemin d'icône (`assets/...svg`) ou classe PrimeIcons (`pi-briefcase`). */
  iconPath: string;
  colorClass: string;
}

/** Joueur ou membre du staff. */
export interface TeamMember {
  id: string;
  name: string;
  /** Correspond à `Role.key`. */
  role: string;
  image: Media | null;
  socialLinks?: SocialLinks;
}

export interface Team {
  id: string;
  key: string;
  name: string;
  /** Texte de présentation, résolu dans la langue demandée. */
  description: string | null;
  logo: Media | null;
  rosterImage: Media | null;
  /** X (Twitter) post URLs to embed under the description, in display order. */
  tweets: string[];
  players: TeamMember[];
  staff: TeamMember[];
}

/** `GET /api/teams?game=<slug>&lang=<lang>` */
export interface TeamsResponse {
  /** `null` when the game does not exist (yet) in the API: see `ApiService.getTeams`. */
  game: Game | null;
  roles: Role[];
  teams: Team[];
}

// ── Timeline ──────────────────────────────────────────────────────────────────

export interface TimelineMilestone {
  id: string;
  slug: string;
  dateLabel: string;
  title: string;
  description: string;
  /** Non-`null` remplace l'ancien booléen `hasResult`. */
  result: string | null;
  image: Media | null;
  roster: string[];
  hasBadge: boolean;
}

export interface TimelineChapter {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  milestones: TimelineMilestone[];
}

/** `GET /api/timeline?lang=<lang>` */
export interface TimelineResponse {
  chapters: TimelineChapter[];
}

// ── Partenaires & ambassadeurs ────────────────────────────────────────────────

/** Nature d'une entrée : partenaire de l'association ou ambassadeur. */
export type PartnerKind = 'partner' | 'ambassador';

export interface PartnerEntry {
  id: string;
  name: string;
  types: string[];
  description: string;
  images: Media[];
  socialMedia?: SocialLinks;
}

/** `GET /api/partners?kind=<kind>&lang=<lang>` */
export interface PartnersResponse {
  entries: PartnerEntry[];
}

// ── Actualités ────────────────────────────────────────────────────────────────

export interface NewsPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover: Media | null;
  /** Date ISO 8601. */
  publishedAt: string;
}

/** `GET /api/news/:slug` — identique à `NewsPost` plus le corps en markdown. */
export interface NewsPostDetail extends NewsPost {
  body: string;
}

/** `GET /api/news?lang=<lang>&page=<n>&pageSize=<n>` */
export interface NewsListResponse {
  items: NewsPost[];
  page: number;
  pageSize: number;
  total: number;
}

// ── Réglages du site ──────────────────────────────────────────────────────────

/** Réseaux sociaux de l'association. Une clé absente = réseau non renseigné. */
export interface SiteSocialLinks {
  twitter?: string;
  instagram?: string;
  discord?: string;
}

/** Boutique HelloAsso. `url` ne vaut une adresse que boutique ouverte. */
/** Boutique ouverte (réglée dans le panel et liaison HelloAsso configurée). */
export interface SiteShop {
  enabled: boolean;
}

/** `GET /api/settings` */
export interface SiteSettingsResponse {
  socialLinks: SiteSocialLinks;
  /** Adresse de contact de l'association, `null` si non renseignée. */
  contactEmail: string | null;
  shop: SiteShop;
}

// ── Home page ─────────────────────────────────────────────────────────────────

/** First screen of the home page, edited from the panel. */
export interface HomeHeroContent {
  background: Media | null;
  /** Portrait screens; `null`: `background` is cropped. */
  backgroundMobile: Media | null;
  /** Text and button leading to the shop, shown while it is open. */
  offerLabel: string | null;
  orderLabel: string;
}

/** Club presentation under the hero, edited from the panel. */
export interface HomePresentation {
  title: string;
  /** End of the title, shown in green. */
  highlight: string | null;
  paragraphs: string[];
  /** `null`: the text is shown without a photo. */
  image: Media | null;
}

/** `GET /api/home` */
export interface HomeResponse {
  hero: HomeHeroContent;
  presentation: HomePresentation | null;
}

// ── Recrutement (page « Nous rejoindre ») ─────────────────────────────────────

/**
 * `opening` : besoin ponctuel (bloc « On recrute ») ·
 * `always_open` : candidatures acceptées toute l'année, même effectif complet.
 */
export type JobCategory = 'opening' | 'always_open';

/** Jeux pratiqués par le club. */
export type JobGame = 'lol' | 'tft' | 'ssbu';

export interface JobOpening {
  id: string;
  category: JobCategory;
  games: JobGame[];
  title: string;
  summary: string | null;
  description: string | null;
  /** Une phrase par élément ; vide si non renseigné. */
  missions: string[];
  profile: string[];
  tags: string[];
  /** Formulaire de candidature ; `null` → le site propose l'e-mail de contact. */
  applyUrl: string | null;
}

/** `GET /api/jobs?lang=<lang>` */
export interface JobsResponse {
  openings: JobOpening[];
}

// ── Erreurs ───────────────────────────────────────────────────────────────────

/** Corps d'erreur commun à toutes les routes de l'API. */
export interface ApiErrorBody {
  error: {
    code: string;
    /** En français, lisible par un humain : affichable tel quel. */
    message: string;
    details?: { field: string; message: string }[];
  };
}

// ── Boutique ──────────────────────────────────────────────────────────────────

/** Taille ou déclinaison d'un produit. Le stock exact n'est jamais exposé. */
export interface ShopVariant {
  id: string;
  label: string;
  available: boolean;
}

/** Texte de personnalisation saisi par l'acheteur (flocage…). */
export interface ShopField {
  key: string;
  label: string;
  required: boolean;
  maxLength: number;
  /** Supplément par exemplaire quand le champ est rempli ; 0 = gratuit. */
  priceCents: number;
}

/** Produit de la boutique ; montants en centimes TTC. */
export interface ShopProduct {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  priceCents: number;
  images: Media[];
  variants: ShopVariant[];
  fields: ShopField[];
  /** Modes de remise propres à l'article ; au moins un est proposé. */
  delivery: ShopProductDelivery;
  available: boolean;
}

export interface ShopProductDelivery {
  pickup: boolean;
  shipping: boolean;
  /** Prix de la livraison de cet article, compté une fois par commande ; 0 sans livraison. */
  shippingCents: number;
}

/** `GET /api/shop` */
export interface ShopResponse {
  open: boolean;
  /** Modalités du retrait en main propre, communes à tous les articles. */
  pickupDetails: string | null;
  products: ShopProduct[];
}

export type ShopDeliveryMethod = 'pickup' | 'shipping';

export interface ShopAddress {
  line1: string;
  line2: string | null;
  zipCode: string;
  city: string;
  country: string;
}

/** Corps de `POST /api/shop/checkout`. */
export interface ShopCheckoutRequest {
  lang: string;
  lines: {
    productId: string;
    variantId: string | null;
    quantity: number;
    customization: Record<string, string>;
    delivery: ShopDeliveryMethod;
  }[];
  customer: { firstName: string; lastName: string; email: string; phone: string | null };
  /** Obligatoire dès qu'une ligne est livrée. */
  address: ShopAddress | null;
  note: string | null;
  /** Code promo saisi dans le panier ; `null` : aucun. */
  promoCode: string | null;
}

/** `POST /api/shop/promo` : code valable et articles auxquels il s'applique. */
export interface ShopPromo {
  code: string;
  percentOff: number;
  productIds: string[];
}

export interface ShopCheckoutResponse {
  orderId: string;
  reference: string;
  token: string;
  redirectUrl: string;
}

export type ShopOrderStatus = 'pending' | 'paid' | 'fulfilled' | 'cancelled' | 'refunded';

/** `GET /api/shop/orders/:id?token=…` */
export interface ShopOrder {
  id: string;
  reference: string;
  status: ShopOrderStatus;
  createdAt: string;
  paidAt: string | null;
  /** Adresse de livraison, `null` si aucun article n'est livré. */
  address: ShopAddress | null;
  lines: {
    name: string;
    variant: string | null;
    quantity: number;
    delivery: ShopDeliveryMethod;
    /** Personnalisations payantes comprises. */
    unitPriceCents: number;
    /** Réduction du code promo sur toute la ligne. */
    discountCents: number;
    customization: { label: string; value: string; priceCents: number }[];
  }[];
  /** Avant réduction. */
  itemsCents: number;
  promoCode: string | null;
  promoPercent: number | null;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
}

// ── Comptes clients de la boutique ───────────────────────────────────────────

/** `GET /api/account` — compte client (distinct des comptes du panel). */
export interface Customer {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  address: ShopAddress | null;
  createdAt: string;
}

/** Corps de `PATCH /api/account`. */
export interface CustomerUpdate {
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  address?: ShopAddress | null;
}
