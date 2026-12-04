This is the FlowPay Next.js frontend, bootstrapped with official `create-next-app`.

## Getting Started

Install dependencies from the repository root with `pnpm install`. Start local
PostgreSQL and apply the API migrations. In the root `.env`, set
`BETTER_AUTH_URL=http://127.0.0.1:3000` so the auth service trusts the browser's
origin. Start the servers in separate terminals from the repository root:

```bash
pnpm --filter @flowpay/api dev
pnpm --filter @flowpay/web dev --hostname 127.0.0.1 --port 3000
```

Open [FlowPay on port 3000](http://127.0.0.1:3000/login) and use an existing
development account. The browser calls same-origin API paths. Next.js rewrites
those requests to Express at `http://127.0.0.1:3001` by default. Set
`FLOWPAY_API_ORIGIN` in the web server environment when building or developing
against a different Express origin.

The root route redirects to `/dashboard`. Merchant pages live under
`src/app/(merchant)` and share one layout. It loads the user and company list
from `/api/v1/me`. The public payment route
`/pay/[token]` lives under `src/app/(public)` with a separate layout.

See the [repository README](../../README.md) for workspace commands and architecture boundaries.

This project uses `next/font/google` for Inter and Noto Sans SC. Colors,
spacing, and typography follow the inspected FlowPay Figma foundations;
page bodies remain explicit placeholders without business data or actions.

See [M1 layout notes](../../docs/m1-layout.md) for scope, design sources,
temporary layout values, route verification, and CI prerequisites.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
