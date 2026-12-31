import { useState } from "react";
import { createSale } from "../api";
import { formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";
import CustomerPicker from "./CustomerPicker";
import { EmptyState, ErrorNotice } from "./ui";

// Rounds to paise, because decimals add up slightly wrong in JavaScript.
function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function lineTotal(line) {
  return roundMoney(line.product.price * line.quantity);
}

function describeOption(product) {
  const stock = product.type === "service" ? "" : ` (${formatNumber(product.quantity)} left)`;
  return `${product.name}, ${formatMoney(product.price)}${stock}`;
}

// Records a sale. Each line holds a product and how many units were sold.
// The total here is only for show: the server works it out again from its own prices.
export default function NewSale({ staffView, products, staff, onSaved, notify }) {
  const { customerWord } = useMenu();
  const [customer, setCustomer] = useState(null);
  const [lines, setLines] = useState([]);
  const [productId, setProductId] = useState("");
  // Kept after a sale, because the same person usually records the next one.
  const [employeeId, setEmployeeId] = useState("");
  const [amount, setAmount] = useState("1");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const available = products.filter((product) => product.type === "service" || product.quantity > 0);
  const selected = products.find((product) => product._id === productId);
  const total = roundMoney(lines.reduce((sum, line) => sum + lineTotal(line), 0));

  // The server saves each request ID only once, so clicking twice can't record two sales.
  // Any change makes it a different sale, so it gets a new ID.
  function renewRequestId() {
    setRequestId(crypto.randomUUID());
  }

  function changeLines(newLines) {
    setLines(newLines);
    renewRequestId();
    setError("");
  }

  function changeCustomer(person) {
    setCustomer(person);
    renewRequestId();
  }

  function changeEmployee(event) {
    setEmployeeId(event.target.value);
    renewRequestId();
  }

  // Returns a message if these units can't be added, or "" if they can.
  function findProblem(quantity, alreadyAdded) {
    if (!Number.isInteger(quantity) || quantity <= 0) return "Enter a whole number of units.";
    if (selected.type === "service") return "";

    const left = selected.quantity - alreadyAdded;
    if (quantity <= left) return "";
    if (left > 0) return `Only ${left} more of ${selected.name} available.`;
    return `All ${selected.name} stock is already in this sale.`;
  }

  function addLine(event) {
    event.preventDefault();
    if (!selected) return;

    const quantity = Number(amount);
    const existing = lines.find((line) => line.product._id === productId);
    const problem = findProblem(quantity, existing ? existing.quantity : 0);
    if (problem) {
      setError(problem);
      return;
    }

    if (existing) {
      // Already in the sale, so its units go up.
      const updated = { ...existing, quantity: existing.quantity + quantity };
      changeLines(lines.map((line) => (line === existing ? updated : line)));
    } else {
      changeLines([...lines, { product: selected, quantity }]);
    }
    setProductId("");
    setAmount("1");
  }

  function removeLine(removed) {
    changeLines(lines.filter((line) => line !== removed));
  }

  async function handleComplete() {
    setSaving(true);
    setError("");
    try {
      // The chosen person may have left since, so the name is only sent if they are still in the list.
      const isListed = staff.some((person) => person._id === employeeId);
      const sale = await createSale({
        requestId,
        customerId: customer ? customer._id : null,
        employeeId: isListed ? employeeId : null,
        items: lines.map((line) => ({ productId: line.product._id, quantity: line.quantity })),
      });
      changeLines([]);
      setCustomer(null);
      notify(`Sale of ${formatMoney(sale.total)} saved`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
      // Also after a failure, because someone else may have changed the stock.
      onSaved();
    }
  }

  return (
    <section className="panel new-sale">
      <header>
        <h2>New sale</h2>
      </header>
      {products.length === 0 ? (
        <EmptyState title="Nothing to sell yet">
          {staffView ? "Ask your manager to add products or services." : "Add products or services first, then record sales here."}
        </EmptyState>
      ) : (
        <>
          <form className="sale-form" onSubmit={addLine}>
            <label>
              Product or service
              <select required value={productId} onChange={(event) => setProductId(event.target.value)}>
                <option value="">Choose an item</option>
                {available.map((product) => (
                  <option key={product._id} value={product._id}>
                    {describeOption(product)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Units
              <input
                required
                type="number"
                min="1"
                step="1"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </label>
            <button type="submit" className="button secondary" disabled={!selected || saving}>
              Add
            </button>
          </form>

          {error && <ErrorNotice message={error} />}

          {lines.length === 0 ? (
            <p className="hint">Added items appear here.</p>
          ) : (
            <>
              <ul className="sale-lines">
                {lines.map((line) => (
                  <li key={line.product._id}>
                    <div>
                      <strong>{line.product.name}</strong>
                      <span>
                        {formatNumber(line.quantity)} × {formatMoney(line.product.price)}
                      </span>
                    </div>
                    <b>{formatMoney(lineTotal(line))}</b>
                    <button
                      type="button"
                      className="link"
                      disabled={saving}
                      aria-label={`Remove ${line.product.name}`}
                      onClick={() => removeLine(line)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <div className="sale-total">
                <span>Total</span>
                <strong>{formatMoney(total)}</strong>
              </div>
              {customerWord && (
                <CustomerPicker word={customerWord} value={customer} disabled={saving} onChange={changeCustomer} />
              )}
              {staff.length > 0 && (
                <label className="sold-by">
                  Sold by
                  <select value={employeeId} disabled={saving} onChange={changeEmployee}>
                    <option value="">No staff name</option>
                    {staff.map((person) => (
                      <option key={person._id} value={person._id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" className="button wide" disabled={saving} onClick={handleComplete}>
                {saving ? "Saving…" : "Complete sale"}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
