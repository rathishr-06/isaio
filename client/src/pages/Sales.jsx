import { useCallback, useEffect, useState } from "react";
import { getEmployees, getProducts, getSales, getSalesSummary } from "../api";
import { isStaff } from "../access";
import { formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";
import CancelSaleDialog from "../components/CancelSaleDialog";
import NewSale from "../components/NewSale";
import SalesHistory from "../components/SalesHistory";
import TrendChart from "../components/TrendChart";
import { ErrorNotice, LoadingBlock, StatCard } from "../components/ui";

function sortByName(list) {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

export default function Sales({ user, notify }) {
  // Staff see their own sales, always sell under their own name, and can't cancel.
  const staffView = isStaff(user);
  const hasEmployees = useMenu().has("Employees");
  const [data, setData] = useState(null); // null while loading
  const [cancelling, setCancelling] = useState(null); // the sale being cancelled
  const [error, setError] = useState("");

  const load = useCallback(() => {
    Promise.all([getProducts(), getSales(), getSalesSummary(), hasEmployees ? getEmployees() : { staff: [] }])
      .then(([products, sales, summary, { staff }]) => {
        const activeStaff = staff.filter((person) => person.active);
        setData({ products: sortByName(products), sales, summary, staff: sortByName(activeStaff) });
        setError("");
      })
      .catch((err) => setError(err.message));
  }, [hasEmployees]);

  useEffect(load, [load]);

  function closeDialog() {
    setCancelling(null);
    load();
  }

  function handleCancelled(sale) {
    notify(`${formatMoney(sale.total)} sale cancelled`);
    closeDialog();
  }

  if (!data && error) return <ErrorNotice message={error} onRetry={load} />;
  if (!data) return <LoadingBlock label="Loading sales" />;

  const { products, sales, summary, staff } = data;
  const { today, month } = summary;

  return (
    <>
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="stats" aria-label="Sales figures">
        <StatCard
          label={staffView ? "You sold today" : "Revenue today"}
          value={formatMoney(today.revenue)}
          note={`${formatNumber(today.units)} units sold`}
        />
        <StatCard
          label={staffView ? "Your sales today" : "Sales today"}
          value={formatNumber(today.sales)}
          note="Completed sales"
        />
        <StatCard
          label={staffView ? "You sold this month" : "Revenue this month"}
          value={formatMoney(month.revenue)}
          note={`${formatNumber(month.units)} units sold`}
        />
        <StatCard
          label={staffView ? "Your sales this month" : "Sales this month"}
          value={formatNumber(month.sales)}
          note="Completed sales"
        />
      </section>

      <div className={staffView ? "sale-only" : "columns spaced"}>
        <NewSale staffView={staffView} products={products} staff={staff} onSaved={load} notify={notify} />
        {!staffView && (
          <TrendChart
            title="Revenue"
            daily={summary.daily}
            monthly={summary.monthly}
            valueKey="revenue"
            countKey="sales"
            noun={["sale", "sales"]}
          />
        )}
      </div>

      <SalesHistory sales={sales} staffView={staffView} onCancel={setCancelling} />

      {cancelling && <CancelSaleDialog sale={cancelling} onClose={closeDialog} onCancelled={handleCancelled} />}
    </>
  );
}
