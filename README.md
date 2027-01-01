# AppayonKori – Catering Service Management Platform (Server)

Express 5 and MongoDB API for AppayonKori, Assignment-10 / CAT_0015.

## Live endpoints

- Frontend: https://appayonkori-client.vercel.app/
- Backend: https://appayonkoriserverside.vercel.app/
- Health: https://appayonkoriserverside.vercel.app/api/health
- Packages: https://appayonkoriserverside.vercel.app/api/packages?limit=6

## Environment variables

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `DB_NAME` | Database name (`appayonkori`) |
| `CLIENT_URL` | Canonical frontend origin used by CORS, JWT issuer/audience and payment redirects |
| `SERVER_URL` | Public backend origin used to construct SSLCommerz callback URLs |
| `CORS_ALLOWED_ORIGINS` | Optional comma-separated extra browser origins for CORS only; it does not change the JWT issuer |
| `SSLCOMMERZ_STORE_ID` | SSLCommerz sandbox/live Store ID |
| `SSLCOMMERZ_STORE_PASS` | SSLCommerz sandbox/live Store Password |
| `SSLCOMMERZ_IS_LIVE` | `false` for sandbox; `true` only with real live merchant credentials |
| `GEMINI_API_KEY` | Gemini API credential |
| `GEMINI_MODEL` | Gemini model name |

`CLIENT_URL` and `SERVER_URL` must be public HTTPS origins without trailing slashes in production. `CLIENT_URL` must remain one canonical frontend origin because Better Auth signs JWTs with that issuer/audience.

## SSLCommerz callbacks

The backend derives callback addresses from `SERVER_URL`:

- Success: `/api/payments/success`
- Fail: `/api/payments/fail`
- Cancel: `/api/payments/fail`
- IPN: `/api/payments/ipn`

Configure the SSLCommerz **sandbox** merchant store's IPN listener as:

`https://appayonkoriserverside.vercel.app/api/payments/ipn`

The server also sends this IPN address as `ipn_url` when creating a payment session. Use sandbox Store ID/Password and keep `SSLCOMMERZ_IS_LIVE=false` during development. Never expose payment credentials in frontend variables.

## API features

- Public packages, details, categories and reviews.
- Search/filter/sort/paginate package listing.
- Customer booking requests and pending cancellation.
- Manager package management and booking progress.
- Admin user/role management, category management and moderation.
- SSLCommerz pay-after-service payment initiation, atomic per-booking lock, and server-side callback validation.
- Server-side booking total normalization and BDT amount bounds before sending payment requests.
- Dashboard analytics and Gemini catering assistant.
- `GET /api/health` checks MongoDB connectivity.

## Local development

1. Install Node.js 24.x.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and add private values.
4. Run `npm run dev`.

## Seed setup

Register admin and manager/operator accounts through the frontend first. The seed script does not create users or passwords. It promotes `admin@appayonkori.com` and `manager@appayonkori.com`, then inserts the six sample packages.

```bash
npm run seed
```

Only run the seed script after confirming `.env` points to the intended database.

## Tests

```bash
npm test
npm run check
```

Never commit `.env`, database credentials, API keys or payment secrets.
