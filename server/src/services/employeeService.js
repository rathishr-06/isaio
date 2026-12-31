const mongoose = require("mongoose");
const Employee = require("../models/Employee");
const Sale = require("../models/Sale");
const { dayKey, isRealDate, periodRange, roundMoney } = require("../utils/shopTime");

const MAX_SALARY = 100_000_000;

class EmployeeError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validateEmployee(body) {
  const text = (key) => (typeof body?.[key] === "string" ? body[key].trim() : "");
  const [name, role, department, phone, joinedOn] = ["name", "role", "department", "phone", "joinedOn"].map(text);
  const salary = body?.salary ?? null;

  if (!name || name.length > 80) throw new EmployeeError(400, "Enter a name of up to 80 characters");
  if (!role || role.length > 60) throw new EmployeeError(400, "Enter a role of up to 60 characters");
  if (department.length > 60) throw new EmployeeError(400, "Keep the department under 60 characters");
  if (phone && !/^\+?\d[\d\s-]{5,17}$/.test(phone)) throw new EmployeeError(400, "Enter a valid phone number");
  if (salary !== null && (typeof salary !== "number" || !(salary >= 0) || salary > MAX_SALARY)) {
    throw new EmployeeError(400, "Enter a salary of zero or more");
  }
  if (joinedOn && (!isRealDate(joinedOn) || joinedOn > dayKey(new Date()))) {
    throw new EmployeeError(400, "Enter a valid joining date that isn't in the future");
  }

  return { name, role, department, phone, salary: salary === null ? null : roundMoney(salary), joinedOn };
}

const createEmployee = (body) => Employee.create(validateEmployee(body));

async function change(id, fields) {
  const employee = mongoose.isObjectIdOrHexString(id)
    ? await Employee.findByIdAndUpdate(id, fields, { returnDocument: "after", runValidators: true })
    : null;
  if (!employee) throw new EmployeeError(404, "Employee not found");
  return employee;
}

const updateEmployee = async (id, body) => change(id, validateEmployee(body));

async function setActive(id, active) {
  if (typeof active !== "boolean") throw new EmployeeError(400, "Choose whether this person still works here");
  return change(id, { active });
}

const listEmployees = () => Employee.find().sort({ active: -1, name: 1 }).lean();

// What each person sold in a period, highest revenue first. Cancelled sales don't count.
async function summariseStaff(period, now = new Date()) {
  const { label, from, to } = periodRange(period, now);
  const soldAt = { ...(from && { $gte: from }), ...(to && { $lt: to }) };
  const [employees, rows] = await Promise.all([
    listEmployees(),
    Sale.aggregate([
      { $match: { cancelledAt: null, ...((from || to) && { soldAt }) } },
      {
        $group: {
          _id: { $ifNull: ["$employee", null] },
          revenue: { $sum: "$total" },
          sales: { $sum: 1 },
          units: { $sum: "$units" },
        },
      },
    ]),
  ]);

  const found = new Map(rows.map((row) => [String(row._id), row]));
  const figures = (row) => ({
    revenue: roundMoney(row?.revenue || 0),
    sales: row?.sales || 0,
    units: row?.units || 0,
    averageSale: row ? roundMoney(row.revenue / row.sales) : 0,
  });

  return {
    label,
    staff: employees
      .map((employee) => ({ ...employee, ...figures(found.get(String(employee._id))) }))
      .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
    // Sales saved without a staff name
    unassigned: figures(found.get("null")),
  };
}

module.exports = { EmployeeError, createEmployee, updateEmployee, setActive, listEmployees, summariseStaff };
