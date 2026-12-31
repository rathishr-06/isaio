# isAIO server

Express API with MongoDB. Copy `.env.example` to `.env`, then:

```powershell
npm install
npm run dev
npm test
```

## Who can use what

| | Owner | Manager | Staff |
|---|---|---|---|
| Record sales, see prices and stock | Yes | Yes | Yes |
| See sales | All | All | Their own |
| Cancel sales, change stock, products and costs | Yes | Yes | No |
| Find a customer by name or number and add one while billing | Yes | Yes | Yes |
| Customer list, purchase history, edit and delete | Yes | Yes | No |
| Table orders: open, add items, move and bill | Yes | Yes | Yes |
| Cancel an order that had items, tables, past orders | Yes | Yes | No |
| Appointments: book, move, mark and bill | Yes | Yes | Yes, with name and phone only |
| Membership plans, renewals and end dates | Yes | Yes | Sell a plan as a sale |
| Suppliers, purchase orders and receiving stock | Yes | Yes | No |
| Dashboard, planner, reports, profit, expenses, employees, AI assistant | Yes | Yes | No |
| Business settings and logins | Yes | No | No |

Customers have a login of their own kind. See "Customer logins".

The rules are in `src/app.js`. `src/utils/tenant.js` keeps each business's records separate.

## One account, several businesses

- `Membership` says which business a person may open and their role there. It is checked on every request.
- The browser names the business it is working in with the `X-Business` header. Without a membership the
  request is refused.
- An owner can add businesses on the selection page. Staff and manager logins can't.
- Logins made before this got their membership when the server first started. Nothing was removed from them.

## Kinds of business

`src/config/businessTypes.js` decides the modules and their names for each kind. To support a new kind, add
an entry there, plus an icon in `client/src/components/Icon.jsx` and examples in
`client/src/businessTypes.js`, and a layout in `client/src/dashboardConfig.js`. A module without `ready` is shown as planned.
Owners switch Inventory, Customers, Orders & tables, Memberships, Appointments, Suppliers, Expenses, Employees and Reports on or off in Settings. The server refuses a module that is off.

## Customers

A clinic calls them patients and a gym calls them members, but it is one module. It holds a name, phone and
email only: don't add health details to it. A sale keeps a link to the person, so deleting someone clears the
link and leaves the sale and every total as they were.

## Customer logins

The owner opens a customer and adds a login. The customer gets a starter password and sets their own.
- `Membership.customer` links the login to one customer. The customer ID is read from there, never from the request.
- A customer can only use `/api/my`: their own bills, membership plans and appointments. Every other route refuses them.
- They can ask for an appointment. It has the status `requested` and takes no slot until someone confirms it.
- Deleting the customer deletes the login too.

## Table orders

A `TableOrder` holds items until it is billed. Billing records an ordinary sale and closes the order in one transaction.
Stock goes down at billing, and units in open orders can't be promised twice. The bill uses the menu's present price
and is refused if the total differs from what the person saw. Items taken off are kept in `removed`.

## Appointments

An `Appointment` holds who, with whom, when and its status. It has no field for a reason, symptoms or notes, so
medical details can't be stored. Two bookings can't take the same time of one staff member or one patient. Billing a
visit records an ordinary sale. Cancel that sale to bill the visit again. Appointments need the Customers module.

## Memberships

A plan is a service with a `duration`, so its fees are ordinary sales. Selling one starts a `Subscription` for the
member in the same transaction, and cancelling the sale ends it. A renewal starts the day after the present plan of
the same category ends. Plans in other categories, such as personal training, run alongside. `Membership` is
something else: which login may open which business. Memberships need the Customers module.

## Suppliers and orders

Saving an order changes nothing but the order list. Receiving it adds what really arrived to stock and closes
the order, in one transaction. It can also set the new cost price and add a "Stock purchase" expense, if ticked.
A received order can't be undone: correct the stock on the Inventory page and the bill on the Expenses page.
The planner takes off units already on the way, including orders approved in the Action Center.

## Reports

`src/services/reportService.js` builds each report as figures and tables. The page, the CSV download and the
printout all use that one answer, so they always agree. Profit follows the same rules as the dashboard. Up to 62
days are listed day by day, and longer periods month by month.

## Demo business

```powershell
npm run demo-data
```

This adds a separate business, Annai Stores (Demo), with two months of made-up sales, expenses and
stock. Its owner, manager and staff logins are saved in `demo-logins.txt`, which is not committed.
Run it again to bring the dates up to today; the logins stay the same. Anything changed inside the demo is replaced, and no
other business is touched.

## How the AI Business Brain answers

1. `topicService.js` finds the topic. It compares the question's meaning with the examples in
   `config/questionExamples.js`. `questionService.js` then reads the product, person, period and amount.
   If the topic isn't clear, the page also offers "Did you mean" questions.
2. MongoDB calculates the figures. The model never does.
3. `ideasService.js` finds ideas with fixed rules. Each one carries the figures behind it.
4. The model explains the first idea. `localModelService.js` hides the explanation if it has a number, a
   product or a claim that isn't in the idea.

Questions that aren't about the business are refused. The assistant understands English only.

Two local Ollama models are used. Without them, the topic is found from the words in the question, and ideas
come without an explanation.

```powershell
ollama pull nomic-embed-text
ollama pull qwen2.5:3b
```

To make it understand a new kind of wording, add an example to `questionExamples.js`. To see how often it
picks the right topic, run:

```powershell
npm run check-ai
```

## How the Action Center works

1. `recommendationService.js` turns ideas and risks into recommendations with fixed rules.
2. The owner approves, rejects or marks each one as done. Managers can only look, and record deliveries.
3. `actionService.js` can make three changes: a new price, stock from an approved order, and deleting an
   expense entered twice. The change and its audit line are saved in one transaction.
4. The saved result is read back before the action is called done.
5. Every step is kept in `auditentries`, which the app can add to but not change.

The AI model can't approve or carry out anything.

## Forgotten owner password

On the computer that runs the server:

```powershell
npm run reset-password -- owner@example.com
```

It prints a starter password. Sign in with it, then choose a new one.
Managers and staff get a new password from the owner, under Settings.

## Running it live

With `NODE_ENV=production` the server also serves the built website from `client/dist`, accepts connections
from other computers and only sends the sign-in cookie over HTTPS. Without it, only this computer can connect.
The steps are in the main README.
