import { httpRouter } from "convex/server";

import { QBO_BRIDGE_PATH } from "./lib/qbo/protocol";
import { handle } from "./qboBridge";

const http = httpRouter();

http.route({
  path: QBO_BRIDGE_PATH,
  method: "POST",
  handler: handle,
});

export default http;
