# CLAUDE.md

Site public de la **Team High Ground** (teamhighground.fr) : Angular 22, rendu serveur
(SSR) à chaque requête, FR/EN. La vue d'ensemble des trois dépôts (API, site, panel),
le lancement local et le déploiement sont dans `../CLAUDE.md`.

## Git

- **Jamais de ligne `Co-Authored-By: Claude …`** (ni aucune autre mention de Claude) dans
  les messages de commit ou les descriptions de PR, sur ce dépôt comme sur `thg-api` et
  `thg-admin`.

## Langue

- **En anglais** : code (fichiers, composants, sélecteurs, fonctions, variables, types,
  clés de traduction), commentaires, messages de commit (`Add…`, `Fix…`), branches,
  workflows et jobs CI.
- **En français** : les textes du site dans `fr.json` (avec leur pendant dans `en.json`),
  les `CLAUDE.md` et la documentation (`README.md`).
- Le code existant en français (`selonLangue`, `etat`…) n'est pas renommé en masse : le
  nouveau code est en anglais ; un renommage se fait à la demande, dans un commit dédié.

## Commandes

```bash
npm start              # ng serve --open, http://localhost:4200 (proxy /api et /media → :4001)
npx ng build           # build de production : navigateur + serveur (dist/thg-website/server/server.mjs)
rm -rf .angular/cache  # en cas d'erreur SSR NG0400 après une mise à jour
```

- `npx ng build` est **la** vérification : il compile aussi les gabarits.
- Les specs (`npx ng test --watch=false`, Vitest) ne sont pas entretenues : 17 sur 21
  échouent faute de providers (HttpClient, Transloco). Ne pas s'y fier ; ne pas en ajouter
  sans les réparer.
- Node **24.15+** exigé par Angular 22 (préfixer le PATH, voir `../CLAUDE.md`).
- Le build affiche « Prerendered 0 static routes » : c'est normal, tout est en rendu serveur.
- Sans l'API (`thg-api` sur :4001), les pages s'affichent en mode dégradé — c'est voulu.

## Le contenu ne vit pas dans le code

Rosters, timeline, partenaires, ambassadeurs, postes (`/careers`), réseaux sociaux,
e-mail de contact et boutique sont **servis par l'API** et **administrés depuis le panel**
(`thg-admin`, admin.teamhighground.fr). Ne pas les recoder en dur, ni les remettre dans
les fichiers de traduction.

- **`../thg-api/docs/api-contract.md` fait foi** pour les trois dépôts : formes JSON, codes d'erreur,
  noms de routes. Toute route nouvelle s'y inscrit **avant** d'être codée.
- Les routes publiques acceptent `?lang=fr|en` et renvoient des textes **déjà résolus** :
  le site ne manipule jamais de suffixes `Fr`/`En`.
- Le site n'appelle **jamais** `/api/admin/*` ni `/api/auth/*` : en production, nginx les
  refuse (404) sur ce domaine. La session n'existe que sur le sous-domaine du panel, hors
  de portée des scripts tiers chargés ici (widgets X, Umami).

### Appeler l'API depuis un composant

Passer par `ApiService` (`src/app/core/api/`), jamais par une URL construite à la main :
le jeton `API_BASE_URL` fournit un préfixe **relatif dans le navigateur et absolu côté
SSR**, parce que le `fetch` de Node refuse les URL relatives. C'est l'erreur n°1 de
cette architecture.

- Chaque méthode renvoie un `ApiState<T>` (`loading` / `ready` / `error`) et ne peut pas
  échouer : **une API tombée dégrade l'affichage, elle ne casse jamais le rendu serveur.**
- Les méthodes dépendantes de la langue passent par `selonLangue()` : l'appel est rejoué
  à chaque changement de langue Transloco.
- Les types des réponses sont dans `models.ts` et recopient le contrat à l'identique.
- Les réglages globaux (`/api/settings`) se lisent via `SiteSettingsService`
  (`reseaux()`, `emailContact()`, `boutique()`), partagé par le footer, la page contact,
  la boutique et le JSON-LD : ne pas s'abonner une seconde fois à `getSettings()`.
- Modèle de composant : `component/contents/partners/partners.ts` ou `careers/careers.ts`
  (`toSignal(api.getXxx(), { initialValue: API_LOADING })` puis `computed()`).

## Rendu serveur et hydratation

Toutes les routes publiques et leurs variantes `/en` sont en **`RenderMode.Server`**
(`src/app/app.routes.server.ts`), même les pages au contenu figé : le footer affiche les
réseaux configurés dans le panel, un prérendu les figerait au moment du build. Le serveur
Node écoute sur le port 4000 (`src/server.ts`) ; en production il tourne dans le
conteneur `thg-web` (`Dockerfile`) et joint l'API par `API_INTERNAL_URL=http://api:4001`.

L'hydratation est activée (`provideClientHydration`). Conséquences :

- **Un composant qui manipule le DOM ou lance un timer doit être vérifié.** Un
  `setInterval` dans la zone Angular empêche l'application de se stabiliser et fait
  avorter l'hydratation (cas rencontré sur `partner-card`).
- Un composant qui injecte un script tiers a besoin de `ngSkipHydration` sur son nœud
  hôte (cas de `shared/tweet-embed`, qui intègre un post X via le script de X).
- Pour un contenu qui se déplie, préférer `<details>` natif à un état de composant :
  rien à réconcilier, et le texte reste dans le HTML servi (cas de `job-card`).
- Navigateur uniquement (`window`, `document`, `localStorage`, `navigator`,
  `getBoundingClientRect`, `setInterval`…) : protéger par
  `isPlatformBrowser(inject(PLATFORM_ID))`.

Le cache de transfert HTTP intégré d'Angular **ne peut pas** servir ici : il indexe sur
l'URL complète, or le serveur appelle `http://localhost:4001/api/…` et le navigateur
`/api/…`. `ApiService` gère donc son propre `TransferState`, indexé sur chemin +
paramètres. Ne pas le « simplifier » en réactivant `transferCache`.

Le contrôle qui compte : le HTML **brut** doit contenir les données
(`curl -s http://localhost:4200/teams/lol | grep -c Kitano` > 0). Une page qui s'affiche
bien dans le navigateur mais dont le HTML brut est vide est une régression grave (SEO,
aperçus de lien Discord/X).

## Routes

Définies dans `src/app/app.routes.ts`, dupliquées sous `/en` pour l'anglais. Les chemins
sont en anglais dans les deux langues.

`/` · `/about` · `/teams/lol` · `/teams/tft` · `/teams/ssbu` (cartes des équipes, chacune
ouvrant `/teams/<jeu>/<clé de l'équipe>` ; un seul composant, `teams/team-page`) · `/news` · `/partners` ·
`/ambassadors` · `/shop` (+ `/shop/:slug`, `/shop/cart`, `/shop/order/:id`) · `/contact` · `/careers` (« Nous rejoindre ») · `/legal-notice` ·
`/privacy-policy` · `/cookie-settings` (chargée à la demande)

### Ajouter une page

1. Composant dans `src/app/component/contents/<page>/` (`<page>.ts`, `.html`) ;
   sélecteur préfixé `app-`, composants autonomes, fichiers en kebab-case.
2. Route dans `app.routes.ts` **et** dans `app.routes.server.ts` (`<page>` et `en/<page>`,
   en `RenderMode.Server`).
3. Lien dans le header — **deux fois** : la pilule desktop et le menu mobile de
   `component/header/header.html` — et, si pertinent, dans le footer.
4. SEO : entrée dans `services/seo/routes-seo.config.ts` (FR et EN), libellé du fil
   d'Ariane dans `services/seo/json-ld.service.ts`, deux entrées dans `public/sitemap.xml`.
5. Traductions dans `src/assets/i18n/fr.json` **et** `en.json`.
6. Gabarit : reprendre l'en-tête de `contact.html` ou `careers.html`
   (`<section class="min-h-screen pt-12 pb-12 sm:pb-16 md:pb-20 lg:pb-28">`). Toutes les
   pages commencent à **48 px** sous le header, comme la boutique.

## Traductions (Transloco)

- Langues `fr` (défaut) et `en`. Fichiers : `src/assets/i18n/fr.json` et `en.json`.
  Le serveur les **importe à la compilation** (`transloco-loader.server.ts`) et le
  navigateur par `import()` dynamique (`transloco-loader.ts`) : le build en fait des
  chunks hachés, dont l'URL change à chaque modification. Ne pas revenir à un chargement
  HTTP de `assets/i18n/*.json` : une URL fixe restait en cache chez les visiteurs, qui
  voyaient d'anciens textes et des clés brutes après l'hydratation. Une clé modifiée exige
  de relancer le serveur de dev ou de rebuilder. `transloco.config.ts`
  (`public/assets/i18n/`) n'est utilisé par rien.
- Cache (`src/server.ts`) : un an (`immutable`) pour les seuls fichiers hachés
  (`main|chunk|polyfills|styles-XXXXXXXX`, `bundle-assets/`), `no-cache` pour le reste.
  En production, le bloc par extension de `thg-infra/nginx/thg.conf` impose encore un an
  aux images et polices, même non hachées.
- Format à respecter : JSON indenté de 2 espaces, **fins de ligne CRLF**, accents non
  échappés. Les fichiers ne contiennent que l'interface (titres, boutons, messages) :
  le contenu éditorial est en base.
- Toute clé ajoutée l'est dans les deux fichiers ; toute clé retirée du gabarit est
  supprimée des deux.
- Les deux fichiers ont **exactement la même arborescence** de clés : une section
  rangée ailleurs dans `en.json` s'affiche en clés brutes sur le site anglais (cas des
  mentions légales, corrigé en octobre 2026).

## Styles

- **Tailwind 4**, configuré dans `src/styles.css` (bloc `@theme` : couleurs `thgGreen`,
  `thgDark`) et branché par `@tailwindcss/postcss` (`.postcssrc.json`), comme le panel. Pas
  de `tailwind.config.js`. Garder `styles.css` en CSS : Tailwind 4 ne passe pas par Sass
  (les styles de composants restent en SCSS, sans `@apply`).
- **Pas de PrimeNG** (licence commerciale depuis la v22 ; absent aussi de `thg-admin` et `thg-hub`) :
  icônes PrimeIcons 7 (MIT), menu Équipes du header en `@angular/cdk/menu`, chips en
  simples `<span>` stylés (`partner-card`, `team-card`).
- Dans une barre où un enfant est en `absolute` (indicateur du header), utiliser `gap-*`
  et non `space-x-*` : en Tailwind 4, `space-x` met la marge à droite de chaque enfant
  sauf le dernier, l'élément absolu compris.
- Classes Tailwind dynamiques : les écrire **en entier** dans le code (pas de
  `'bg-' + couleur`), sinon Tailwind ne les génère pas. Exemples : `contact.ts`, `job-card.ts`.
- Cartes : `bg-white/2.5 rounded-[10px] border border-white/8
  hover:border-thgGreen/30`. Icônes : PrimeIcons (`pi pi-…`).
- Pas d'effet clignotant ou animé en boucle dans les pages (refusé par l'utilisateur).
  **Seule exception, demandée par lui** : le maillot qui ondule sur l'accueil (`home/home-hero`).
  Le HTML servi contient l'image fixe ; le navigateur la remplace par la vidéo transparente
  (`assets/video/jersey.webm`), ou par une image animée (`jersey-loop.avif`) quand il ne gère
  pas la transparence vidéo (Safari). Sources et scripts Blender : `../assets/Blender/`
  (`jersey-2026-2` pour le maillot, `home-desert` pour le décor).
- Contenu de l'accueil (image de fond, textes du bloc boutique, présentation du
  club ; pas le maillot, qui reste fixe) : réglé dans le panel (« Accueil du site »), lu par
  `HomeContentService`. Pas d'image de remplacement dans le code : sans image dans le
  panel, rien ne s'affiche à sa place (demande de l'utilisateur).

## Boutique (`component/contents/shop/`)

Boutique **faite maison** : catalogue, panier et suivi de commande sont servis par l'API
et gérés dans le panel ; HelloAsso ne sert qu'à **encaisser** (API Checkout). Plus
d'iframe HelloAsso.

- Pages : `/shop` (catalogue, `shop.ts`), `/shop/:slug` (fiche, `product/`),
  `/shop/cart` (panier et coordonnées, `cart/`, chargé à la demande),
  `/shop/order/:id?token=…` (retour de HelloAsso, `order/`, chargé à la demande).
  `cart` et `order` sont déclarés **avant** `:slug` dans `app.routes.ts`.
- Catalogue et fiche passent par `ApiService` (`getShop`, `getShopProduct`) : rendus
  côté serveur, ils sont dans le HTML brut. Le prix affiché n'est qu'indicatif : l'API
  recalcule tout au paiement.
- Le panier (`core/shop/cart.service.ts`) vit dans le `localStorage` et n'existe pas côté
  serveur : il est restauré dans un `afterNextRender` (`cart.restore()`), jamais avant,
  sinon l'hydratation échoue (pastille du header, pages boutique).
- Paiement : `ShopCheckoutService.checkout()` crée la commande, puis
  `window.location.href = redirectUrl` (page HelloAsso, valable 15 min). HelloAsso
  renvoie sur `/shop/order/:id?token=…` (succès, `&error=1` en cas d'échec) ou sur
  `/shop/cart?cancel=<id>&token=…` (retour sans payer : la commande est annulée pour
  rendre le stock, le panier est gardé).
- La page de commande ne croit pas le `code=succeeded` de HelloAsso : elle interroge
  l'API (qui revérifie auprès de HelloAsso) et réessaie toutes les 3 s tant que la
  commande est `pending`, minuteur hors zone Angular. Le jeton de commande n'est lu
  que dans le navigateur.
- Montants en centimes, affichés par le pipe `price` (`core/shop/shop-utils.ts`).
  Liens internes : `shopLink(lang, …)`, qui ajoute `/en` sur le site anglais.
- `/api/settings` ne donne plus que `shop.enabled` (boutique ouverte **et** HelloAsso
  configuré sur l'API).

### Comptes clients (`component/contents/account/`, `core/account/`)

Facultatifs : l'achat sans compte reste possible. Connexion **sans mot de passe** par
un lien reçu par e-mail (`/account`, puis `/account/login?token=…`).
Ils n'ont rien à voir avec les comptes du panel ni ceux du hub.

- `/account/login` **ne consomme jamais le lien tout seul** : il affiche l'e-mail du
  lien (`POST /api/account/verify/preview`) et ne se connecte qu'au clic sur « Me
  connecter ». Sinon un lien envoyé par quelqu'un d'autre connecterait le visiteur au
  compte de cette personne (ses commandes partiraient vers elle), et les antivirus de
  messagerie qui ouvrent les liens les épuiseraient.
- Umami est chargé avec `data-exclude-search="true"` : les jetons de commande et de
  connexion, passés en paramètre d'adresse, ne doivent jamais finir dans les statistiques.
- `AccountService` ne vit que dans le navigateur : session vérifiée après l'hydratation,
  jamais pendant le rendu serveur. Le cookie `thg_customer` est `httpOnly` ; l'indice
  `thg-shop-signed-in` (localStorage) évite d'interroger l'API pour chaque visiteur
  (`loadIfRemembered()`, appelé par le header).
- Connecté, le panier est fusionné avec celui du compte puis enregistré à chaque
  changement (`PUT /api/account/cart`) ; à la déconnexion, le panier local est vidé.
- Le panier pré-remplit les coordonnées du client connecté et propose « Se connecter »
  (avec `returnTo=/shop/cart`) aux autres.
- `returnTo` n'est suivi que s'il commence par `/` : jamais de redirection externe.

## SEO

Services dans `src/app/services/seo/` : `seo.service.ts` (balises meta, Open Graph,
Twitter Cards), `json-ld.service.ts` (Organization, BreadcrumbList, SportsTeam),
`routes-seo.config.ts` (configuration par route, FR/EN). Fichiers statiques :
`public/robots.txt` et `public/sitemap.xml` (hreflang FR/EN).
