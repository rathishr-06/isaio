const mongoose = require("mongoose");
const Decision = require("../models/Decision");
const Expense = require("../models/Expense");
const Product = require("../models/Product");
const PurchaseOrder = require("../models/PurchaseOrder");
const Supplier = require("../models/Supplier");
const { saveCost } = require("./productService");
const { changeStock } = require("./stockService");
const { readContact } = require("../utils/contact");
const { dayKey, isRealDate, periodRange, roundMoney } = require("../utils/shopTime");

const MAX_ITEMS = 100;
const MAX_UNITS = 1_000_000;
const MAX_COST = 10_000_000;
const HISTORY_LIMIT = 50;

class SupplierError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const refuse = (message) => new SupplierError(400, message);
const isId = (value) => typeof value === "string" && mongoose.isObjectIdOrHexString(value);
const isCost = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_COST;
const isUnits = (value, least) => Number.isInteger(value) && value >= least && value <= MAX_UNITS;
const orderName = (order) => `PO-${order.number}`;

// ---- Suppliers ----

async function checkName(name, exceptId) {
  const same = await Supplier.findOne({ name, ...(exceptId && { _id: { $ne: exceptId } }) }).collation({ locale: "en", strength: 2 });
  if (same) throw new SupplierError(409, `${same.name} is already in your list`);
}

async function createSupplier(body) {
  const details = readContact(body, refuse);
  await checkName(details.name);
  return Supplier.create(details);
}

async function updateSupplier(id, body) {
  const details = readContact(body, refuse);
  if (isId(id)) await checkName(details.name, id);
  const supplier = isId(id) ? await Supplier.findByIdAndUpdate(id, details, { returnDocument: "after", runValidators: true }) : null;
  if (!supplier) throw new SupplierError(404, "This supplier is no longer in your list");
  return supplier;
}

// Past orders keep the supplier's name.
async function deleteSupplier(id) {
  return mongoose.connection.transaction(async (session) => {
    const supplier = isId(id) ? await Supplier.findByIdAndDelete(id, { session }) : null;
    if (!supplier) throw new SupplierError(404, "This supplier is no longer in your list");
    if (await PurchaseOrder.exists({ supplier: id, status: "waiting" }).session(session)) {
      throw new SupplierError(409, `${supplier.name} still has an order on the way. Receive or cancel it first`);
    }
    return supplier;
  });
}

async function listSuppliers() {
  const [suppliers, rows] = await Promise.all([
    Supplier.find().select("name phone email").collation({ locale: "en" }).sort({ name: 1 }).lean(),
    PurchaseOrder.aggregate([
      { $match: { status: { $ne: "cancelled" } } },
      {
        $group: {
          _id: "$supplier",
          waiting: { $sum: { $cond: [{ $eq: ["$status", "waiting"] }, 1, 0] } },
          received: { $sum: { $cond: [{ $eq: ["$status", "received"] }, 1, 0] } },
          bought: { $sum: { $cond: [{ $eq: ["$status", "received"] }, "$total", 0] } },
          lastAt: { $max: "$closedAt" },
        },
      },
    ]),
  ]);
  const found = new Map(rows.map(({ _id, ...row }) => [String(_id), { ...row, bought: roundMoney(row.bought) }]));
  return suppliers.map((supplier) => ({ ...supplier, ...(found.get(String(supplier._id)) || { waiting: 0, received: 0, bought: 0, lastAt: null }) }));
}

// ---- Purchase orders ----

const totalOf = (items, units) =>
  items.some((item) => item[units] > 0 && item.unitCost === null) ? null : roundMoney(items.reduce((sum, item) => sum + item[units] * (item.unitCost || 0), 0));

function readItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) throw refuse(`Add between 1 and ${MAX_ITEMS} products`);
  const seen = new Set();
  return items.map((item) => {
    const { productId, quantity, unitCost = null } = item || {};
    if (!isId(productId)) throw refuse("Choose a valid product");
    if (seen.has(productId)) throw refuse("Each product can only be listed once");
    seen.add(productId);
    if (unitCost !== null && !isCost(unitCost)) throw refuse("Enter a cost of zero or more");
    return { productId, quantity, unitCost: unitCost === null ? null : roundMoney(unitCost) };
  });
}

async function createOrder(body, user, now = new Date()) {
  const { requestId, supplierId, expectedOn = "" } = body || {};
  if (typeof requestId !== "string" || !/^[\w-]{8,64}$/.test(requestId)) throw refuse("The order is missing its ID");
  if (!isId(supplierId)) throw refuse("Choose a supplier");
  if (expectedOn !== "" && (typeof expectedOn !== "string" || !isRealDate(expectedOn) || expectedOn < dayKey(now))) {
    throw refuse("Choose today or a later date for the delivery");
  }
  const wanted = readItems(body.items);
  if (wanted.some((item) => !isUnits(item.quantity, 1))) throw refuse("Enter a whole number of units above zero");

  for (let attempt = 1; ; attempt++) {
    const existing = await PurchaseOrder.findOne({ requestId });
    if (existing) return existing;
    try {
      return await mongoose.connection.transaction(async (session) => {
        // Touching the supplier makes a delete at the same moment wait its turn.
        const supplier = await Supplier.findByIdAndUpdate(supplierId, { updatedAt: now }, { session });
        if (!supplier) throw new SupplierError(404, "This supplier is no longer in your list");
        const products = await Product.find({ _id: { $in: wanted.map((item) => item.productId) }, type: { $ne: "service" } }).session(session);
        const names = new Map(products.map((product) => [String(product._id), product.name]));
        if (names.size !== wanted.length) throw new SupplierError(404, "A product in this order no longer exists");
        const items = wanted.map(({ productId, quantity, unitCost }) => ({ product: productId, name: names.get(productId), ordered: quantity, unitCost }));
        const last = await PurchaseOrder.findOne().sort({ number: -1 }).select("number").session(session);
        const [order] = await PurchaseOrder.create(
          [
            {
              number: (last?.number || 0) + 1,
              requestId,
              supplier: supplier._id,
              supplierName: supplier.name,
              items,
              expectedOn,
              total: totalOf(items, "ordered"),
              orderedBy: user?.name || "",
            },
          ],
          { session },
        );
        return order;
      });
    } catch (error) {
      // Another order took the number, or this same request was saved by another click.
      if (error.code !== 11000 || attempt === 5) throw error;
    }
  }
}

// Closes a waiting order. Only one of two clicks can, so stock is never added twice.
async function close(id, changes, user, session) {
  const order = isId(id)
    ? await PurchaseOrder.findOneAndUpdate(
        { _id: id, status: "waiting" },
        { ...changes, closedAt: new Date(), closedBy: user?.name || "" },
        { session, returnDocument: "after" },
      )
    : null;
  if (order) return order;
  const other = isId(id) && (await PurchaseOrder.findById(id).session(session));
  throw other ? new SupplierError(409, `${orderName(other)} is already ${other.status}`) : new SupplierError(404, "Order not found");
}

const cancelOrder = (id, user) => mongoose.connection.transaction((session) => close(id, { status: "cancelled" }, user, session));

// Adds what really arrived to stock. The stock, its history, the costs, the expense and the
// order are saved together, or not at all.
async function receiveOrder(id, body, user) {
  const arrived = new Map(readItems(body?.items).map((item) => [item.productId, item]));
  for (const { quantity, unitCost } of arrived.values()) {
    if (!isUnits(quantity, 0)) throw refuse("Enter the units that arrived, or 0");
    if (quantity > 0 && unitCost === null) throw refuse("Enter what each unit cost");
  }
  if ([...arrived.values()].every((item) => item.quantity === 0)) throw refuse("Nothing arrived, so cancel the order instead");

  return mongoose.connection.transaction(async (session) => {
    const order = await close(id, { status: "received" }, user, session);
    if (order.items.length !== arrived.size || order.items.some((item) => !arrived.has(String(item.product)))) {
      throw refuse("This order has changed. Reload the page and try again");
    }
    for (const item of [...order.items].sort((a, b) => String(a.product).localeCompare(String(b.product)))) {
      const { quantity, unitCost } = arrived.get(String(item.product));
      item.received = quantity;
      if (unitCost !== null) item.unitCost = unitCost;
      if (quantity === 0) continue;
      const product = await changeStock(
        { productId: String(item.product), change: quantity, type: "add", reason: `${orderName(order)} from ${order.supplierName}`, purchaseOrder: order._id },
        session,
      );
      if (!product) throw new SupplierError(409, `${item.name} was deleted from your products. Enter 0 for it to receive the rest`);
      if (body.updateCosts === true && product.costPrice !== unitCost) await saveCost(item.product, unitCost, session);
    }
    order.total = totalOf(order.items, "received");
    if (body.addExpense === true && order.total > 0) {
      const [expense] = await Expense.create(
        [
          {
            title: `${orderName(order)} from ${order.supplierName}`.slice(0, 100),
            category: "Stock purchase",
            amount: order.total,
            date: dayKey(new Date()),
          },
        ],
        { session },
      );
      order.expense = expense._id;
    }
    await order.save({ session });
    return order;
  });
}

async function getOrders(now = new Date()) {
  const [waiting, closed] = await Promise.all([
    PurchaseOrder.find({ status: "waiting" }).sort({ number: 1 }).lean(),
    PurchaseOrder.find({ status: { $ne: "waiting" } }).sort({ closedAt: -1, _id: -1 }).limit(HISTORY_LIMIT).lean(),
  ]);
  const today = dayKey(now);
  return { waiting: waiting.map((order) => ({ ...order, late: order.expectedOn !== "" && order.expectedOn < today })), closed };
}

// Units already on their way, so the planner doesn't suggest ordering them again.
// Counts purchase orders and orders approved in the Action Center.
async function loadOnOrder() {
  const [orders, approved] = await Promise.all([
    PurchaseOrder.aggregate([
      { $match: { status: "waiting" } },
      { $unwind: "$items" },
      { $group: { _id: "$items.product", units: { $sum: "$items.ordered" } } },
    ]),
    Decision.find({ status: "waiting", "action.kind": "addStock" }).select("action").lean(),
  ]);
  const units = new Map(orders.map((row) => [String(row._id), row.units]));
  for (const { action } of approved) units.set(String(action.target), (units.get(String(action.target)) || 0) + action.value);
  return units;
}

// For the AI assistant
async function summariseOrders(period = "month", now = new Date()) {
  const { label, from, to } = periodRange(period, now);
  const closedAt = { ...(from && { $gte: from }), ...(to && { $lt: to }) };
  const [count, { waiting }, bought] = await Promise.all([
    Supplier.countDocuments({}),
    getOrders(now),
    PurchaseOrder.aggregate([
      { $match: { status: "received", ...((from || to) && { closedAt }) } },
      { $sort: { closedAt: 1 } },
      { $group: { _id: "$supplier", name: { $last: "$supplierName" }, orders: { $sum: 1 }, total: { $sum: "$total" } } },
      { $sort: { total: -1 } },
    ]),
  ]);
  return { label, count, waiting, bought: bought.map(({ name, orders, total }) => ({ name, orders, total: roundMoney(total) })) };
}

module.exports = {
  SupplierError,
  createSupplier,
  updateSupplier,
  deleteSupplier,
  listSuppliers,
  createOrder,
  receiveOrder,
  cancelOrder,
  getOrders,
  loadOnOrder,
  summariseOrders,
};
