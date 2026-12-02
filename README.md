This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Production

The production web app is publicly hosted on AWS Amplify:

**https://main.d1kcka8sdf0ggy.amplifyapp.com/**

## Configuration

Message and table formats follow the group docs: <https://github.com/iot-group-20-pi/docs>.

The dashboard has two pages. Each one first loads stored data from InfluxDB 3,
then appends live MQTT messages to it:

| Page | InfluxDB table (via API route) | MQTT topic |
| --- | --- | --- |
| `/` Gate: gate/buzzer/train-cycle state, history, commands, ROI | `status` (`/api/status`) | `status` (listen); `command`, `train`, `roi` (publish via `/api/command`, `/api/train`, `/api/roi`) |
| `/sensors` Sensors: latest values + charts | `sensors` (`/api/sensors`) | `sensors` (listen) |
| Every page: barricade alerts (toast + bell) | — (not stored) | `notification` (listen) |

`gate_closing` and `roi` in `status` come from MQTT only (Telegraf does not store
them), so they show up with the Pi's first live `status` (sent every 15 s).
The Raspberry Pi side is described in [web.md](web.md).

The Mosquitto broker only has an MQTT/TLS listener (8883), which browsers
cannot use. So the **Next.js server** holds one MQTT connection and streams
messages to the browser with Server-Sent Events (`/api/live?topic=…`).
This means the app must run as a long-lived Node.js server (`npm run build && npm start`),
for example on the same EC2 instance as the broker.

All connection settings come from server-only environment variables:

```bash
cp .env.example .env   # then fill in your broker / InfluxDB details
```

See [.env.example](.env.example) for every variable.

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
