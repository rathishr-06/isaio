import { useCallback, useEffect, useRef, useState } from "react";
import { getPlanner } from "../api";
import OrderList from "../components/OrderList";
import RiskRadar from "../components/RiskRadar";
import Simulator from "../components/Simulator";
import TodayPlan from "../components/TodayPlan";
import WhatIf from "../components/WhatIf";
import { ErrorNotice, LoadingBlock } from "../components/ui";

export default function Planner({ section, onNavigate, notify }) {
  const [data, setData] = useState(null);
  const [cover, setCover] = useState(14);
  const [error, setError] = useState("");
  const latest = useRef(0);
  const loaded = data !== null;

  const load = useCallback(() => {
    // Only the newest request may update the page.
    const request = ++latest.current;
    getPlanner(cover)
      .then((result) => {
        if (request !== latest.current) return;
        setData(result);
        setError("");
      })
      .catch((err) => request === latest.current && setError(err.message));
  }, [cover]);

  useEffect(load, [load]);

  useEffect(() => {
    if (loaded && section) document.getElementById(section)?.scrollIntoView();
  }, [loaded, section]);

  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Working out your plan" />;

  return (
    <div className="stack">
      {error && <ErrorNotice message={error} onRetry={load} />}
      <TodayPlan
        plan={data.plan}
        onNavigate={(page, target) => {
          if (page !== "Planner") onNavigate(page);
          else document.getElementById(target || "order")?.scrollIntoView({ block: "start" });
        }}
      />
      <RiskRadar
        risks={data.risks}
        onNavigate={(page, target) => {
          if (page !== "Planner") onNavigate(page);
          else document.getElementById(target)?.scrollIntoView({ block: "start" });
        }}
      />
      <div id="order">
        <OrderList forecast={data.forecast} cover={cover} onCoverChange={setCover} onNavigate={onNavigate} notify={notify} />
      </div>
      <WhatIf items={data.items} onPriceChanged={load} notify={notify} />
      <Simulator />
    </div>
  );
}
