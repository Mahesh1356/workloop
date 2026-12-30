"use client";

// WL-83: split into ./ai-connection/* modules; this barrel keeps the
// original import path and public surface unchanged.
export { AI_APPS, CONNECTOR_PAGES, ONE_CLICK_LABEL, SetupGuide, claudeCodeCommand, codexCommand, installLink, useOneClick, type AiAppId } from "./ai-connection/setup-guide";
export { ConnectedAppsList, ConnectedAppsSection, appsKey, brandForApp, useConnectedApps } from "./ai-connection/connected-apps";
export { AiAppCards, AiKindChip, AiProviderBody, AiSurfaceTags, brandOfApp, providerBrand, providerShortcut, providerStatus, useAiCounts } from "./ai-connection/provider-cards";
export { AiTokensSection } from "./ai-connection/tokens";
export { AiConnectionAdmin } from "./ai-connection/admin";
