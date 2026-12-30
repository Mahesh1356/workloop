"use client";

// WL-85: split into ./custom-dashboard/* modules; this barrel keeps the
// original import path and public surface unchanged.
export { CustomDashboard } from "./custom-dashboard/main";
export { AddWidget, ExtraWidgets, WidgetGrid, type Board } from "./custom-dashboard/grid";
