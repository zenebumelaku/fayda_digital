import { startMockIdP, type MockIdP } from "./mock-oidc";
import { resetDiscoveryCache } from "@/lib/oidc/discovery";

/**
 * Boot the mock identity provider and point the relying party at it.
 * No sandbox credentials, no network: CI runs entirely against 127.0.0.1.
 */
export async function bootstrapMockRp(): Promise<{
  mock: MockIdP;
  cleanup: () => Promise<void>;
}> {
  const mock = await startMockIdP();

  process.env.ESIGNET_BASE_URL = mock.baseUrl;
  process.env.ESIGNET_DISCOVERY_URL = `${mock.baseUrl}/.well-known/openid-configuration`;
  process.env.ESIGNET_CLIENT_ID = "mock-client-0001";
  process.env.ESIGNET_CLIENT_PRIVATE_KEY = mock.rpPrivateKeyB64;
  process.env.ESIGNET_JWKS_URI = mock.endpoints.jwks_uri;
  process.env.OIDC_REDIRECT_URI = "http://localhost:3000/api/auth/callback";
  process.env.APP_BASE_URL = "http://localhost:3000";
  process.env.OIDC_USE_CLAIMS_PARAM = "1";
  resetDiscoveryCache();

  return {
    mock,
    cleanup: async () => {
      resetDiscoveryCache();
      await mock.close();
    },
  };
}
