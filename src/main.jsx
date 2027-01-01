import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

import MembershipApp from "./MembershipApp";
import "./styles.css";

// "/" is the landing page, "?view=app" the dashboard, "?view=details" the Digital Future details page.
// Referral links ("/?ref=0x…") open the dashboard directly so the sponsor is prefilled.
const Landing = React.lazy(() => import("./Landing"));
const params = new URLSearchParams(window.location.search);
const view = params.get("view");
const Page = view === "details" ? MembershipApp : view === "app" || params.has("ref") ? App : Landing;
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode><Page /></React.StrictMode>
);
