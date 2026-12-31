const mongoose = require("mongoose");
const DiningTable = require("../models/DiningTable");
const Employee = require("../models/Employee");
const Product = require("../models/Product");
const TableOrder = require("../models/TableOrder");
const { createSale } = require("./salesService");
const { hasModule, sellsPlans } = require("../config/businessTypes");
const { roundMoney } = require("../utils/shopTime");

const MAX_TABLES = 200;
const MAX_LINES = 100; // the same as one sale
const MAX_UNITS = 1000;

class OrderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const isId = (value) => typeof value === "string" && mongoose.isObjectIdOrHexString(value);
const placeOf = (order) => order.tableName || `Takeaway ${order.number}`;
const CLOSED = "This order is already closed. The page has been refreshed";

// ---- Tables ----

async function addTables(body) {
  const names = Array.isArray(body?.names) ? body.names.map((name) => (typeof name === "string" ? name.trim() : "")) : [];
  if (names.length === 0 || names.length > 100 || names.some((name) => !name || name.length > 30)) {
    throw new OrderError(400, "Enter a table name of up to 30 characters");
  }
  if ((await DiningTable.countDocuments()) + names.length > MAX_TABLES) throw new OrderError(400, `You can have up to ${MAX_TABLES} tables`);
  try {
    return await mongoose.connection.transaction((session) => DiningTable.create(names.map((name) => ({ name })), { session, ordered: true }));
  } catch (error) {
    if (error.code === 11000) throw new OrderError(409, "You already have a table with that name");
    throw error;
  }
}

function removeTable(id) {
  return mongoose.connection.transaction(async (session) => {
    const table = isId(id) ? await DiningTable.findByIdAndDelete(id, { session }) : null;
    if (!table) throw new OrderError(404, "This table is no longer in your list");
    if (await TableOrder.exists({ table: id, status: "open" }).session(session)) throw new OrderError(409, `${table.name} has an open order. Bill or cancel it first`);
    return { name: table.name };
  });
}

// Touching the table makes opening an order and removing the table wait for each other.
async function findTable(id, session) {
  if (id === null || id === undefined || id === "") return null;
  const table = isId(id) ? await DiningTable.findByIdAndUpdate(id, { $set: { updatedAt: new Date() } }, { session }).lean() : null;
  if (!table) throw new OrderError(404, "This table is no longer in your list");
  return table;
}

const taken = (error) => error.code === 11000 && Object.hasOwn(error.keyPattern || {}, "table");
const occupied = () => new OrderError(409, "That table already has an open order");

// ---- Orders ----

async function openOrder(body, user) {
  const { requestId, tableId } = body || {};
  if (typeof requestId !== "string" || !/^[\w-]{8,64}$/.test(requestId)) throw new OrderError(400, "The request is missing its ID");
  for (let attempt = 0; ; attempt++) {
    const saved = await TableOrder.findOne({ requestId }).lean();
    if (saved) return saved;
    try {
      return await mongoose.connection.transaction(async (session) => {
        const table = await findTable(tableId, session);
        const last = await TableOrder.findOne().sort({ number: -1 }).select("number").session(session);
        const [order] = await TableOrder.create(
          [{ requestId, number: (last?.number || 0) + 1, table: table?._id ?? null, tableName: table?.name ?? "", openedBy: user?.name ?? "" }],
          { session },
        );
        return order.toObject();
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      // The same click twice, or a table someone else just opened. Otherwise another order took the number.
      const twin = await TableOrder.findOne({ requestId }).lean();
      if (twin) return twin;
      if (taken(error)) throw occupied();
      if (attempt >= 5) throw error;
    }
  }
}

async function findOpen(id, session) {
  const order = isId(id) ? await TableOrder.findById(id).session(session ?? null) : null;
  if (!order) throw new OrderError(404, "This order was not found");
  if (order.status !== "open") throw new OrderError(409, CLOSED);
  return order;
}

// Units of each item in open orders. They are still in stock, but already promised to a table.
async function countPromised(session) {
  const rows = await TableOrder.aggregate([
    { $match: { status: "open" } },
    { $unwind: "$items" },
    { $group: { _id: "$items.product", units: { $sum: "$items.quantity" } } },
  ]).session(session ?? null);
  return new Map(rows.map((row) => [String(row._id), row.units]));
}

// Adds or takes off units of one item. Sending the change, not the whole order, lets two waiters
// add to one table at the same time without losing either item.
async function changeItem(id, body, user) {
  const { productId, change } = body || {};
  if (!isId(productId)) throw new OrderError(400, "Choose an item");
  if (!Number.isInteger(change) || change === 0 || Math.abs(change) > MAX_UNITS) throw new OrderError(400, "Enter a whole number of units");
  return mongoose.connection.transaction(async (session) => {
    const order = await findOpen(id, session);
    const line = order.items.find((item) => String(item.product) === productId);
    const units = (line?.quantity || 0) + change;
    if (units < 0) throw new OrderError(409, "There are fewer units than that in this order");
    if (units > MAX_UNITS) throw new OrderError(400, `One item can have up to ${MAX_UNITS} units`);

    if (change > 0) {
      const product = await Product.findById(productId).session(session).lean();
      if (!product) throw new OrderError(404, "This item is no longer on your list");
      if (product.type !== "service") {
        const free = product.quantity - ((await countPromised(session)).get(productId) || 0);
        if (free < change) throw new OrderError(409, free > 0 ? `Only ${free} more of ${product.name} left` : `No more ${product.name} left`);
      }
      if (!line && order.items.length >= MAX_LINES) throw new OrderError(400, `One order can have up to ${MAX_LINES} different items`);
      if (line) line.quantity = units;
      else order.items.push({ product: productId, name: product.name, quantity: units });
    } else {
      order.removed.push({ name: line.name, quantity: -change, by: user?.name ?? "", at: new Date() });
      if (units === 0) order.items = order.items.filter((item) => item !== line);
      else line.quantity = units;
    }
    await order.save({ session });
    return { _id: order._id };
  });
}

async function moveOrder(id, tableId) {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const order = await findOpen(id, session);
      const table = await findTable(tableId, session);
      order.set({ table: table?._id ?? null, tableName: table?.name ?? "" });
      await order.save({ session });
      return { place: placeOf(order) };
    });
  } catch (error) {
    if (taken(error)) throw occupied();
    throw error;
  }
}

// Staff may only drop an order nothing was ever put on.
function cancelOrder(id, user) {
  return mongoose.connection.transaction(async (session) => {
    const order = await findOpen(id, session);
    if (user?.role === "staff" && (order.items.length > 0 || order.removed.length > 0)) {
      throw new OrderError(403, "Ask a manager to cancel an order that has had items on it");
    }
    order.set({ status: "cancelled", closedBy: user?.name ?? "", closedAt: new Date() });
    await order.save({ session });
    return { place: placeOf(order) };
  });
}

// The sale, its stock and closing the order are saved together, or none of them is.
async function billOrder(id, body, user, business) {
  const { customerId = null, employeeId = null, total } = body || {};
  if (typeof total !== "number") throw new OrderError(400, "Refresh the page to see the latest total");
  if (customerId && !hasModule(business, "customers")) throw new OrderError(403, "This module is switched off for your business");
  const order = isId(id) ? await TableOrder.findById(id).populate("sale", "total").lean() : null;
  if (!order) throw new OrderError(404, "This order was not found");
  if (order.status === "billed") return { total: order.sale?.total ?? total, place: placeOf(order) }; // a second click
  if (order.status !== "open") throw new OrderError(409, CLOSED);
  if (order.items.length === 0) throw new OrderError(400, "Add an item before billing");

  const sale = await createSale(
    { requestId: `table-order-${id}`, customerId, employeeId, items: order.items.map((item) => ({ productId: String(item.product), quantity: item.quantity })) },
    user,
    {
      plans: sellsPlans(business),
      expectedTotal: total,
      alongside: async (saved, session) => {
        // Matches only the order that was read above, so an item added meanwhile is never lost.
        const closed = await TableOrder.updateOne(
          { _id: id, status: "open", __v: order.__v },
          { $set: { status: "billed", sale: saved._id, closedBy: user?.name ?? "", closedAt: new Date() }, $inc: { __v: 1 } },
          { session },
        );
        if (closed.modifiedCount !== 1) throw new OrderError(409, "This order was changed just now. Check it and bill again");
      },
    },
  );
  return { total: sale.total, place: placeOf(order) };
}

function withPrices(order, products) {
  const items = order.items.map((item) => {
    const product = products.get(String(item.product));
    return {
      productId: String(item.product),
      name: product?.name ?? item.name,
      quantity: item.quantity,
      price: product?.price ?? null, // null: deleted from the menu since
      subtotal: product ? roundMoney(product.price * item.quantity) : 0,
    };
  });
  return {
    _id: String(order._id),
    number: order.number,
    tableId: order.table && String(order.table),
    place: placeOf(order),
    openedAt: order.createdAt,
    openedBy: order.openedBy,
    items,
    units: items.reduce((sum, item) => sum + item.quantity, 0),
    total: roundMoney(items.reduce((sum, item) => sum + item.subtotal, 0)),
  };
}

async function listOpen() {
  const [orders, products] = await Promise.all([
    TableOrder.find({ status: "open" }).sort({ createdAt: 1, _id: 1 }).lean(),
    Product.find().select("name category price type quantity").sort({ category: 1, name: 1 }).lean(),
  ]);
  const byId = new Map(products.map((product) => [String(product._id), product]));
  return { products, orders: orders.map((order) => withPrices(order, byId)) };
}

async function getOverview(business, user) {
  const manages = user?.role !== "staff";
  const [{ products, orders }, tables, promised, staff, closed] = await Promise.all([
    listOpen(),
    DiningTable.find().select("name").lean(),
    countPromised(),
    manages && hasModule(business, "employees") ? Employee.find({ active: true }).select("name").sort({ name: 1 }).lean() : [],
    manages ? TableOrder.find({ status: { $ne: "open" } }).sort({ closedAt: -1, _id: -1 }).limit(50).populate("sale", "total cancelledAt").lean() : [],
  ]);
  return {
    tables: tables.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
    orders,
    menu: products.map(({ _id, name, category, price, type, quantity }) => ({
      _id: String(_id),
      name,
      category,
      price,
      left: type === "service" ? null : Math.max(0, quantity - (promised.get(String(_id)) || 0)),
    })),
    staff,
    closed: closed.map((order) => ({
      _id: String(order._id),
      number: order.number,
      place: placeOf(order),
      closedAt: order.closedAt,
      closedBy: order.closedBy,
      status: order.status === "billed" && order.sale?.cancelledAt ? "billCancelled" : order.status,
      total: order.sale?.total ?? null,
      items: order.items.map(({ name, quantity }) => ({ name, quantity })),
      removed: order.removed.map(({ name, quantity, by }) => ({ name, quantity, by })),
    })),
  };
}

async function summariseOpenOrders() {
  const [{ orders }, tables] = await Promise.all([listOpen(), DiningTable.countDocuments()]);
  return {
    tables,
    busy: orders.filter((order) => order.tableId).length,
    takeaway: orders.filter((order) => !order.tableId).length,
    total: roundMoney(orders.reduce((sum, order) => sum + order.total, 0)),
    open: orders.slice(0, 5).map(({ _id, place, openedAt, units, total }) => ({ id: _id, place, openedAt, units, total })),
  };
}

module.exports = { OrderError, addTables, removeTable, openOrder, changeItem, moveOrder, cancelOrder, billOrder, getOverview, summariseOpenOrders };
