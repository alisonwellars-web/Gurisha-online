# Gurisha Online MVP

A mobile-first, multi-shop storefront and seller control centre for GitHub Pages + Supabase. Hirwa Shop (`hirwa-shop`) is the first demo shop.

## Included

- `index.html` — platform landing page
- `shop.html?shop=hirwa-shop` — public storefront for one shop only
- `seller.html` — seller sign-in and control centre (email magic link for this MVP; paid SMS OTP is deferred)
- `order.html` — secure order-specific payment proof upload
- `app.js`, `styles.css` — application logic and responsive UI
- `config.js` — Supabase project URL and anon/public key (safe to expose when RLS is correctly configured)
- `sql/01-safe-mvp-setup.sql` — additive/re-runnable Supabase setup; no DROP statements and no destructive table resets

## 1. Configure Supabase

1. Open your existing **Gurisha-online** Supabase project.
2. Go to **Project Settings → API** (or API Keys, depending on the dashboard version).
3. Copy the **Project URL** and the **anon/public** key (sometimes shown as `publishable`). Never copy the `service_role` or secret key.
4. Open `config.js` and replace the two placeholders:

```js
window.GURISHA_CONFIG = {
  SUPABASE_URL: 'https://YOUR-PROJECT-REF.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-OR-PUBLISHABLE-KEY'
};
```

5. In Supabase SQL Editor, create a **new query**, paste the complete contents of `sql/01-safe-mvp-setup.sql`, and run it once. It is designed to be re-runnable and does not drop existing data or policies. If it stops with a schema compatibility error, do not bypass it; inspect the existing table columns first.
6. In **Authentication → URL Configuration**, set the Site URL to:
   `https://alisonwellars-web.github.io/Gurisha-online/`
   Add this redirect URL to the allowed redirect list:
   `https://alisonwellars-web.github.io/Gurisha-online/seller.html`
7. In **Authentication → Sign In / Providers**, keep Email enabled. SMS Phone OTP is not needed for this MVP.

## 2. Upload to the existing GitHub repository

Repository: `https://github.com/alisonwellars-web/Gurisha-online`

1. Open the repository and choose the `main` branch.
2. Upload/replace `index.html` with the package's `index.html`.
3. Upload the remaining root files: `shop.html`, `seller.html`, `order.html`, `app.js`, `styles.css`, `config.js`, and `README.md`.
4. Create a folder named `sql` and upload `01-safe-mvp-setup.sql` inside it.
5. Commit the changes to `main`.
6. GitHub Pages should redeploy from `main` / root. Visit:
   `https://alisonwellars-web.github.io/Gurisha-online/`

## 3. Link Hirwa Shop seller account

The existing Hirwa Shop record should remain linked to its current `owner_id`. The app looks up the shop by the authenticated user's `auth.uid()` in `shops.owner_id`.

The account that was used when Hirwa Shop was created must be the account used for seller sign-in. The current pilot seller email was `wellarsmvuyekure66@gmail.com` in the project setup notes. Use that email to request the secure sign-in link. Do not change the shop's owner UUID just to make login work.

If the email sign-in link returns to the site but says no shop is linked, check that the Supabase Auth user's UID matches `shops.owner_id`. Do not insert into `auth.users` or `public.users` manually.

## 4. Publish Hirwa Shop

1. Sign in at `/seller.html` using the email linked to the Hirwa Shop owner account.
2. Open **My shop**.
3. Confirm the shop name, WhatsApp number, phone and contact email.
4. Select the seller's preferred language.
5. Add a delivery message, e.g. `Shop with us from home — we deliver anywhere in Rwanda.`
6. Tick **Publish my shop** and save.
7. Add products (shoes, clothes, handbags and accessories) under **Products**.
8. Share the public link:
   `https://alisonwellars-web.github.io/Gurisha-online/shop.html?shop=hirwa-shop`

## 5. MVP workflow and limitations

- Customers browse one shop at a time and place a guest order. They are not shown other shops.
- Stock and prices are checked server-side when an order is created.
- Customers receive a private order link containing an unguessable token and can upload a payment receipt to private Supabase Storage.
- Sellers review payment proofs and must manually approve/reject payments. A screenshot never marks an order as paid automatically.
- Sellers can update order status and print a basic invoice/order receipt from the dashboard.
- WhatsApp handoff is a pre-filled `wa.me` message opened by the customer's browser. Fully automatic WhatsApp notifications require Meta WhatsApp Business Platform credentials and a server-side integration; they are not enabled in this MVP.
- Direct Mobile Money/bank payment processing is not connected. Payment is manually verified by the seller.
- Customer self-service delivery confirmation, downloadable invoice links and platform-owner multi-shop administration are next-stage features. The present MVP includes seller-level product/order/payment/delivery status controls.
- The language preference selector is included. Product names/descriptions are supplied by each seller; complete translation of every seller-authored field is not automatic.

## Safety notes

- Do not add a Supabase `service_role` key to browser files or GitHub.
- Keep RLS enabled on all business tables.
- Test with a low-value sample order before publishing real products.
- Never treat an uploaded receipt image as proof that money has arrived; reconcile it against the seller's actual MoMo/bank account.
- The SQL is additive. It deliberately does not delete or replace existing tables, records, or policies.
