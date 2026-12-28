import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import MembershipApp from "./MembershipApp";
import "./styles.css";

const showDetails = new URLSearchParams(window.location.search).get("view") === "details";
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>{showDetails ? <MembershipApp /> : <App />}</React.StrictMode>
);
