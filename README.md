# isAIO

A business management app for small shops, gyms, clinics and restaurants in India. It records sales, stock, expenses,
customers and staff, shows the real profit, and answers questions about the business in plain English.

## What it does

- **Billing and stock:** a sale reduces stock in the same step. Cancelling it brings the stock back.
- **Profit:** revenue, cost of items sold and expenses, for any period.
- **Different kinds of business:** membership plans for gyms, appointments for clinics, table orders for restaurants.
- **Planner:** stock forecast, risks, a daily briefing and a what-if calculator.
- **AI Business Brain:** understands the question and explains ideas. MongoDB calculates every figure, never the AI.
- **Action Center:** the app suggests, the owner approves, and only then does anything change.
- **Four roles:** owner, manager, staff and customer. Each sees only what they need.

## Built with

| Part | Technology |
|---|---|
| Website | React 19, Vite |
| Server | Node.js 24, Express 5 |
| Database | MongoDB with Mongoose. Transactions need a replica set |
| AI | Ollama on your own computer: `nomic-embed-text` and `qwen2.5:3b` |

```
Browser (React)  ->  Express API  ->  MongoDB
                          |
                          +-------->  Ollama (optional)
```

## Folders

- `client`: the website
- `server/src/routes`: the API addresses
- `server/src/services`: the business rules
- `server/src/models`: the database records
- `server/test`: automatic tests

`server/README.md` explains each module in more detail.

## Run it on your computer

You need Node.js 24 and MongoDB running as a replica set. MongoDB Atlas is already one.

1. Install the packages:

   ```powershell
   npm run setup
   ```

2. Copy `server/.env.example` to `server/.env` and set `MONGODB_URI`.

3. Start the server, and start the website in a second terminal:

   ```powershell
   npm --prefix server run dev
   ```

   ```powershell
   npm --prefix client run dev
   ```

4. Open http://localhost:5173 and create your account.

5. To try it with two months of made-up data, run this. The logins are saved in `server/demo-logins.txt`.

   ```powershell
   npm --prefix server run demo-data
   ```

6. Optional: for the AI, install Ollama and get the two models:

   ```powershell
   ollama pull nomic-embed-text
   ```

   ```powershell
   ollama pull qwen2.5:3b
   ```

The tests need MongoDB on this computer, with a replica set named `rs0`. They use their own databases:

```powershell
npm test
```

## Put it online

One free Render web service runs the website and the API together. The database is on MongoDB Atlas.

1. **Atlas:** create a free cluster and a database user. Copy the connection string and add a database name for the
   live site, such as `/isaio_live`, before the `?`. Don't use the database that has your real records.
2. **Render:** choose New, then Blueprint, and select this repository. Render reads `render.yaml` and asks for
   `MONGODB_URI`. Paste the connection string there and nowhere else.
3. **Allow Render in Atlas:** in the Render service, open Connect, then Outbound, and copy the IP ranges. Add them in
   Atlas under Network Access. Then deploy again.
4. **Demo logins:** `demo.owner@example.com`, `demo.manager@example.com`, `demo.staff@example.com` and
   `demo.customer@example.com`. Each one opens a demo of all eight business types. Their
   password is `DEMO_PASSWORD` in the service's Environment page.

Good to know:

- A free service sleeps after 15 minutes without visitors. The next visit takes about a minute.
- The demo businesses are made again on the first start of each day, so changes made in them are replaced.
- Ollama needs more memory than the free plan has. Without it, topics are found from the words in the question and ideas
  come without an explanation. The figures are the same.

## Security

- Passwords are stored as salted hashes, and the sign-in cookie can't be read by scripts.
- Every record belongs to one business, and the server checks this on every request.
- Roles are checked on the server, not only hidden in the menu.
- Settings with passwords stay in `.env`, which is not in the repository.

## Known limits

- The assistant understands English only and can still misread some questions.
- No GST invoices, part payments or bill printing yet.
