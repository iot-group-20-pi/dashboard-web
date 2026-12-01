This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Production

The production web app is publicly hosted on AWS Amplify:

**https://main.d1kcka8sdf0ggy.amplifyapp.com/**

## Configuration

The dashboard has two pages. Each one first loads stored data from InfluxDB 3,
then listens to MQTT (over WebSockets) and appends live messages to it:

| Page | InfluxDB table (via API route) | MQTT topic |
| --- | --- | --- |
| `/` Gate: gate + buzzer state, history, commands | `status` (`/api/status`) | `status` (listen), `command` (publish) |
| `/sensors` Sensors: latest values + charts | `sensors` (`/api/sensors`) | `sensors` (listen) |

All connection settings come from environment variables:

```bash
cp .env.example .env   # then fill in your broker / InfluxDB details
```

See [.env.example](.env.example) for every variable and the expected payload formats.

- `NEXT_PUBLIC_MQTT_*` are used in the browser and are baked in at build time.
- `INFLUX_*` are server-only and are used by the `/api/status` and `/api/sensors` routes.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deployment

The production build is hosted on AWS Amplify at https://main.d1kcka8sdf0ggy.amplifyapp.com/.
