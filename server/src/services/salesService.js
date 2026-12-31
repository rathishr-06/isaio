const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Employee = require("../models/Employee");
const Product = require("../models/Product");
const Sale = require("../models/Sale");
const { changeStock, cleanReason } = require("./stockService");
const { cancelForSale, startSubscription } = require("./subscriptionService");
const { roundMoney } = require("../utils/shopTime");

// Records and cancels sales. salesReportService reads them back and adds them up.

const MAX_ITEMS = 100;

class SaleError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---- Checking the request ----

function isId(value) {
  return typeof value === "string" && mongoose.isObjectIdOrHexString(value);
}

function validateSale(body) {
  const { requestId, items, employeeId = null, customerId = null } = body || {};

  if (typeof requestId !== "string" || !/^[\w-]{8,64}$/.test(requestId)) {
    throw new SaleError(400, "The sale request is missing its ID");
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
    throw new SaleError(400, `Add between 1 and ${MAX_ITEMS} products to the sale`);
  }

  // Product ID -> quantity. The same product twice becomes one line.
  const quantities = new Map();
  for (const item of items) {
    if (!isId(item?.productId)) throw new SaleError(400, "Choose a valid product");
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new SaleError(400, "Quantity must be a positive whole number");
    }
    const already = quantities.get(item.productId) || 0;
    quantities.set(item.productId, already + item.quantity);
  }

  if (employeeId !== null && !isId(employeeId)) throw new SaleError(400, "Choose a valid staff member");
  if (customerId !== null && !isId(customerId)) throw new SaleError(400, "Choose a valid customer");
  return { requestId, quantities, employeeId, customerId };
}

// ---- Steps of a sale. Each one runs inside the sale's transaction. ----

async function findSeller(employeeId, session) {
  if (!employeeId) return null;
  const employee = await Employee.findOne({ _id: employeeId, active: true }).session(session);
  if (!employee) throw new SaleError(404, "That staff member is no longer active. Choose someone else");
  return employee;
}

async function checkCustomer(customerId, session) {
  if (!customerId) return;
  const exists = await Customer.exists({ _id: customerId }).session(session);
  if (!exists) throw new SaleError(404, "That customer is no longer in your list. Choose again");
}

// Takes the units out of stock and returns the product. Services have no stock to reduce.
async function takeFromStock(productId, quantity, saleId, session) {
  const product = await Product.findById(productId).session(session);
  if (!product) throw new SaleError(404, "An item in this sale no longer exists");
  if (product.type === "service") return product;

  const updated = await changeStock({ productId, change: -quantity, type: "sale", sale: saleId }, session);
  if (!updated) throw new SaleError(409, `Only ${product.quantity} of ${product.name} left in stock`);
  return updated;
}

// Selling a membership plan also starts it for the member.
async function startPlan(plan, quantity, { customerId, startsOn, saleId }, session) {
  if (!customerId) throw new SaleError(400, `Choose who ${plan.name} is for`);
  if (quantity !== 1) {
    throw new SaleError(400, `Sell one ${plan.name} at a time. Record another sale to add more`);
  }
  return startSubscription({ customer: customerId, plan, startsOn, sale: saleId }, session);
}

// One line of the sale. The details are copied, so the sale stays correct when the product changes.
function buildItem(product, quantity) {
  return {
    product: product._id,
    name: product.name,
    category: product.category,
    type: product.type,
    unitCost: product.costPrice,
    unitPrice: product.price, // always the database price, never the browser's
    quantity,
    subtotal: roundMoney(product.price * quantity),
  };
}

// ---- Recording a sale ----

// The stock and the sale are saved in one transaction: either everything is saved or nothing is.
//
// Options, used by orders, appointments and memberships:
//   plans          true if this business sells membership plans
//   startsOn       the day a membership plan starts
//   expectedTotal  refuses the sale if a price changed since the person saw this total
//   alongside      a function that saves something else in the same transaction
async function createSale(body, user, options = {}) {
  const { plans = false, startsOn, expectedTotal, alongside } = options;
  const { requestId, quantities, employeeId: chosenId, customerId } = validateSale(body);

  // Staff always sell under their own name. Owners and managers can choose who made the sale.
  const employeeId = user?.role === "staff" ? user.employee : chosenId;

  const existing = await Sale.findOne({ requestId });
  if (existing) return existing;

  try {
    return await mongoose.connection.transaction(async (session) => {
      const employee = await findSeller(employeeId, session);
      await checkCustomer(customerId, session);

      const saleId = new mongoose.Types.ObjectId();
      const items = [];
      // Always in the same order, so two sales at once don't block each other.
      const productIds = [...quantities.keys()].sort();
      for (const productId of productIds) {
        const quantity = quantities.get(productId);
        const product = await takeFromStock(productId, quantity, saleId, session);
        const item = buildItem(product, quantity);

        if (plans && product.duration?.count) {
          const plan = await startPlan(product, quantity, { customerId, startsOn, saleId }, session);
          item.startsOn = plan.startsOn;
          item.endsOn = plan.endsOn;
        }
        items.push(item);
      }

      const units = items.reduce((sum, item) => sum + item.quantity, 0);
      const total = roundMoney(items.reduce((sum, item) => sum + item.subtotal, 0));
      if (expectedTotal !== undefined && expectedTotal !== total) {
        throw new SaleError(409, "A price changed just now. Check the new total and bill again");
      }

      const details = {
        _id: saleId,
        requestId,
        items,
        units,
        total,
        customer: customerId,
        recordedBy: user ? user._id : null,
        employee: employee ? employee._id : null,
        employeeName: employee ? employee.name : "",
      };
      const [sale] = await Sale.create([details], { session });
      if (alongside) await alongside(sale, session);
      return sale;
    });
  } catch (error) {
    // The same request arrived twice at once, and the other one saved it.
    if (error.code === 11000) {
      const saved = await Sale.findOne({ requestId });
      if (saved) return saved;
    }
    throw error;
  }
}

// ---- Cancelling a sale ----

// Marks the sale as cancelled and returns its stock, in one transaction.
async function cancelSale(saleId, reason) {
  if (!mongoose.isObjectIdOrHexString(saleId)) throw new SaleError(404, "Sale not found");

  return mongoose.connection.transaction(async (session) => {
    // Only matches a sale that is still active, so stock can never be returned twice.
    const sale = await Sale.findOneAndUpdate(
      { _id: saleId, cancelledAt: null },
      { cancelledAt: new Date(), cancelReason: cleanReason(reason) },
      { session, returnDocument: "after" },
    );
    if (!sale) {
      const exists = await Sale.exists({ _id: saleId }).session(session);
      if (exists) throw new SaleError(409, "This sale is already cancelled");
      throw new SaleError(404, "Sale not found");
    }

    await cancelForSale(sale._id, session);
    for (const item of sale.items) {
      if (item.type === "service") continue;
      // An item deleted since the sale has no stock to return to, so changeStock skips it.
      await changeStock(
        { productId: item.product, change: item.quantity, type: "cancel", reason, sale: sale._id },
        session,
      );
    }
    return sale;
  });
}

module.exports = { SaleError, createSale, cancelSale };
