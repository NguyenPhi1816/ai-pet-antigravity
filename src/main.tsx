import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import PopupApp from "./PopupApp";
import ManagerApp from "./ManagerApp";
import "./styles.css";

const params = new URLSearchParams(window.location.search);
const windowType = params.get("window");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {windowType === "popup" ? (
      <PopupApp />
    ) : windowType === "manager" ? (
      <ManagerApp />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
