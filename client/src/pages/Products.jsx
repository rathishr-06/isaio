import { useCallback, useEffect, useState } from "react";
import { getProducts } from "../api";
import { isStaff } from "../access";
import { stockStatus } from "../format";
import DeleteProductDialog from "../components/DeleteProductDialog";
import Icon from "../components/Icon";
import ItemForm from "../components/ItemForm";
import ProductTable from "../components/ProductTable";
import { EmptyState, ErrorNotice, LoadingBlock } from "../components/ui";

export default function Products({ user, business, notify }) {
  const canManage = !isStaff(user);
  const [products, setProducts] = useState(null); // null while loading
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(null); // null, "new" or the item being edited
  const [deleting, setDeleting] = useState(null); // the item being deleted
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(() => {
    getProducts()
      .then((data) => {
        setProducts(data);
        setLoadError("");
      })
      .catch((err) => setLoadError(err.message));
  }, []);

  useEffect(load, [load]);

  const all = products || [];
  const categories = [...new Set(all.map((product) => product.category))].sort();
  const withoutCost = all.filter((product) => typeof product.costPrice !== "number").length;

  // An empty search or filter matches everything.
  const query = search.trim().toLowerCase();
  const visible = all.filter((product) => {
    const text = `${product.name} ${product.category}`.toLowerCase();
    if (!text.includes(query)) return false;
    if (category && product.category !== category) return false;
    if (status && stockStatus(product) !== status) return false;
    return true;
  });

  function toggleForm() {
    setForm(form ? null : "new");
  }

  function startEditing(product) {
    setForm(product);
    window.scrollTo({ top: 0 });
  }

  function handleSaved(name) {
    notify(form === "new" ? `${name} added` : `${name} updated`);
    setForm(null);
    load();
  }

  function handleCostSaved(updated) {
    setProducts((current) => current.map((product) => (product._id === updated._id ? updated : product)));
    notify(`Cost of ${updated.name} saved`);
  }

  function closeDialog() {
    setDeleting(null);
    load();
  }

  function handleDeleted(product) {
    if (form?._id === product._id) setForm(null);
    notify(`${product.name} deleted`);
    closeDialog();
  }

  function renderList() {
    if (loadError) return <ErrorNotice message={loadError} onRetry={load} />;
    if (!products) return <LoadingBlock label="Loading products and services" />;
    if (products.length === 0) {
      return (
        <EmptyState title="Nothing listed yet">
          {canManage ? "Use Add item to list what you sell." : "Ask your manager to add products."}
        </EmptyState>
      );
    }
    if (visible.length === 0) return <EmptyState title="No matches">Try a different search or filter.</EmptyState>;

    return (
      <>
        <ProductTable
          products={visible}
          canManage={canManage}
          onCostSaved={handleCostSaved}
          onEdit={startEditing}
          onDelete={setDeleting}
        />
        <p className="count">
          {visible.length} of {products.length} items
        </p>
      </>
    );
  }

  return (
    <section className="panel">
      <div className="toolbar">
        <label className="search">
          <Icon name="search" size={18} />
          <input
            type="search"
            aria-label="Search products and services"
            placeholder="Search products and services"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          <option value="healthy">In stock</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
          <option value="service">Services</option>
        </select>
        {canManage && (
          <button type="button" className="button" aria-expanded={form !== null} onClick={toggleForm}>
            {form ? "Cancel" : "Add item"}
          </button>
        )}
      </div>

      {form && (
        <ItemForm
          key={form._id ?? business?.type}
          product={form === "new" ? null : form}
          business={business}
          categories={categories}
          onSaved={handleSaved}
        />
      )}

      {canManage && withoutCost > 0 && (
        <div className="notice">
          {withoutCost === 1 ? "1 item has" : `${withoutCost} items have`} no cost price. Set it below to see your profit.
        </div>
      )}

      {renderList()}

      {deleting && <DeleteProductDialog product={deleting} onClose={closeDialog} onDeleted={handleDeleted} />}
    </section>
  );
}
