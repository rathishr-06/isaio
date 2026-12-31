const express = require("express");
const cors = require("cors");
const { requireSignIn, requireOwnPassword, requireBusiness, allow, needs, sameApp } = require("./middleware/auth");
const { limit, byUser, byAddress, secureHeaders } = require("./middleware/limits");
const website = require("./middleware/website");

const isLive = process.env.NODE_ENV === "production";

// Only the app's own pages may call this API from a browser.
// Render sets RENDER_EXTERNAL_URL to the address of the live site.
const LOCAL_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173";
const APP_ORIGINS = (process.env.APP_ORIGINS || process.env.RENDER_EXTERNAL_URL || LOCAL_ORIGINS).split(",");
const everyone = allow("owner", "manager", "staff");
const managers = allow("owner", "manager");
const owner = allow("owner");
const customer = allow("customer");

const app = express();
app.disable("x-powered-by");

if (isLive) {
  // Requests come through the hosting company's proxy, which passes on the visitor's address.
  app.set("trust proxy", 1);
  // On this computer Vite serves the website. Live, this server does.
  app.use(website);
}

// Middleware
app.use(secureHeaders);
app.use(cors({ origin: APP_ORIGINS, credentials: true, maxAge: 600 }));
app.use(sameApp(APP_ORIGINS));
app.use(express.json());

// Open to everyone: health check and signing in
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "isAIO backend is running!",
  });
});
app.use("/api/auth", limit(300, byAddress), require("./routes/authRoutes"));

// Everything below needs a signed-in user
app.use("/api", requireSignIn, requireOwnPassword, limit(600, byUser));
app.use("/api/businesses", require("./routes/businessesRoutes"));

// Everything below only sees the business that is open
app.use("/api", requireBusiness);

// Who may use what. Staff limits inside products and sales are set in those routes.
app.use("/api/my", customer, needs("customers"), require("./routes/portalRoutes"));
app.use("/api/products", everyone, require("./routes/productRoutes"));
app.use("/api/sales", everyone, require("./routes/salesRoutes"));
app.use("/api/customers", everyone, needs("customers"), require("./routes/customerRoutes"));
app.use("/api/appointments", everyone, needs("customers"), needs("appointments"), require("./routes/appointmentRoutes"));
app.use("/api/orders", everyone, needs("orders"), require("./routes/orderRoutes"));
app.use("/api/inventory", managers, needs("inventory"), require("./routes/inventoryRoutes"));
app.use("/api/memberships", managers, needs("customers"), needs("memberships"), require("./routes/membershipRoutes"));
app.use("/api/suppliers", managers, needs("suppliers"), require("./routes/supplierRoutes"));
app.use("/api/employees", managers, needs("employees"), require("./routes/employeeRoutes"));
app.use("/api/expenses", managers, needs("expenses"), require("./routes/expenseRoutes"));
app.use("/api/reports", managers, needs("reports"), require("./routes/reportRoutes"));
app.use("/api/metrics", managers, require("./routes/metricsRoutes"));
app.use("/api/planner", managers, require("./routes/plannerRoutes"));
app.use("/api/actions", managers, require("./routes/actionRoutes"));
app.use("/api/ai/ask", limit(20, byUser));
app.use("/api/ai", managers, require("./routes/aiRoutes"));
app.use("/api/business", owner, require("./routes/businessRoutes"));
app.use("/api/users", owner, require("./routes/userRoutes"));

app.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));

// Details go to the log, never to the browser
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const badRequest = error.status >= 400 && error.status < 500;
  if (!badRequest) console.error("Request failed:", error.message);
  res
    .status(badRequest ? error.status : 500)
    .json({ success: false, message: badRequest ? "That request couldn't be read" : "Something went wrong. Please try again." });
});

module.exports = app;
