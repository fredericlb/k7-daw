// wire.ts — requests a client library would tidy away: a path sent with its dot segments, a Host of our choosing.
// What a front can break and a fetch hides (e2e/docs/conformance.md).
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { base } from "./instance.ts";

const sender = (url: URL) =>
  url.protocol === "https:" ? httpsRequest : httpRequest;

/** A request sent with `path` exactly as written and `headers` as given, Host included. */
export function rawRequest(
  path: string,
  headers: Record<string, string> = {},
  method = "GET",
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  const url = new URL(base);
  return new Promise((resolve, reject) => {
    const req = sender(url)(
      {
        host: url.hostname,
        port: url.port,
        path,
        method,
        headers,
        rejectUnauthorized: false,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (d) => {
          body += d;
        });
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}
