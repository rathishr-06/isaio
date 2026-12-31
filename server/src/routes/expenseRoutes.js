const express = require("express");
const { getLeaks } = require("../services/brainService");
const { EXPENSE_CATEGORIES } = require("../models/Expense");
const expenses = require("../services/expenseService");

const router = express.Router();

// Runs a handler and turns any failure into a clear message.
const handle = (failure, action) => async (req, res) => {
  try {
    await action(req, res);
  } catch (error) {
    if (error instanceof expenses.ExpenseError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error(failure, error.message);
    res.status(500).json({ success: false, message: failure });
  }
};

router.get("/", handle("Could not load expenses", async (req, res) => {
  res.json({ success: true, data: await expenses.listExpenses(req.query.month) });
}));

router.get("/summary", handle("Could not calculate expenses", async (req, res) => {
  const [overview, leaks] = await Promise.all([expenses.getExpenseOverview(), getLeaks()]);
  res.json({ success: true, data: { ...overview, leaks, categories: EXPENSE_CATEGORIES } });
}));

router.post("/", handle("Could not save the expense", async (req, res) => {
  res.status(201).json({ success: true, data: await expenses.createExpense(req.body) });
}));

router.put("/:id", handle("Could not update the expense", async (req, res) => {
  res.json({ success: true, data: await expenses.updateExpense(req.params.id, req.body) });
}));

router.delete("/:id", handle("Could not delete the expense", async (req, res) => {
  res.json({ success: true, data: await expenses.deleteExpense(req.params.id) });
}));

module.exports = router;
