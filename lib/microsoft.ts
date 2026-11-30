import "server-only";

import {
  ConfidentialClientApplication,
  CryptoProvider,
} from "@azure/msal-node";

export const MICROSOFT_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "User.Read",
  "Mail.Send",
];

export const microsoftCrypto = new CryptoProvider();

export function getMicrosoftConfig() {
  const clientId = process.env.MICROSOFT_CLIENT_ID;
  const tenantId = process.env.MICROSOFT_TENANT_ID;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET;
  const redirectUri = process.env.MICROSOFT_REDIRECT_URI;

  if (!clientId || !tenantId || !clientSecret || !redirectUri) {
    throw new Error(
      "Microsoft authentication is not configured"
    );
  }

  return {
    clientId,
    tenantId,
    clientSecret,
    redirectUri,
  };
}

export function createMicrosoftClient() {
  const config = getMicrosoftConfig();

  return new ConfidentialClientApplication({
    auth: {
      clientId: config.clientId,
      authority: `https://login.microsoftonline.com/${config.tenantId}`,
      clientSecret: config.clientSecret,
    },
  });
}