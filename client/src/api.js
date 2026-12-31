// Live, one server gives both the website and the API, so no address is needed.
// While developing, the API runs on port 5000 of the same host, so the browser sends the sign-in cookie.
const SAME_SERVER = "";
const LOCAL_SERVER = `http://${window.location.hostname}:5000`;
const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? SAME_SERVER : LOCAL_SERVER);

// The business this browser tab is working in. Each tab keeps its own, so two can be open side by side.
// The server checks on every request that the signed-in person may use it.
const TAB_BUSINESS = "isaii-business";
const businessHeader = () => {
  const id = sessionStorage.getItem(TAB_BUSINESS);
  return id ? { "X-Business": id } : {};
};
function remember(session) {
  if (session.business?.id) sessionStorage.setItem(TAB_BUSINESS, session.business.id);
  else sessionStorage.removeItem(TAB_BUSINESS);
  return session;
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      credentials: "include",
      headers: { ...businessHeader(), ...(options.body && { "Content-Type": "application/json" }) },
    });
  } catch {
    throw new Error("Can't reach the server. Check that the backend is running.");
  }

  const result = await response.json().catch(() => null);
  if (response.status === 401 && !path.startsWith("/api/auth/")) window.dispatchEvent(new Event("session-ended"));
  if (result?.chooseBusiness) window.dispatchEvent(new Event("business-closed"));
  if (!response.ok || !result?.success) {
    throw new Error(result?.message || "Something went wrong. Please try again.");
  }
  return result;
}

const send = async (method, path, body) => (await request(path, { method, body: JSON.stringify(body || {}) })).data;

export const getSession = async () => remember((await request("/api/auth/session")).data);
export const signUp = async (details) => remember(await send("POST", "/api/auth/signup", details));
export const signIn = async (login, password) => remember(await send("POST", "/api/auth/signin", { login, password }));
export async function signOut() {
  await send("POST", "/api/auth/signout");
  remember({});
}
export const changePassword = async (currentPassword, newPassword) =>
  remember(await send("POST", "/api/auth/password", { currentPassword, newPassword }));

// The businesses this person can open, and the kinds that can be added
export const getBusinesses = async () => (await request("/api/businesses")).data;
export const openBusiness = async (id) => remember(await send("POST", `/api/businesses/${id}/open`));
export const createBusiness = async (details) => remember(await send("POST", "/api/businesses", details));

export const getLogins = async () => (await request("/api/users")).data;
export const addLogin = (details) => send("POST", "/api/users", details);
export const updateLogin = (id, change) => send("PATCH", `/api/users/${id}`, change);
export const resetLogin = (id) => send("POST", `/api/users/${id}/reset`);

export const checkBackend = () => request("/api/health");

export const getMetrics = async () => (await request("/api/metrics")).data;

// Extra figures that some kinds of business show on their dashboard
export const getDashboardFigures = async () => (await request("/api/metrics/dashboard")).data;

// Today's plan, the order list and the items a price can be tried on
export const getPlanner = async (cover = 14) => (await request(`/api/planner?cover=${cover}`)).data;

export const getWhatIf = async (product, price, change) =>
  (await request(`/api/planner/what-if?${new URLSearchParams({ product, price, change })}`)).data;

// The whole business with other prices, sales or expenses, each as a percentage
export const getSimulation = async (changes) =>
  (await request(`/api/planner/simulate?${new URLSearchParams(changes)}`)).data;

// Recommendations, orders on the way and past decisions
export const getActionCenter = async () => (await request("/api/actions")).data;
// `from` is the price on screen, so a price that changed since is never overwritten.
export const approveAction = (key, value, from) => send("POST", "/api/actions/approve", { key, value, from });
export const rejectAction = (key, note) => send("POST", "/api/actions/reject", { key, note });
export const resolveAction = (key, note) => send("POST", "/api/actions/resolve", { key, note });
export const receiveOrder = (id, value) => send("POST", `/api/actions/${id}/receive`, { value });
export const cancelOrder = (id, note) => send("POST", `/api/actions/${id}/cancel`, { note });

export const getProducts = async () => (await request("/api/products")).data;

export const addProduct = async (product) =>
  (await request("/api/products", { method: "POST", body: JSON.stringify(product) })).data;

export const updateProduct = (id, product) => send("PUT", `/api/products/${id}`, product);

export const deleteProduct = async (id) => (await request(`/api/products/${id}`, { method: "DELETE" })).data;

export const setProductPrice = async (id, price) =>
  (await request(`/api/products/${id}/price`, { method: "PATCH", body: JSON.stringify({ price }) })).data;

export const setProductCost = async (id, costPrice) =>
  (await request(`/api/products/${id}/cost`, { method: "PATCH", body: JSON.stringify({ costPrice }) })).data;

export const getBusiness = async () => (await request("/api/business")).data;

export const saveBusiness = (business) => send("PUT", "/api/business", business);
export const setModule = (id, on) => send("PATCH", "/api/business/modules", { id, on });

export const updateStock = async (id, operation, quantity, reason) =>
  (
    await request(`/api/inventory/${id}/stock`, {
      method: "PATCH",
      body: JSON.stringify({ operation, quantity, reason }),
    })
  ).data;

export const getSales = async () => (await request("/api/sales")).data;

export const getSalesSummary = async () => (await request("/api/sales/summary")).data;

export const createSale = async (sale) =>
  (await request("/api/sales", { method: "POST", body: JSON.stringify(sale) })).data;

export const cancelSale = async (id, reason) =>
  (await request(`/api/sales/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) })).data;

export const getStockMovements = async () => (await request("/api/inventory/movements")).data;

export const getExpenseSummary = async () => (await request("/api/expenses/summary")).data;

export const getExpenses = async (month) => (await request(`/api/expenses?month=${month}`)).data;

export const createExpense = async (expense) =>
  (await request("/api/expenses", { method: "POST", body: JSON.stringify(expense) })).data;

export const updateExpense = async (id, expense) =>
  (await request(`/api/expenses/${id}`, { method: "PUT", body: JSON.stringify(expense) })).data;

export const deleteExpense = async (id) => (await request(`/api/expenses/${id}`, { method: "DELETE" })).data;

// Everyone, with what they sold in the period
// Customers, called patients or members in some businesses
export const getCustomers = async (search, sort) => (await request(`/api/customers?${new URLSearchParams({ search, sort })}`)).data;
export const pickCustomers = async (search) => (await request(`/api/customers/pick?${new URLSearchParams({ search })}`)).data;
export const getCustomer = async (id) => (await request(`/api/customers/${id}`)).data;
export const addCustomer = (details) => send("POST", "/api/customers", details);
export const updateCustomer = (id, details) => send("PUT", `/api/customers/${id}`, details);
export const deleteCustomer = async (id) => (await request(`/api/customers/${id}`, { method: "DELETE" })).data;

// Restaurant tables and their orders
export const getTableOrders = async () => (await request("/api/orders")).data;
export const openTableOrder = (details) => send("POST", "/api/orders", details);
export const changeOrderItem = (id, productId, change) => send("POST", `/api/orders/${id}/items`, { productId, change });
export const moveTableOrder = (id, tableId) => send("POST", `/api/orders/${id}/move`, { tableId });
export const cancelTableOrder = (id) => send("POST", `/api/orders/${id}/cancel`);
export const billTableOrder = (id, details) => send("POST", `/api/orders/${id}/bill`, details);
export const addTables = (names) => send("POST", "/api/orders/tables", { names });
export const removeTable = async (id) => (await request(`/api/orders/tables/${id}`, { method: "DELETE" })).data;

// A customer's login, managed by the owner
export const getCustomerLogin = async (id) => (await request(`/api/customers/${id}/login`)).data;
export const addCustomerLogin = (id, login) => send("POST", `/api/customers/${id}/login`, { login });
export const switchCustomerLogin = (id, active) => send("PATCH", `/api/customers/${id}/login`, { active });
export const resetCustomerLogin = (id) => send("POST", `/api/customers/${id}/login/reset`);

// What a signed-in customer sees and asks for
export const getMyPage = async () => (await request("/api/my")).data;
export const requestAppointment = (details) => send("POST", "/api/my/appointments", details);
export const withdrawRequest = (id) => send("POST", `/api/my/appointments/${id}/withdraw`);

// Appointments
export const getAppointments = async (date) => (await request(`/api/appointments${date ? `?${new URLSearchParams({ date })}` : ""}`)).data;
export const bookAppointment = (details) => send("POST", "/api/appointments", details);
export const moveAppointment = (id, details) => send("PUT", `/api/appointments/${id}`, details);
export const setAppointmentStatus = (id, status) => send("POST", `/api/appointments/${id}/status`, { status });
export const billAppointment = (id, serviceId) => send("POST", `/api/appointments/${id}/bill`, { serviceId });

// Membership plans and who has them
export const getMemberships = async () => (await request("/api/memberships")).data;
export const enrollMember = (details) => send("POST", "/api/memberships", details);
export const savePlan = (id, plan) => (id ? send("PUT", `/api/memberships/plans/${id}`, plan) : send("POST", "/api/memberships/plans", plan));
export const getMemberPlans = async (id) => (await request(`/api/memberships/member/${id}`)).data;
export const cancelMemberPlan = (id) => send("POST", `/api/memberships/${id}/cancel`);

// Suppliers and purchase orders
export const getSuppliers = async () => (await request("/api/suppliers")).data;
export const addSupplier = (details) => send("POST", "/api/suppliers", details);
export const updateSupplier = (id, details) => send("PUT", `/api/suppliers/${id}`, details);
export const deleteSupplier = async (id) => (await request(`/api/suppliers/${id}`, { method: "DELETE" })).data;
export const getOrders = async () => (await request("/api/suppliers/orders")).data;
export const createOrder = (order) => send("POST", "/api/suppliers/orders", order);
export const receivePurchase = (id, details) => send("POST", `/api/suppliers/orders/${id}/receive`, details);
export const cancelPurchase = (id) => send("POST", `/api/suppliers/orders/${id}/cancel`);

export const getReport = async (kind, from, to) => (await request(`/api/reports/${kind}?${new URLSearchParams({ from, to })}`)).data;

export const getEmployees = async (period = "month") => (await request(`/api/employees?period=${period}`)).data;

export const createEmployee = async (employee) =>
  (await request("/api/employees", { method: "POST", body: JSON.stringify(employee) })).data;

export const updateEmployee = async (id, employee) =>
  (await request(`/api/employees/${id}`, { method: "PUT", body: JSON.stringify(employee) })).data;

export const setEmployeeActive = async (id, active) =>
  (await request(`/api/employees/${id}/active`, { method: "PATCH", body: JSON.stringify({ active }) })).data;

export const getAiStatus = async () => (await request("/api/ai/status")).data;

export const warmUpAi = () => request("/api/ai/warmup", { method: "POST" });

// Reads the answer line by line and passes each event on as it arrives.
export async function askAssistant(question, onEvent, signal) {
  let response;
  try {
    response = await fetch(`${API_URL}/api/ai/ask`, {
      method: "POST",
      credentials: "include",
      headers: { ...businessHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
      signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Can't reach the server. Check that the backend is running.");
  }

  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event("session-ended"));
    const result = await response.json().catch(() => null);
    throw new Error(result?.message || "The assistant could not answer.");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line);
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "done") finished = true;
      onEvent(event);
    }
  }

  if (!finished) throw new Error("The answer was interrupted. Please try again.");
}
