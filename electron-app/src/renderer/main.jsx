import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles/global.css";

const root_element = document.getElementById("root");
const react_root = createRoot(root_element);
react_root.render(<App />);
