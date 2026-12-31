import { useCallback, useEffect, useState } from "react";
import { getActionCenter, getDashboardFigures, getMetrics, getPlanner } from "../api";
import { daysLeftText, formatClock, formatClockTime, formatHour, formatMoney, formatNumber } from "../format";
import { dashboardFor } from "../dashboardConfig";
import { useMenu } from "../navigation";
import ActionSummary from "../components/ActionSummary";
import Briefing from "../components/Briefing";
import ColumnChart from "../components/ColumnChart";
import Icon from "../components/Icon";
import ProfitStatement from "../components/ProfitStatement";
import TrendChart from "../components/TrendChart";
import { BarList, EmptyState, ErrorNotice, LoadingBlock, StatCard, StatusBadge } from "../components/ui";

const count = (value, [one, many]) => `${formatNumber(value)} ${value === 1 ? one : many}`;
const units = (value) => count(value, ["unit", "units"]);
const NO_SALES = <EmptyState title="No sales to show yet">This fills up as you record sales.</EmptyState>;

function Panel({ title, note, children }) {
  return (
    <section className="panel">
      <header>
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </header>
      {children}
    </section>
  );
}

const Bars = ({ items, empty = NO_SALES }) => (items.length === 0 ? empty : <BarList format={formatMoney} items={items} />);

// The figure cards. Each returns null when it doesn't apply to this business.
const STATS = {
  revenueToday: ({ sales, words }) => ({ label: `${words.revenue} today`, value: formatMoney(sales.today.revenue), note: count(sales.today.sales, words.bill) }),
  revenueMonth: ({ sales, figures, words }) => ({
    label: `${words.revenue} this month`,
    value: formatMoney(sales.month.revenue),
    note: figures.change
      ? `${Math.abs(figures.change.percent)}% ${figures.change.percent < 0 ? "below" : "above"} ${figures.change.against}`
      : count(sales.month.sales, words.bill),
  }),
  billsToday: ({ sales, words }) => ({ label: `${words.bill[1][0].toUpperCase()}${words.bill[1].slice(1)} today`, value: formatNumber(sales.today.sales), note: `${formatNumber(sales.month.sales)} this month` }),
  averageBill: ({ figures, words }) => ({
    label: `Average ${words.bill[0]} this month`,
    value: figures.averageBill === null ? "–" : formatMoney(figures.averageBill),
    note: figures.averageBill === null ? "No sales this month" : `${formatNumber(figures.unitsPerBill)} units in each`,
  }),
  profit: ({ profit }) => ({
    label: profit.netProfit < 0 ? "Net loss this month" : "Net profit this month",
    value: profit.complete ? formatMoney(Math.abs(profit.netProfit)) : "–",
    note: profit.complete ? "After costs and expenses" : "Cost prices missing",
    tone: profit.netProfit < 0 ? "bad" : "",
  }),
  costPercent: ({ figures, profit, words }) => ({
    label: `${words.costPercent} this month`,
    value: figures.costPercent === null ? "–" : `${figures.costPercent}%`,
    note: !profit.complete ? "Cost prices missing" : figures.costPercent === null ? "No sales this month" : "Share of revenue",
  }),
  openOrders: ({ figures: { orders } }) =>
    orders && {
      label: "Not billed yet",
      value: formatMoney(orders.total),
      note: `${count(orders.busy, ["busy table", "busy tables"])}, ${formatNumber(orders.takeaway)} takeaway`,
    },
  appointmentsToday: ({ figures: { appointments } }) =>
    appointments && { label: "Appointments today", value: formatNumber(appointments.today), note: `${formatNumber(appointments.booked)} still to come` },
  waitingNow: ({ figures: { appointments } }) =>
    appointments && { label: "Waiting now", value: formatNumber(appointments.arrived), note: `${formatNumber(appointments.done)} seen today`, tone: appointments.arrived ? "warn" : "" },
  activeMembers: ({ figures, menu }) =>
    figures.members && { label: `Active ${menu.customerWord}s`, value: formatNumber(figures.members.active), note: "With a plan running today" },
  endingMembers: ({ figures }) =>
    figures.members && {
      label: "Plans ending in 7 days",
      value: formatNumber(figures.members.ending),
      note: `${formatNumber(figures.members.expired)} ended, not renewed`,
      tone: figures.members.ending ? "warn" : "",
    },
  expensesMonth: ({ expenses, menu }) =>
    menu.has("Expenses") && { label: "Expenses this month", value: formatMoney(expenses.month.total), note: count(expenses.month.count, ["entry", "entries"]) },
  restock: ({ totals, hasStock, words }) =>
    hasStock && {
      label: words.restock,
      value: formatNumber(totals.low + totals.out),
      note: `${formatNumber(totals.low)} low, ${formatNumber(totals.out)} out of stock`,
      tone: totals.out ? "bad" : totals.low ? "warn" : "",
    },
  outOfStock: ({ totals, hasStock }) =>
    hasStock && { label: "Out of stock", value: formatNumber(totals.out), note: `${formatNumber(totals.low)} more running low`, tone: totals.out ? "bad" : "" },
  running: ({ running, hasStock }) =>
    hasStock && { label: "Run out within 7 days", value: formatNumber(running.length), note: "At the recent selling speed", tone: running.length ? "warn" : "" },
  stockValue: ({ totals, hasStock }) => hasStock && { label: "Stock value", value: formatMoney(totals.stockValue), note: "At selling price" },
  idle: ({ figures, hasStock }) =>
    hasStock && { label: "Not sold in 30 days", value: formatNumber(figures.idle.count), note: `${formatMoney(figures.idle.total)} tied up`, tone: figures.idle.count ? "warn" : "" },
};

// The larger blocks. Each returns null when it doesn't apply to this business.
const PANELS = {
  orders: ({ figures: { orders }, onNavigate }) =>
    orders && (
      <Panel title="Open orders" note={orders.tables > 0 ? `${formatNumber(orders.busy)} of ${count(orders.tables, ["table", "tables"])} busy` : undefined}>
        {orders.open.length === 0 ? (
          <EmptyState title="No open orders">Tables being served appear here, longest first.</EmptyState>
        ) : (
          <ul className="attention">
            {orders.open.map((order) => (
              <li key={order.id}>
                <div>
                  <strong>{order.place}</strong>
                  <span>
                    {count(order.units, ["item", "items"])}, since {formatClockTime(order.openedAt)}
                  </span>
                </div>
                <b>{formatMoney(order.total)}</b>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="button secondary" onClick={() => onNavigate("Orders")}>
          Go to orders
        </button>
      </Panel>
    ),
  appointments: ({ figures: { appointments }, onNavigate }) =>
    appointments && (
      <Panel title="Next appointments" note={`${formatNumber(appointments.tomorrow)} tomorrow, ${formatNumber(appointments.week)} in 7 days`}>
        {appointments.next.length === 0 ? (
          <EmptyState title="No one left to see today">Today&apos;s bookings appear here, those waiting first.</EmptyState>
        ) : (
          <ul className="attention">
            {appointments.next.map((row) => (
              <li key={row.id}>
                <div>
                  <strong>{row.name}</strong>
                  <span>
                    {formatClock(row.start)}
                    {row.staff && `, ${row.staff}`}
                  </span>
                </div>
                <span className={`badge ${row.status === "arrived" ? "low" : "service"}`}>{row.status === "arrived" ? "Waiting" : "Booked"}</span>
              </li>
            ))}
          </ul>
        )}
        {appointments.requests > 0 && <p className="footnote">{count(appointments.requests, ["request", "requests"])} waiting for you to confirm.</p>}
        {appointments.unbilled > 0 && <p className="footnote">{count(appointments.unbilled, ["visit", "visits"])} seen today without a bill.</p>}
        <button type="button" className="button secondary" onClick={() => onNavigate("Appointments")}>
          Open appointments
        </button>
      </Panel>
    ),
  renewals: ({ figures: { members }, onNavigate }) =>
    members && (
      <Panel title="Renewals to follow up" note={members.ending + members.expired > members.toCall.length ? `Showing ${members.toCall.length} of ${members.ending + members.expired}` : undefined}>
        {members.toCall.length === 0 ? (
          <EmptyState title="No renewals due">Plans ending in the next 7 days, and those that ended, appear here.</EmptyState>
        ) : (
          <ul className="attention">
            {members.toCall.map((row) => (
              <li key={`${row.name}${row.planName}${row.until}`}>
                <div>
                  <strong>{row.name}</strong>
                  <span>{row.planName}</span>
                </div>
                <span className={`badge ${row.daysLeft < 0 ? "out" : "low"}`}>{daysLeftText(row.daysLeft)}</span>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="button secondary" onClick={() => onNavigate("Memberships")}>
          Open memberships
        </button>
      </Panel>
    ),
  trend: ({ sales, words }) => <TrendChart title={words.revenue} daily={sales.daily} monthly={sales.monthly} valueKey="revenue" countKey="sales" noun={words.bill} />,
  profit: ({ profit, onNavigate }) => <ProfitStatement profit={profit} onNavigate={onNavigate} />,
  top: ({ sales, words }) => (
    <Panel title={words.top} note="By revenue">
      <Bars items={sales.topProducts.map((p) => ({ name: p.name, value: p.revenue, detail: `${units(p.units)} sold` }))} />
    </Panel>
  ),
  earners: ({ figures, words }) => (
    <Panel title={words.earners} note="Price minus cost, last 30 days">
      <Bars
        items={figures.earners.map((p) => ({ name: p.name, value: p.profit, detail: `${units(p.units)} sold` }))}
        empty={<EmptyState title="Nothing to show yet">This needs sales of items that have a cost price.</EmptyState>}
      />
    </Panel>
  ),
  categories: ({ figures, words }) => (
    <Panel title={words.categories} note="Last 30 days">
      <Bars items={figures.categories.map((c) => ({ name: c.name, value: c.revenue, detail: `${units(c.units)} sold` }))} />
    </Panel>
  ),
  split: ({ figures, words }) => (
    <Panel title={words.split} note="Last 30 days">
      <Bars
        items={[
          { name: "Services", value: figures.services.revenue, detail: `${units(figures.services.units)} sold` },
          { name: "Items", value: figures.goods.revenue, detail: `${units(figures.goods.units)} sold` },
        ].filter((row) => row.value > 0)}
      />
    </Panel>
  ),
  hours: ({ figures, words }) => (
    <Panel title={words.hours} note="Last 30 days, by the hour each sale was recorded">
      {figures.hours.length === 0 ? (
        NO_SALES
      ) : (
        <ColumnChart
          format={(value) => count(value, words.bill)}
          label="in the last 30 days"
          points={figures.hours.map(({ hour, sales, revenue }, index) => ({
            key: hour,
            value: sales,
            detail: formatMoney(revenue),
            label: figures.hours.length < 8 || index % 3 === 0 ? formatHour(hour) : "",
            fullLabel: `${formatHour(hour)} to ${formatHour(hour + 1)}`,
          }))}
        />
      )}
    </Panel>
  ),
  staff: ({ figures, words, onNavigate, menu }) =>
    figures.staff && (
      <Panel title={words.staff} note="Last 30 days">
        <Bars
          items={figures.staff.map((p) => ({ name: p.name, value: p.revenue, detail: count(p.sales, words.bill) }))}
          empty={
            <EmptyState
              title="No sales with a name yet"
              action={
                <button type="button" className="button secondary" onClick={() => onNavigate("Employees")}>
                  Open {menu.label("Employees")}
                </button>
              }
            >
              Choose who made the sale when you record it.
            </EmptyState>
          }
        />
      </Panel>
    ),
  expenses: ({ expenses, words, menu }) =>
    menu.has("Expenses") && (
      <Panel title={words.expenses} note="Expenses this month">
        <Bars
          items={expenses.byCategory.slice(0, 5).map((row) => ({ name: row.category, value: row.total, detail: count(row.count, ["entry", "entries"]) }))}
          empty={<EmptyState title="No expenses this month">Rent, salaries and bills appear here once you add them.</EmptyState>}
        />
      </Panel>
    ),
  restock: ({ attention, totals, hasStock, words, menu, onNavigate }) =>
    hasStock && (
      <Panel title={words.restock} note={totals.low + totals.out > attention.length ? `Showing ${attention.length} of ${totals.low + totals.out}` : "Lowest stock first"}>
        {attention.length === 0 ? (
          <EmptyState title="Stock levels are healthy">Every product is above its threshold.</EmptyState>
        ) : (
          <>
            <ul className="attention">
              {attention.map((product) => (
                <li key={product._id}>
                  <div>
                    <strong>{product.name}</strong>
                    <span>
                      {formatNumber(product.quantity)} left, threshold {formatNumber(product.threshold)}
                    </span>
                  </div>
                  <StatusBadge status={product.status} />
                </li>
              ))}
            </ul>
            {menu.has("Inventory") && (
              <button type="button" className="button secondary" onClick={() => onNavigate("Inventory")}>
                Update stock
              </button>
            )}
          </>
        )}
      </Panel>
    ),
  running: ({ running, hasStock, words, onNavigate }) =>
    hasStock && (
      <Panel title={words.running} note={running.length > 5 ? `Showing 5 of ${running.length}, at the recent selling speed` : "At the recent selling speed"}>
        {running.length === 0 ? (
          <EmptyState title="Nothing runs out this week">This is worked out for products with at least 7 days and 3 sales on record.</EmptyState>
        ) : (
          <>
            <ul className="attention">
              {running.slice(0, 5).map((item) => (
                <li key={item.productId}>
                  <div>
                    <strong>{item.name}</strong>
                    <span>
                      {formatNumber(item.quantity)} left, sells {formatNumber(item.perDay)} a day
                    </span>
                  </div>
                  <span className={`badge ${item.quantity <= 0 ? "out" : "low"}`}>
                    {item.quantity <= 0 ? "Out now" : item.daysLeft === 0 ? "Ends today" : count(item.daysLeft, ["day left", "days left"])}
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" className="button secondary" onClick={() => onNavigate("Planner", "order")}>
              See order list
            </button>
          </>
        )}
      </Panel>
    ),
  idle: ({ figures, hasStock, words }) =>
    hasStock && (
      <Panel title={words.idle} note={figures.idle.count > 0 ? `${formatMoney(figures.idle.total)} tied up in stock` : undefined}>
        <Bars
          items={figures.idle.items.map((item) => ({ name: item.name, value: item.tiedUp, detail: `${units(item.quantity)} in stock, at ${item.atCost ? "cost" : "selling"} price` }))}
          empty={<EmptyState title="Everything in stock is selling">Items with no sale for 30 days would appear here.</EmptyState>}
        />
      </Panel>
    ),
  stockValue: ({ totals, categories, hasStock, words }) =>
    hasStock && (
      <Panel title={words.stockValue} note={`${formatMoney(totals.stockValue)} in total, at selling price`}>
        <Bars
          items={categories.slice(0, 8).map((c) => ({ name: c.category, value: c.stockValue, detail: `${count(c.products, ["product", "products"])}, ${units(c.units)}` }))}
        />
      </Panel>
    ),
};

const inPairs = (list) => list.flatMap((_, index) => (index % 2 === 0 ? [list.slice(index, index + 2)] : []));

export default function Dashboard({ business, onNavigate, onAsk }) {
  const menu = useMenu();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    Promise.all([getMetrics(), getPlanner(), getActionCenter(), getDashboardFigures()])
      .then(([metrics, planner, actions, figures]) => {
        setData({ metrics, planner, figures, recommendations: actions.recommendations });
        setError("");
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(load, [load]);

  if (error) return <ErrorNotice message={error} onRetry={load} />;
  if (!data) return <LoadingBlock label="Calculating your figures" />;

  const { metrics, planner, figures, recommendations } = data;
  if (metrics.totals.products + metrics.totals.services === 0) {
    return (
      <div className="panel">
        <EmptyState
          title={`Start with ${menu.label("Products")}`}
          action={
            <button type="button" className="button" onClick={() => onNavigate("Products")}>
              Go to {menu.label("Products")}
            </button>
          }
        >
          Your dashboard fills up once you list what you sell and record the first sale.
        </EmptyState>
      </div>
    );
  }

  const config = dashboardFor(business);
  const context = {
    ...metrics,
    figures,
    menu,
    onNavigate,
    words: config.words,
    hasStock: metrics.totals.products > 0,
    running: planner.forecast.items.filter((item) => item.status === "soon" || (item.status === "out" && item.order > 0)),
  };
  const stats = config.stats.map((key) => ({ key, ...STATS[key](context) })).filter((stat) => stat.label).slice(0, 4);
  const panels = config.panels.map((key) => ({ key, content: PANELS[key](context) })).filter((panel) => panel.content);

  return (
    <>
      <section className="stats" aria-label="Key figures">
        {stats.map(({ key, ...stat }) => (
          <StatCard key={key} {...stat} />
        ))}
      </section>
      <div className="dashboard-top">
        <Briefing briefing={planner.briefing} onNavigate={onNavigate} />
        <ActionSummary recommendations={recommendations} onOpen={() => onNavigate("Action Center")} />
      </div>
      {inPairs(panels).map((pair) => (
        <div className={`dashboard-row ${pair.length === 1 ? "single" : ""}`} key={pair[0].key}>
          {pair.map((panel) => (
            <div key={panel.key}>{panel.content}</div>
          ))}
        </div>
      ))}
      <section className="insight">
        <div>
          <h2>
            <Icon name="AI Assistant" /> Ask your Business Brain
          </h2>
          <p>Answers use the figures on this page, calculated from your database.</p>
        </div>
        <div className="chips">
          {config.questions.map((question) => (
            <button type="button" key={question} onClick={() => onAsk(question)}>
              {question}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
