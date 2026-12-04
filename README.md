# Inventory Management System (FIFO) – Real-Time Ingestion & Live Dashboard

A full-stack real-time inventory costing and ledger system built with **Node.js (Express.js)**, **Apache Kafka (Redpanda Cloud)**, **PostgreSQL (Supabase)**, and **React + TypeScript (Vite)**.

---

## Live Links & Demo Credentials

- **Frontend (Vercel):** https://fundtec.vercel.app/
- **Backend API (Render):** https://fundtec-assignment-axx8.onrender.com/
- **Health Check:** https://fundtec-assignment-axx8.onrender.com/health
- **Database:** Supabase PostgreSQL
- **Messaging:** Redpanda Cloud (Kafka) — topic `inventory-events`
- **Dashboard Login (Basic Auth):**
  - **User ID:** `admin`
  - **Password:** `1234` *(configurable via `AUTH_USERNAME` / `AUTH_PASSWORD`)*

---

## How the FIFO Costing Logic Works

Under **First-In, First-Out (FIFO)** accounting, inventory purchased earliest is consumed and expensed first when a sale occurs:

1. **Purchase Event (`event_type: "purchase"`):**
   - Upserts the product into `products`.
   - Creates a new batch in `inventory_batches` with `initial_quantity = quantity`, `remaining_quantity = quantity`, `unit_price`, and `purchased_at`.
2. **Sale Event (`event_type: "sale"`):**
   - Opens a PostgreSQL transaction and locks all open batches (`remaining_quantity > 0`) for that `product_id` ordered by `purchased_at ASC, id ASC` (`FOR UPDATE`).
   - Validates total available stock >= requested quantity (insufficient stock events are logged to `failed_events` without crashing the Kafka consumer).
   - Iterates oldest-to-newest batches, deducting `take = min(batch.remaining_quantity, remainingToSell)` and accumulating `cost = take × batch.unit_price`.
   - Records the total FIFO COGS in `sales` and the exact per-batch deductions in `sale_batch_allocations`.

### Worked Example
1. **Purchase:** `50` units of `PRD001` @ `₹100.00` (Batch #1)
2. **Purchase:** `30` units of `PRD001` @ `₹120.00` (Batch #2)
3. **Sale:** `65` units of `PRD001`
   - Consumes all `50` units from Batch #1 → `50 × ₹100.00 = ₹5,000.00`
   - Consumes `15` units from Batch #2 → `15 × ₹120.00 = ₹1,800.00`
   - **Total FIFO Sale Cost:** `₹6,800.00`
   - **Remaining Stock:** `15` units @ `₹120.00` (`₹1,800.00` inventory value)

---

## Project Structure

```text
fundtec_assignment/
├── server/                     # Node.js + Express + KafkaJS + PostgreSQL backend (Render)
│   ├── src/
│   │   ├── config/env.js       # Environment & SSL/SASL configuration
│   │   ├── db/pool.js          # PostgreSQL connection pool (Supabase compatible)
│   │   ├── db/init.js          # Auto-creates schema & enables RLS on startup
│   │   ├── events/realtimeBus.js
│   │   ├── kafka/client.js     # Redpanda Cloud SASL/SSL KafkaJS client
│   │   ├── kafka/consumer.js   # Consumes inventory-events & pushes SSE updates
│   │   ├── kafka/producer.js   # Publishes events & simulated batches
│   │   ├── middleware/basicAuth.js
│   │   ├── routes/inventoryRoutes.js
│   │   ├── services/fifoCalculator.js
│   │   ├── services/fifoService.js
│   │   ├── scripts/simulator.js # Standalone CLI Kafka producer script
│   │   └── index.js
│   ├── tests/fifo.test.js      # Unit tests for FIFO logic & validation
│   └── .env.example
├── client/fundtec/             # React + TypeScript + Vite frontend (Vercel)
│   ├── src/
│   │   ├── api/client.ts       # Basic Auth API + live SSE reader
│   │   ├── components/
│   │   │   ├── LoginPage.tsx
│   │   │   ├── SimulatorControls.tsx
│   │   │   ├── StockOverviewTable.tsx
│   │   │   └── TransactionLedger.tsx
│   │   └── App.tsx
│   ├── vercel.json
│   └── .env.example
└── README.md
```

---

## Step-by-Step Setup (Redpanda Cloud + Supabase + Local)

### 1. Redpanda Cloud (Kafka)
1. Open your **Redpanda Cloud** Serverless cluster.
2. Go to **Topics** → **Create Topic** → name it `inventory-events` (3 partitions is great).
3. Go to **Security / Users** → create a user (e.g. `inventory-app`) with a password and `SCRAM-SHA-256`, and grant Read/Write ACLs on topic `inventory-events` and Consumer Group `inventory-fifo-consumer-v1` (or `*`).
4. Copy the **Bootstrap Server** address from cluster **Overview** (looks like `xxxx.any.us-east-1.mpx.prd.cloud.redpanda.com:9092`).

### 2. Supabase (PostgreSQL)
1. In your Supabase project, click **Connect** (top bar).
2. Choose **Session pooler** (port `5432`, IPv4 compatible — required for Render).
3. Copy the URI and replace `[YOUR-PASSWORD]` with your Supabase database password.
4. Tables (`products`, `inventory_batches`, `sales`, `sale_batch_allocations`, `failed_events`) are created automatically when the backend starts.

### 3. Run the Backend & Kafka Producer Locally
```bash
cd server
cp .env.example .env
# Fill in DATABASE_URL, KAFKA_BROKERS, KAFKA_USERNAME, KAFKA_PASSWORD
npm install
npm test        # Run FIFO unit tests
npm run dev     # Starts Express API + Kafka consumer on http://localhost:4000
```

In a second terminal, run the **Kafka simulator script** to publish 8 sample purchase/sale events to Redpanda Cloud:
```bash
cd server
npm run simulate
```

### 4. Run the Frontend Locally
```bash
cd client/fundtec
cp .env.example .env
pnpm install
pnpm dev        # Opens http://localhost:5173
```

---

## Deployment Guide (Render + Vercel)

### Backend on Render
1. Push this repository to GitHub.
2. In **Render**, click **New +** → **Web Service** and connect your GitHub repo.
3. Configure:
   - **Root Directory:** `server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Add **Environment Variables**:
   - `DATABASE_URL` = your Supabase **Session pooler** connection string
   - `DATABASE_SSL` = `true`
   - `KAFKA_BROKERS` = your Redpanda Cloud bootstrap server
   - `KAFKA_USERNAME` = your Redpanda SASL username
   - `KAFKA_PASSWORD` = your Redpanda SASL password
   - `KAFKA_SASL_MECHANISM` = `scram-sha-256`
   - `KAFKA_SSL` = `true`
   - `KAFKA_TOPIC` = `inventory-events`
   - `AUTH_USERNAME` = `admin`
   - `AUTH_PASSWORD` = `1234`
   - `FRONTEND_URL` = `http://localhost:5173,https://fundtec.vercel.app`
5. Deploy and verify https://fundtec-assignment-axx8.onrender.com/health returns `"ok": true`.

### Frontend on Vercel
1. In **Vercel**, click **Add New Project** and import the same GitHub repo.
2. Configure:
   - **Root Directory:** `client/fundtec`
   - **Framework Preset:** `Vite`
3. Add **Environment Variable**:
   - `VITE_API_URL` = `https://fundtec-assignment-axx8.onrender.com` (no trailing slash)
4. Deploy, then copy your Vercel URL back into Render's `FRONTEND_URL` variable!
