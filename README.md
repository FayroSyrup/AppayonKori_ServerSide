# AppayonKori – Catering Service Management Platform (Server)

Express 5 and MongoDB API for the AppayonKori catering platform.

## Local development

1. Install Node.js 22 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill in the private values.
4. Run `npm run dev`; the API listens on `http://localhost:8000`.

## Environment variables

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `DB_NAME` | MongoDB database name (`appayonkori`) |
| `CLIENT_URL` | Frontend origin allowed by CORS and used for payment redirects |
| `SERVER_URL` | Public backend origin used by SSLCommerz callbacks |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASS` | SSLCommerz sandbox/live credentials |
| `SSLCOMMERZ_IS_LIVE` | Keep `false` for sandbox; set `true` only for live payments |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini credentials for the AI assistant |

Never commit `.env`, database credentials, API keys or payment secrets.

## API features

- Public package listing, search/filtering, details and categories.
- Customer booking requests and customer cancellation while pending.
- Manager package management and booking status progression.
- Admin user/role management, category management and moderation.
- User profile updates and customer reviews.
- SSLCommerz payment initiation after event completion and server-side callback validation.
- Dashboard analytics and Gemini-powered catering assistant.
- `GET /api/health` checks the MongoDB connection.

Roles stored in the database are `customer`, `manager` and `admin`. The manager role is presented as **Operator** in the assignment submission.

## Seed setup

Register the admin, manager/operator and customer accounts through the frontend first. The seed script does not create users or passwords. It promotes the accounts with the email addresses `admin@appayonkori.com` and `manager@appayonkori.com`, then adds six sample catering packages and their categories:

```bash
npm run seed
```

## Deployment

The included `vercel.json` deploys the Express entry point in `server.js`. Configure the environment variables in Vercel before deployment. Set `CLIENT_URL` to the deployed frontend origin and `SERVER_URL` to the deployed backend origin, both without trailing slashes. After the first deployment, set `SERVER_URL` to the assigned backend domain and redeploy.
