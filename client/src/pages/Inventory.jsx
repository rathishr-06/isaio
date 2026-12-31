import { useCallback, useEffect, useState } from "react";
import { getProducts, getStockMovements } from "../api";
import { stockStatus } from "../format";
import StockHistory from "../components/StockHistory";
import StockRow from "../components/StockRow";
import { EmptyState, ErrorNotice, LoadingBlock } from "../components/ui";

// Out of stock first, then low stock
const URGENCY = { out: 0, low: 1, healthy: 2 };

function sortByUrgency(products) {
  return [...products].sort((a, b) => {
    const difference = URGENCY[stockStatus(a)] - URGENCY[stockStatus(b)];
    return difference || a.name.localeCompare(b.name);
  });
}

export default function Inventory({ notify }) {
  const [products, setProducts] = useState(null);
  const [movements, setMovements] = useState([]);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    Promise.all([getProducts(), getStockMovements()])
      .then(([data, history]) => {
        const withStock = data.filter((product) => product.type !== "service");
        // Sorted only here, so rows don't jump around while you edit them.
        setProducts(sortByUrgency(withStock));
        setMovements(history);
        setError("");
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(load, [load]);

  // Shows the new stock in its row, then loads the history again.
  function handleUpdated(updated) {
    setProducts((current) => current.map((product) => (product._id === updated._id ? updated : product)));
    getStockMovements()
      .then(setMovements)
      .catch((err) => setError(err.message));
  }

  if (error) return <ErrorNotice message={error} onRetry={load} />;
  if (!products) return <LoadingBlock label="Loading stock" />;

  return (
    <>
      <section className="panel">
        <header>
          <h2>Stock levels</h2>
          <p>Enter a number of units, then add or remove them.</p>
        </header>
        {products.length === 0 ? (
          <EmptyState title="No stock to manage">Products you add appear here. Services don't have stock.</EmptyState>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="num">Units</th>
                  <th className="num">Threshold</th>
                  <th>Status</th>
                  <th>Change stock</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <StockRow key={product._id} product={product} notify={notify} onUpdated={handleUpdated} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <StockHistory movements={movements} />
    </>
  );
}
