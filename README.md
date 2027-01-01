# isAIO

**One Platform. Every Business. Smarter Decisions.**

A business management app for small shops, gyms, clinics and restaurants in India. It records sales, stock, expenses,
customers and staff, shows the real profit, and answers questions about the business in plain English.

**[Open the live app](https://isaio.onrender.com)** | **[Project report (Word)](docs/isAIO_Professional_Project_Report.docx)** | **[Run it yourself](#run-it-on-your-computer)**

## Try the demo

Open https://isaio.onrender.com and sign in with any of these. The password is the same for all four: `sandal-cloud-sandal-401`

| Login | What you see |
|---|---|
| `demo.owner@example.com` | Everything, including profit, reports and approvals |
| `demo.manager@example.com` | The daily work of running the business |
| `demo.staff@example.com` | Billing and the other screens staff need |
| `demo.customer@example.com` | Their own bills, plans and appointments |

Then choose one of the eight demo businesses. All the data is made up and is made again every day, so please don't
enter real details. If the page shows an error, the free server is restarting. Try again in a few minutes.

![Choosing a business in isAIO](docs/images/choose.png)

## The idea

Different businesses need different screens, but they should not need different software. In isAIO the owner picks a
business type, and the menu, the main figures and the panels change to suit it. The login, the records and the AI layer
are shared.

| Supermarket | Clinic |
|---|---|
| ![Supermarket dashboard](docs/images/dash-supermarket.png) | ![Clinic dashboard](docs/images/dash-clinic.png) |
| **Gym** | **Restaurant** |
| ![Gym dashboard](docs/images/dash-gym.png) | ![Restaurant dashboard](docs/images/dash-restaurant.png) |

There are eight types: retail shop, supermarket, grocery store, pharmacy, clinic, gym, restaurant and other businesses.
All screenshots show made-up demo data.

## What it does

- **Billing and stock:** a sale reduces stock in the same step. Cancelling it brings the stock back.
- **Profit:** revenue, cost of items sold and expenses, for any period.
- **Work of each business:** membership plans for gyms, appointments for clinics, table orders for restaurants.
- **People:** customers, employees, suppliers and purchase orders.
- **Reports:** sales, profit, expenses and purchases by date, with download and print.
- **Four roles:** owner, manager, staff and customer. Each sees only what they need.

### Help with decisions

- **AI Business Brain:** understands the question and explains ideas. MongoDB calculates every figure, never the AI.
- **Daily briefing and risk radar:** what happened yesterday and what needs attention today.
- **Expense leak detector:** points to payments that look repeated or higher than usual.
- **What-if simulator:** shows the effect of a new price, more sales or lower expenses on profit.
- **Action Center:** the app suggests, the owner or manager approves, and only then does anything change.

![Action Center with recommendations waiting for a decision](docs/images/actions.png)

How a recommendation becomes a change:

![Approval steps from analysis to audit log](docs/images/action.png)

## Built with

| Part | Technology |
|---|---|
| Website | React 19, Vite |
| Server | Node.js 24, Express 5 |
| Database | MongoDB with Mongoose. Transactions need a replica set |
| AI | Ollama on your own computer: `nomic-embed-text` and `qwen2.5:3b` |

![System architecture](docs/images/arch.png)

## Folders

- `client`: the website
- `server/src/routes`: the API addresses
- `server/src/services`: the business rules
- `server/src/models`: the database records
- `server/test`: automatic tests
- `docs`: the project report and the pictures on this page

`server/README.md` explains each module in more detail.

## Run it on your computer

You need Node.js 24 and MongoDB running as a replica set. MongoDB Atlas is already one.

1. Download the project and install the packages:

   ```powershell
   git clone https://github.com/rathishr-06/isaio.git
   cd isaio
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
4. **Demo logins:** set `DEMO_PASSWORD` in the service's Environment page. The four logins are under
   [Try the demo](#try-the-demo). Use a password you don't use anywhere else.

Good to know:

- A free service sleeps after 15 minutes without visitors, so the server opens its own health check every
  10 minutes. After a restart, the first visit can still take a few minutes.
- The demo businesses are made again once a day, so changes made in them are replaced.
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
- The free live site runs without the AI models, so it finds the topic from the words in the question.

## Planned next

These are not built yet. The app shows them as "Planned".

- Batches and expiry dates for pharmacies and supermarkets
- Doctor schedules for clinics
- Attendance for gyms
- A kitchen screen for restaurants

## Author

Made by [Ratheesh](https://github.com/rathishr-06).
