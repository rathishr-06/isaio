import { useState } from "react";
import { addProduct, updateProduct } from "../api";
import { examplesFor } from "../businessTypes";
import { ErrorNotice } from "./ui";

// Adds an item, or edits `product` when one is given
export default function ItemForm({ product, business, categories, onSaved }) {
  const examples = examplesFor(business);
  const [form, setForm] = useState({
    type: product?.type ?? examples.type,
    name: product?.name ?? "",
    category: product?.category ?? "",
    price: String(product?.price ?? ""),
    costPrice: String(product?.costPrice ?? ""),
    quantity: "",
    lowStockThreshold: String(product?.lowStockThreshold ?? 10),
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const costKnown = typeof product?.costPrice === "number";
  const isService = form.type === "service";
  const categoryOptions = [...new Set([...categories, ...examples.categories])];

  let buttonText = isService ? "Save service" : "Save product";
  if (product) buttonText = "Save changes";
  if (saving) buttonText = "Saving…";

  // Each field's name is its key in the form.
  function handleChange(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  // The form holds text, and the server needs numbers.
  function readForm() {
    const details = {
      name: form.name.trim(),
      category: form.category.trim(),
      price: Number(form.price),
    };
    // Left out when blank, so an unknown cost is never saved as zero.
    if (form.costPrice !== "") details.costPrice = Number(form.costPrice);
    if (!isService) details.lowStockThreshold = Number(form.lowStockThreshold);

    // These can only be set when the item is new.
    if (!product) {
      details.type = form.type;
      if (!isService) details.quantity = Number(form.quantity);
    }
    return details;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const details = readForm();
    if (!details.name || !details.category) {
      setError("Enter a name and category.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      if (product) await updateProduct(product._id, details);
      else await addProduct(details);
      onSaved(details.name);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      {product ? (
        <h3 className="form-title">Edit {product.name}</h3>
      ) : (
        <fieldset className="type-choice">
          <legend>What are you adding?</legend>
          <label>
            <input type="radio" name="type" value="product" checked={!isService} onChange={handleChange} />
            Product, with stock
          </label>
          <label>
            <input type="radio" name="type" value="service" checked={isService} onChange={handleChange} />
            Service, no stock
          </label>
        </fieldset>
      )}
      <label>
        Name
        <input
          required
          maxLength={100}
          placeholder={examples.type === form.type ? examples.name : ""}
          name="name"
          value={form.name}
          onChange={handleChange}
        />
      </label>
      <label>
        Category
        <input
          required
          maxLength={60}
          list="category-options"
          name="category"
          value={form.category}
          onChange={handleChange}
        />
        <datalist id="category-options">
          {categoryOptions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <label>
        Selling price (₹)
        <input required type="number" min="0" step="0.01" name="price" value={form.price} onChange={handleChange} />
      </label>
      <label>
        {isService ? "Cost to provide" : "Cost price"} {costKnown ? "(₹)" : "(₹, optional)"}
        <input
          required={costKnown}
          type="number"
          min="0"
          step="0.01"
          name="costPrice"
          value={form.costPrice}
          onChange={handleChange}
        />
      </label>
      {!isService && (
        <>
          {!product && (
            <label>
              Units in stock
              <input
                required
                type="number"
                min="0"
                step="1"
                name="quantity"
                value={form.quantity}
                onChange={handleChange}
              />
            </label>
          )}
          <label>
            Low-stock threshold
            <input
              required
              type="number"
              min="0"
              step="1"
              name="lowStockThreshold"
              value={form.lowStockThreshold}
              onChange={handleChange}
            />
          </label>
        </>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {buttonText}
        </button>
      </div>
      {error && <ErrorNotice message={error} />}
    </form>
  );
}
