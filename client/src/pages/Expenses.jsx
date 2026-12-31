import { useCallback, useEffect, useRef, useState } from "react";
import { createExpense, deleteExpense, getExpenses, getExpenseSummary, updateExpense } from "../api";
import { formatDay, formatMoney, formatMonth, formatNumber } from "../format";
import LeakDetector from "../components/LeakDetector";
import TrendChart from "../components/TrendChart";
import { BarList, EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";

const countLabel = (count) => `${formatNumber(count)} ${count === 1 ? "expense" : "expenses"}`;

function ExpenseForm({ expense, categories, today, onSaved, onCancel }) {
  const [form, setForm] = useState({
    title: expense?.title || "",
    category: expense?.category || "",
    amount: expense ? String(expense.amount) : "",
    date: expense?.date || today,
    description: expense?.description || "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const firstField = useRef(null);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  useEffect(() => firstField.current?.focus(), []);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const fields = { ...form, amount: Number(form.amount) };
    try {
      onSaved(expense ? await updateExpense(expense._id, fields) : await createExpense(fields), Boolean(expense));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label>
        Title
        <input ref={firstField} required maxLength={100} placeholder="Shop rent" value={form.title} onChange={set("title")} />
      </label>
      <label>
        Category
        <select required value={form.category} onChange={set("category")}>
          <option value="">Choose a category</option>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        Amount (₹)
        <input required type="number" min="0.01" step="0.01" value={form.amount} onChange={set("amount")} />
      </label>
      <label>
        Date
        <input required type="date" max={today} value={form.date} onChange={set("date")} />
      </label>
      <label className="wide-field">
        Description (optional)
        <input maxLength={500} value={form.description} onChange={set("description")} />
      </label>
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Saving…" : expense ? "Save changes" : "Save expense"}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <ErrorNotice message={error} />}
    </form>
  );
}

function DeleteDialog({ expense, onClose, onDeleted }) {
  const dialog = useRef(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function handleDelete() {
    setBusy(true);
    setError("");
    try {
      await deleteExpense(expense._id);
      onDeleted(expense);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="delete-title">Delete “{expense.title}”?</h2>
      <p>
        This {formatMoney(expense.amount)} expense from {formatDay(expense.date)} is removed from your records and totals.
        This can't be undone.
      </p>
      {error && <ErrorNotice message={error} />}
      <div className="dialog-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
          Keep expense
        </button>
        <button type="button" className="button danger" disabled={busy} onClick={handleDelete}>
          {busy ? "Deleting…" : "Delete expense"}
        </button>
      </div>
    </dialog>
  );
}

export default function Expenses({ notify }) {
  const [summary, setSummary] = useState(null);
  const [month, setMonth] = useState("");
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  // null: closed, {}: new expense, otherwise the expense being edited
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback((wantedMonth) => {
    getExpenseSummary()
      .then(async (data) => {
        const shownMonth = wantedMonth || data.todayKey.slice(0, 7);
        const expenses = await getExpenses(shownMonth);
        setSummary(data);
        setMonth(shownMonth);
        setList(expenses);
        setError("");
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => load(), [load]);

  if (!summary || !list) {
    return error ? <ErrorNotice message={error} onRetry={() => load()} /> : <LoadingBlock label="Loading expenses" />;
  }

  const topCategory = summary.byCategory[0];
  const listTotal = Math.round(list.reduce((sum, expense) => sum + expense.amount, 0) * 100) / 100;

  return (
    <>
      {error && <ErrorNotice message={error} onRetry={() => load(month)} />}
      <section className="stats three" aria-label="Expense figures">
        <StatCard label="Spent today" value={formatMoney(summary.today.total)} note={countLabel(summary.today.count)} />
        <StatCard label="Spent this month" value={formatMoney(summary.month.total)} note={countLabel(summary.month.count)} />
        <StatCard
          label="Highest category this month"
          value={topCategory ? topCategory.category : "–"}
          note={topCategory ? formatMoney(topCategory.total) : "No expenses yet"}
        />
      </section>

      <LeakDetector leaks={summary.leaks} />

      <div className="columns spaced">
        <TrendChart
          title="Expenses"
          daily={summary.daily}
          monthly={summary.monthly}
          valueKey="total"
          countKey="count"
          noun={["expense", "expenses"]}
        />
        <section className="panel">
          <header>
            <h2>By category</h2>
            <p>This month</p>
          </header>
          {summary.byCategory.length === 0 ? (
            <EmptyState title="Nothing spent this month">Expenses are grouped here once you add them.</EmptyState>
          ) : (
            <BarList
              format={formatMoney}
              items={summary.byCategory.map((c) => ({ name: c.category, value: c.total, detail: countLabel(c.count) }))}
            />
          )}
        </section>
      </div>

      <section className="panel">
        <header className="with-action wrap">
          <div>
            <h2>Expense history</h2>
            <p>
              {formatMoney(listTotal)} in {formatMonth(month, "long")}
            </p>
          </div>
          <div className="header-controls">
            <input
              type="month"
              aria-label="Month to show"
              max={summary.todayKey.slice(0, 7)}
              value={month}
              onChange={(event) => event.target.value && load(event.target.value)}
            />
            {!editing && (
              <button type="button" className="button" onClick={() => setEditing({})}>
                Add expense
              </button>
            )}
          </div>
        </header>

        {editing && (
          <ExpenseForm
            key={editing._id || "new"}
            expense={editing._id ? editing : null}
            categories={summary.categories}
            today={summary.todayKey}
            onCancel={() => setEditing(null)}
            onSaved={(saved, wasEdit) => {
              setEditing(null);
              notify(wasEdit ? `${saved.title} updated` : `${saved.title} added`);
              // Show the month the expense belongs to, so it is always visible after saving.
              load(saved.date.slice(0, 7));
            }}
          />
        )}

        {list.length === 0 ? (
          <EmptyState title={`No expenses in ${formatMonth(month, "long")}`}>Use Add expense to record one.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Expense</th>
                  <th>Category</th>
                  <th className="num">Amount</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((expense) => (
                  <tr key={expense._id}>
                    <td className="nowrap">{formatDay(expense.date)}</td>
                    <td className="primary">
                      {expense.title}
                      {expense.description && <small>{expense.description}</small>}
                    </td>
                    <td>{expense.category}</td>
                    <td className="num strong">{formatMoney(expense.amount)}</td>
                    <td className="action">
                      <button
                        type="button"
                        className="link plain"
                        aria-label={`Edit ${expense.title}`}
                        onClick={() => setEditing(expense)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="link"
                        aria-label={`Delete ${expense.title}`}
                        onClick={() => setDeleting(expense)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {deleting && (
        <DeleteDialog
          expense={deleting}
          onClose={() => {
            setDeleting(null);
            load(month);
          }}
          onDeleted={(expense) => {
            setDeleting(null);
            if (editing?._id === expense._id) setEditing(null);
            notify(`${expense.title} deleted`);
            load(month);
          }}
        />
      )}
    </>
  );
}
