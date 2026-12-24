"use client";

import * as React from "react";

/** The token of an e-mailed link (`#token=…`): undefined while reading, null when the link has none. */
export function useLinkToken(): string | null | undefined {
  const [token, setToken] = React.useState<string | null | undefined>(undefined);
  React.useEffect(() => {
    setToken(new URLSearchParams(window.location.hash.slice(1)).get("token"));
  }, []);
  return token;
}
