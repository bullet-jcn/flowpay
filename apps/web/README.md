This is the FlowPay Next.js frontend, bootstrapped with official `create-next-app`.

## Getting Started

Install dependencies from the repository root with `pnpm install`, then run the
development server from this directory:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

The root route redirects to `/dashboard`. Merchant pages live under
`src/app/(merchant)` and share one layout. The public payment route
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
